-- Rest periods, duty rotation and staff alerts

-- ---------- Alerts ----------

create function private.notify_staff(users uuid[], kind text, title text, body text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid;
begin
  for u in select distinct x from unnest(users) x where x is not null loop
    insert into notifications (user_id, kind, title, body) values (u, kind, title, body);
    perform realtime.send(jsonb_build_object('kind', kind, 'title', title, 'body', body),
                          'notification', 'user:' || u, true);
  end loop;
end $$;

create function private.admin_ids() returns uuid[]
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(array_agg(id), '{}') from profiles where role = 'admin' $$;

-- Whoever is on duty in the room. If nobody is, the admins, so an alert is never lost.
create function private.room_contacts(room uuid) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(
     (select array_agg(d.user_id) from duty_shifts d where d.room_id = room and private.on_duty(d)),
     private.admin_ids()) $$;

-- ---------- Rest ----------

-- Why this person cannot rest right now, or null if they can.
create function private.rest_blocked(person uuid, out reason text, out allowed_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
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
  allowed_at := s.starts_at + make_interval(mins => s.first_rest_after_minutes);
  if now() < allowed_at then
    reason := 'Too early for a first rest';
    return;
  end if;
  select max(ended_at) into last_end from rests where participant_id = person;
  allowed_at := last_end + make_interval(mins => s.rest_gap_minutes);
  if now() < allowed_at then
    reason := 'Too soon after the last rest';
    return;
  end if;
  allowed_at := null;
  if (select direction from scans where participant_id = person and kind = 'gate'
      order by scanned_at desc limit 1) = 'out' then
    reason := 'Scanned out at the gate';
    return;
  end if;
  if s.min_team_awake > 0 then
    select count(*) into awake
    from participants p
    where p.team_id = (select team_id from participants where id = person) and p.id <> person
      and not exists (select 1 from rests r where r.participant_id = p.id and r.ended_at is null);
    if awake < s.min_team_awake then
      reason := 'Too many teammates are resting';
    end if;
  end if;
end $$;

-- Logged by the coordinator of that room, or an admin. An override needs a
-- reason, so a sick student is never refused and the exception stays on record.
create function start_rest(person uuid, override_reason text default null) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  room uuid;
  blocked record;
  due timestamptz;
begin
  select a.room_id into room from participants p
    join room_allocations a on a.team_id = p.team_id where p.id = person;
  if not private.is_admin() and (room is null or room not in (select private.my_room_ids())) then
    raise exception 'This participant is not in a room you are on duty in' using errcode = '42501';
  end if;
  if room is null then
    raise exception 'This participant has no room yet';
  end if;

  override_reason := nullif(trim(override_reason), '');
  select * into blocked from private.rest_blocked(person);
  if blocked.reason is null then
    override_reason := null;
  elsif override_reason is null or blocked.reason in ('Already resting', 'Event times are not set') then
    raise exception '%', blocked.reason;
  end if;

  insert into rests (participant_id, room_id, due_at, started_by, override_reason)
    values (person, room, now() + make_interval(mins => (select max_rest_minutes from event_settings)),
            auth.uid(), override_reason)
    returning due_at into due;
  return due;
exception when unique_violation then
  raise exception 'Already resting';
end $$;

create function end_rest(rest uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update rests set ended_at = now(), ended_by = auth.uid()
    where id = rest and ended_at is null
      and (private.is_admin() or room_id in (select private.my_room_ids()));
  if not found then
    raise exception 'No open rest found in your room' using errcode = '42501';
  end if;
end $$;

-- The alarm button. The team's ID then appears in the shared feed, and each
-- teammate's open app rings.
create function alarm_team(rest uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update rests set alarmed_at = now()
    where id = rest and ended_at is null
      and (private.is_admin() or room_id in (select private.my_room_ids()));
  if not found then
    raise exception 'No open rest found in your room' using errcode = '42501';
  end if;
end $$;

-- ---------- Duty rotation ----------

-- Replaces every shift of this kind that has not started yet.
create function apply_rota(kind text, shifts jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  saved int;
  wanted app_role := case kind when 'room' then 'coordinator'::app_role
                               when 'checkpoint' then 'volunteer'::app_role end;
begin
  perform private.require_admin();
  if wanted is null then raise exception 'Unknown kind of duty'; end if;

  delete from duty_shifts d where d.checked_in_at is null and d.starts_at > now()
    and case kind when 'room' then d.room_id is not null else d.checkpoint_id is not null end;
  insert into duty_shifts (user_id, room_id, checkpoint_id, starts_at, ends_at)
    select x.user_id, case when kind = 'room' then x.post_id end,
      case when kind = 'checkpoint' then x.post_id end, x.starts_at, x.ends_at
    from jsonb_to_recordset(shifts) as x(user_id uuid, post_id uuid,
      starts_at timestamptz, ends_at timestamptz)
    join profiles p on p.id = x.user_id and p.role = wanted
    where x.ends_at > now();
  get diagnostics saved = row_count;
  return saved;
exception when exclusion_violation then
  raise exception 'Someone in this rota already has a duty at the same time';
end $$;

create function check_in_duty(shift uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update duty_shifts set checked_in_at = coalesce(checked_in_at, now()), offered_to = null
    where id = shift and user_id = auth.uid() and ended_at is null
      and now() between starts_at - interval '15 minutes' and ends_at;
  if not found then
    raise exception 'You can check in only to your own shift, from 15 minutes before it starts'
      using errcode = '42501';
  end if;
end $$;

-- A post is never left empty: the replacement must check in first.
create function hand_over_duty(shift uuid, note text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare d duty_shifts;
begin
  select * into d from duty_shifts where id = shift and ended_at is null
    and checked_in_at is not null and (user_id = auth.uid() or private.is_admin());
  if d.id is null then
    raise exception 'This is not your active shift' using errcode = '42501';
  end if;
  if not private.is_admin() and now() < (select ends_at from event_settings) and not exists (
      select 1 from duty_shifts o where o.id <> d.id and o.user_id <> d.user_id and private.on_duty(o)
        and (o.room_id = d.room_id or o.checkpoint_id = d.checkpoint_id)) then
    raise exception 'Wait until your replacement has checked in';
  end if;
  update duty_shifts set ended_at = now(), handover_note = nullif(trim(note), '') where id = shift;
end $$;

create function offer_shift(shift uuid, colleague uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update duty_shifts d set offered_to = colleague
    where d.id = shift and d.user_id = auth.uid() and d.checked_in_at is null and d.starts_at > now()
      and colleague <> auth.uid()
      and (select role from profiles where id = colleague) = private.my_role();
  if not found then
    raise exception 'You can offer only your own future shift, to someone with the same role'
      using errcode = '42501';
  end if;
  perform private.notify_staff(array[colleague], 'duty', 'Shift offered to you', 'Open Duty to accept it');
end $$;

create function accept_shift(shift uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare previous uuid;
begin
  select user_id into previous from duty_shifts
    where id = shift and offered_to = auth.uid() and checked_in_at is null and ends_at > now()
    for update;
  if previous is null then
    raise exception 'This shift is no longer offered to you' using errcode = '42501';
  end if;
  update duty_shifts set user_id = auth.uid(), offered_to = null, reminded_at = null where id = shift;
  perform private.notify_staff(private.admin_ids() || previous, 'duty', 'Shift swapped',
    (select full_name from profiles where id = auth.uid()) || ' took over a shift');
exception when exclusion_violation then
  raise exception 'This overlaps another of your shifts';
end $$;

-- ---------- Help desk ----------

create function private.check_ticket() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not new.is_emergency and (select count(*) from help_tickets
      where team_id = new.team_id and status <> 'resolved') >= 5 then
    raise exception 'Your team already has 5 open requests';
  end if;
  return new;
end $$;
create trigger check_ticket before insert on help_tickets
  for each row execute function private.check_ticket();

create function private.ticket_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare room uuid := (select room_id from room_allocations where team_id = new.team_id);
begin
  perform private.notify_staff(
    private.room_contacts(room) || case when new.is_emergency then private.admin_ids() else '{}'::uuid[] end,
    case when new.is_emergency then 'emergency' else 'help' end,
    case when new.is_emergency then 'Emergency' else 'Help needed' end,
    coalesce((select name from rooms where id = room) || ': ', '') || new.message);
  return null;
end $$;
create trigger ticket_alert after insert on help_tickets
  for each row execute function private.ticket_alert();

-- ---------- Watchdog, every minute ----------

-- Each alert is sent once, because the row is marked in the same step.
create function private.run_minute_checks() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s event_settings;
  r record;
begin
  select * into s from event_settings;
  if s.id is null then return; end if;

  for r in update rests set overdue_at = now()
    from participants p, rooms m where p.id = participant_id and m.id = rests.room_id
      and rests.ended_at is null and overdue_at is null and now() >= due_at
    returning p.full_name, m.name as room, rests.room_id loop
    perform private.notify_staff(private.room_contacts(r.room_id), 'rest', 'Rest limit exceeded',
      r.full_name || ' in ' || r.room || '. Alarm the team.');
  end loop;

  for r in update rests set escalated_at = now()
    from participants p, rooms m where p.id = participant_id and m.id = rests.room_id
      and rests.ended_at is null and escalated_at is null
      and now() >= due_at + make_interval(mins => s.escalate_after_minutes)
    returning p.full_name, m.name as room loop
    perform private.notify_staff(private.admin_ids(), 'rest', 'Overdue rest not resolved',
      r.full_name || ' in ' || r.room);
  end loop;

  for r in update duty_shifts set reminded_at = now()
    where reminded_at is null and checked_in_at is null
      and now() between starts_at - interval '15 minutes' and ends_at
    returning user_id loop
    perform private.notify_staff(array[r.user_id], 'duty', 'Your duty is starting',
      'Check in when you arrive');
  end loop;

  for r in update duty_shifts d set missed_alert_at = now()
    from profiles p where p.id = d.user_id and d.missed_alert_at is null and d.checked_in_at is null
      and now() between d.starts_at + interval '10 minutes' and d.ends_at
    returning p.full_name, coalesce((select name from rooms where id = d.room_id),
                                    (select name from checkpoints where id = d.checkpoint_id)) as post loop
    perform private.notify_staff(private.admin_ids(), 'duty', 'Duty not started',
      r.full_name || ' has not checked in at ' || r.post);
  end loop;
end $$;
