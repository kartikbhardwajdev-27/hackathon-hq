-- Rest periods, duty rotation and personal notifications

-- ---------- Notifications ----------

create function notify_users(users uuid[], kind text, title text, body text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  for u in select distinct x from unnest(users) x where x is not null loop
    insert into notifications (user_id, kind, title, body) values (u, kind, title, body);
    -- Only staff have a live connection. Everyone else reads it when they open the app.
    if (select role in ('volunteer', 'coordinator', 'admin') from profiles where id = u) then
      perform realtime.send(jsonb_build_object('kind', kind, 'title', title, 'body', body),
                            'notification', 'user:' || u, true);
    end if;
  end loop;
end $$;

create function admin_ids() returns uuid[]
language sql stable security definer set search_path = public as
$$ select coalesce(array_agg(id), '{}') from profiles where role = 'admin' $$;

-- Whoever is on duty in the room. If nobody is, the admins, so an alert is never lost.
create function room_contacts(room uuid) returns uuid[]
language sql stable security definer set search_path = public as
$$ select coalesce(
     (select array_agg(d.user_id) from duty_shifts d where d.room_id = room and on_duty_now(d)),
     admin_ids()) $$;

-- ---------- Rest ----------

-- Why this person cannot rest right now, or null if they can.
create function rest_blocked(person uuid, out reason text, out allowed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  s event_settings;
  last_end timestamptz;
  awake int;
begin
  select * into s from event_settings;
  if s.id is null then
    reason := 'Event times are not set';
    return;
  end if;
  if exists (select 1 from rests where participant_id = person and ended_at is null) then
    reason := 'Already resting';
    return;
  end if;
  if now() < s.starts_at + s.first_rest_after then
    reason := 'Too early for a first rest';
    allowed_at := s.starts_at + s.first_rest_after;
    return;
  end if;
  select max(ended_at) into last_end from rests where participant_id = person;
  if now() < last_end + s.rest_gap then
    reason := 'Too soon after the last rest';
    allowed_at := last_end + s.rest_gap;
    return;
  end if;
  if (select direction from scans where participant_id = person and kind = 'gate'
      order by scanned_at desc limit 1) = 'out' then
    reason := 'Scanned out at the gate';
    return;
  end if;
  if s.min_team_awake > 0 then
    select count(*) into awake
    from participants p
    where p.team_id = (select team_id from participants where id = person)
      and p.id <> person
      and not exists (select 1 from rests r where r.participant_id = p.id and r.ended_at is null);
    if awake < s.min_team_awake then
      reason := 'Too many teammates are resting';
    end if;
  end if;
end $$;

-- What a participant sees in their own app.
create function my_rest_status(out reason text, out allowed_at timestamptz)
language sql stable security definer set search_path = public as
$$ select b.reason, b.allowed_at from participants p, rest_blocked(p.id) b
   where p.user_id = auth.uid() $$;

-- Logged by the coordinator of that room, or an admin. An override needs a
-- reason, so a sick student is never refused and the exception stays on record.
create function start_rest(person uuid, override_reason text default null) returns rests
language plpgsql security definer set search_path = public as $$
declare
  room uuid;
  blocked record;
  result rests;
begin
  select a.room_id into room from participants p
    join room_allocations a on a.team_id = p.team_id where p.id = person;
  if not is_admin() and (room is null or room not in (select my_room_ids())) then
    raise exception 'This participant is not in a room you are on duty in' using errcode = '42501';
  end if;
  if room is null then
    raise exception 'This participant has no room yet';
  end if;

  override_reason := nullif(trim(override_reason), '');
  select * into blocked from rest_blocked(person);
  if blocked.reason is null then
    override_reason := null;
  elsif override_reason is null or blocked.reason in ('Already resting', 'Event times are not set') then
    raise exception '%', blocked.reason
      using detail = coalesce('Allowed from ' || blocked.allowed_at, '');
  end if;

  insert into rests (participant_id, room_id, due_at, started_by, override_reason)
    values (person, room, now() + (select max_rest from event_settings), auth.uid(), override_reason)
    returning * into result;
  return result;
end $$;

create function end_rest(rest uuid) returns rests
language plpgsql security definer set search_path = public as $$
declare result rests;
begin
  update rests set ended_at = now(), ended_by = auth.uid()
    where id = rest and ended_at is null
      and (is_admin() or room_id in (select my_room_ids()))
    returning * into result;
  if result.id is null then
    raise exception 'No open rest found in your room' using errcode = '42501';
  end if;
  return result;
end $$;

-- The coordinator's alarm button. The team's ID then appears in the shared feed,
-- and each teammate's open app rings.
create function alarm_team(rest uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  person participants;
begin
  update rests r set alarmed_at = now() from participants p
    where r.id = rest and r.ended_at is null and p.id = r.participant_id
      and (is_admin() or r.room_id in (select my_room_ids()))
    returning p.* into person;
  if person.id is null then
    raise exception 'No open rest found in your room' using errcode = '42501';
  end if;
  perform notify_users(
    (select array_agg(user_id) from participants where team_id = person.team_id),
    'alarm', 'Rest time is over', person.full_name || ' must return to the team now');
end $$;

-- ---------- Duty rotation ----------

create function check_in_duty(shift uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update duty_shifts set checked_in_at = coalesce(checked_in_at, now()), offered_to = null
    where id = shift and user_id = auth.uid() and ended_at is null
      and now() between starts_at - interval '15 minutes' and ends_at;
  if not found then
    raise exception 'You can check in only to your own shift, from 15 minutes before it starts'
      using errcode = '42501';
  end if;
end $$;

-- A room is never left empty: the replacement must check in first.
create function hand_over_duty(shift uuid, note text) returns void
language plpgsql security definer set search_path = public as $$
declare d duty_shifts;
begin
  select * into d from duty_shifts where id = shift and ended_at is null
    and checked_in_at is not null and (user_id = auth.uid() or is_admin());
  if d.id is null then
    raise exception 'This is not your active shift' using errcode = '42501';
  end if;
  if not is_admin() and now() < (select ends_at from event_settings) and not exists (
      select 1 from duty_shifts o where o.id <> d.id and o.user_id <> d.user_id and on_duty_now(o)
        and (o.room_id = d.room_id or o.checkpoint_id = d.checkpoint_id)) then
    raise exception 'Wait until your replacement has checked in';
  end if;
  update duty_shifts set ended_at = now(), handover_note = note where id = shift;
end $$;

create function offer_shift(shift uuid, colleague uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update duty_shifts d set offered_to = colleague
    where d.id = shift and d.user_id = auth.uid() and d.checked_in_at is null and d.starts_at > now()
      and (select role from profiles where id = colleague) = my_role();
  if not found then
    raise exception 'You can offer only your own future shift, to someone with the same role'
      using errcode = '42501';
  end if;
  perform notify_users(array[colleague], 'duty', 'Shift offered to you', 'Open Duty to accept it');
end $$;

create function accept_shift(shift uuid) returns void
language plpgsql security definer set search_path = public as $$
declare previous uuid;
begin
  select user_id into previous from duty_shifts
    where id = shift and offered_to = auth.uid() and checked_in_at is null and ends_at > now()
    for update;
  if previous is null then
    raise exception 'This shift was not offered to you' using errcode = '42501';
  end if;
  -- The table itself refuses this if it overlaps another of their shifts.
  update duty_shifts set user_id = auth.uid(), offered_to = null, reminded_at = null where id = shift;
  perform notify_users(admin_ids() || previous, 'duty', 'Shift swapped',
    (select full_name from profiles where id = auth.uid()) || ' took over a shift');
end $$;

-- Colleagues a shift can be offered to. Names only.
create function my_colleagues() returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as
$$ select p.id, p.full_name from profiles p
   where p.role = my_role() and my_role() in ('coordinator', 'volunteer') and p.id <> auth.uid() $$;

-- ---------- Watchdog, every minute ----------

-- Each alert is sent once, because the row is marked in the same step.
create function run_minute_checks() returns void
language plpgsql security definer set search_path = public as $$
declare
  s event_settings;
  r record;
begin
  select * into s from event_settings;
  if s.id is null then return; end if;

  for r in update rests set warned_at = now()
    from participants p where p.id = participant_id and rests.ended_at is null
      and warned_at is null and now() >= due_at - s.rest_warning and now() < due_at
    returning p.user_id loop
    perform notify_users(array[r.user_id], 'rest', 'Your rest ends soon', 'Please get ready to return');
  end loop;

  for r in update rests set overdue_at = now()
    from participants p, rooms m where p.id = participant_id and m.id = rests.room_id
      and rests.ended_at is null and overdue_at is null and now() >= due_at
    returning p.full_name, m.name as room, rests.room_id, p.user_id loop
    perform notify_users(room_contacts(r.room_id), 'rest_overdue', 'Rest limit exceeded',
      r.full_name || ' in ' || r.room || '. Alarm the team.');
    perform notify_users(array[r.user_id], 'alarm', 'Rest time is over', 'Return to your team now');
  end loop;

  for r in update rests set escalated_at = now()
    from participants p, rooms m where p.id = participant_id and m.id = rests.room_id
      and rests.ended_at is null and escalated_at is null and now() >= due_at + s.escalate_after
    returning p.full_name, m.name as room loop
    perform notify_users(admin_ids(), 'rest_overdue', 'Overdue rest not resolved',
      r.full_name || ' in ' || r.room);
  end loop;

  for r in update duty_shifts set reminded_at = now()
    where reminded_at is null and checked_in_at is null
      and now() between starts_at - interval '15 minutes' and ends_at
    returning user_id loop
    perform notify_users(array[r.user_id], 'duty', 'Your duty is starting', 'Check in when you arrive');
  end loop;

  for r in update duty_shifts d set missed_alert_at = now()
    from profiles p where p.id = d.user_id and d.missed_alert_at is null and d.checked_in_at is null
      and now() between d.starts_at + interval '10 minutes' and d.ends_at
    returning p.full_name loop
    perform notify_users(admin_ids(), 'duty', 'Coordinator has not checked in',
      r.full_name || ' is 10 minutes late');
  end loop;
end $$;

-- ---------- Help and lookup ----------

create function ticket_alert() returns trigger
language plpgsql security definer set search_path = public as $$
declare room uuid := (select room_id from room_allocations where team_id = new.team_id);
begin
  perform notify_users(
    room_contacts(room) || case when new.is_emergency then admin_ids() else '{}'::uuid[] end,
    case when new.is_emergency then 'emergency' else 'help' end,
    case when new.is_emergency then 'EMERGENCY' else 'Help needed' end,
    coalesce((select name from rooms where id = room) || ': ', '') || new.message);
  return null;
end $$;
create trigger ticket_alert after insert on help_tickets
  for each row execute function ticket_alert();

-- For a dead phone at the gate. No phone number or email is shown.
create function find_participant(search text)
returns table (id uuid, full_name text, team text, college text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() and not exists (
      select 1 from duty_shifts d where d.user_id = auth.uid() and on_duty_now(d)
        and my_role() in ('volunteer', 'coordinator')) then
    raise exception 'Only staff on duty can search' using errcode = '42501';
  end if;
  if length(trim(search)) < 3 then
    raise exception 'Type at least 3 letters';
  end if;
  return query select p.id, p.full_name, t.name, p.college
    from participants p left join teams t on t.id = p.team_id
    where strpos(lower(p.full_name), lower(trim(search))) > 0
    order by p.full_name limit 10;
end $$;

-- ---------- Change history ----------

create function log_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (actor, action, detail) values (auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    jsonb_build_object('before', case when tg_op <> 'INSERT' then to_jsonb(old) end,
                       'after', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return null;
end $$;
create trigger log_change after insert or update or delete on profiles
  for each row execute function log_change();
create trigger log_change after insert or update or delete on duty_shifts
  for each row execute function log_change();
create trigger log_change after insert or update or delete on announcements
  for each row execute function log_change();
create trigger log_change after insert or update or delete on event_settings
  for each row execute function log_change();
create trigger log_change after insert or update or delete on judge_assignments
  for each row execute function log_change();

-- ---------- Lock down ----------

-- Every function in "public" is callable over the internet by default.
-- Close them all, then open only the ones the apps need.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  my_role(), is_admin(), my_team_id(), my_room_ids(), my_room_team_ids(), my_judged_team_ids(),
  submissions_open(), record_scans(jsonb), apply_room_plan(jsonb), my_rest_status(),
  start_rest(uuid, text), end_rest(uuid), alarm_team(uuid), check_in_duty(uuid),
  hand_over_duty(uuid, text), offer_shift(uuid, uuid), accept_shift(uuid), my_colleagues(),
  find_participant(text)
to authenticated;

-- The only thing a visitor who is not logged in can call.
grant execute on function public_feed() to anon, authenticated;
