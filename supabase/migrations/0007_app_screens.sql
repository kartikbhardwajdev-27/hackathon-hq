-- One function per screen. Each returns everything that screen needs in a single
-- request, which keeps 1500 phones inside the free plan.

-- The shared feed for every phone. Anyone can read it, so it holds no personal
-- data: a team alarm is only the team's ID.
create function public_feed() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'event', (select jsonb_build_object('name', name, 'starts_at', starts_at, 'ends_at', ends_at,
      'submissions_close_at', submissions_close_at) from event_settings),
    'announcements', (select coalesce(jsonb_agg(x), '[]') from (
      select id, title, body, created_at from announcements order by created_at desc limit 20) x),
    'schedule', (select coalesce(jsonb_agg(x order by x.starts_at), '[]') from (
      select id, title, kind, location, starts_at, ends_at from schedule_items
      order by starts_at limit 100) x),
    'alarmed_teams', (select coalesce(jsonb_agg(distinct p.team_id), '[]')
      from rests r join participants p on p.id = r.participant_id
      where r.ended_at is null and r.alarmed_at is not null and p.team_id is not null),
    'next_check_seconds', coalesce((select feed_seconds from event_settings), 90));
$$;

-- The participant's own screens: pass, team, rest and help.
create function my_home() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  me participants;
begin
  select * into me from participants where user_id = auth.uid();
  if me.id is null then return null; end if;
  return jsonb_build_object(
    'id', me.id,
    'full_name', me.full_name,
    'inside', (select direction = 'in' from scans where participant_id = me.id and kind = 'gate'
               order by scanned_at desc limit 1),
    'team', (select jsonb_build_object('id', t.id, 'name', t.name, 'track', t.track,
        'members', (select jsonb_agg(full_name order by full_name) from participants where team_id = t.id))
      from teams t where t.id = me.team_id),
    'room', (select jsonb_build_object('name', r.name, 'building', r.building)
      from room_allocations a join rooms r on r.id = a.room_id where a.team_id = me.team_id),
    'submission', (select jsonb_build_object('title', title, 'repo_url', repo_url,
        'demo_url', demo_url, 'updated_at', updated_at) from submissions where team_id = me.team_id),
    'rest', (select jsonb_build_object(
        'current', (select jsonb_build_object('started_at', started_at, 'due_at', due_at)
          from rests where participant_id = me.id and ended_at is null),
        'blocked', b.reason, 'allowed_at', b.allowed_at,
        'history', (select coalesce(jsonb_agg(jsonb_build_object('started_at', started_at,
            'ended_at', ended_at) order by started_at desc), '[]')
          from rests where participant_id = me.id and ended_at is not null))
      from private.rest_blocked(me.id) b),
    'rest_rules', (select jsonb_build_object('max_rest_minutes', max_rest_minutes,
      'rest_gap_minutes', rest_gap_minutes) from event_settings),
    'tickets', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
      select id, message, is_emergency, status, created_at from help_tickets
      where team_id = me.team_id order by created_at desc limit 20) x));
end $$;

create function my_duty() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if coalesce(private.my_role()::text, '') not in ('volunteer', 'coordinator') then
    raise exception 'Only coordinators and volunteers have duties' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'post', coalesce(r.name, c.name), 'building', r.building,
        'room_id', d.room_id, 'checkpoint_id', d.checkpoint_id, 'checkpoint_kind', c.kind,
        'starts_at', d.starts_at, 'ends_at', d.ends_at, 'checked_in_at', d.checked_in_at,
        'ended_at', d.ended_at, 'on_duty', private.on_duty(d), 'mine', d.user_id = auth.uid(),
        'offered_to', (select full_name from profiles where id = d.offered_to),
        'offered_by', case when d.offered_to = auth.uid() then
          (select full_name from profiles where id = d.user_id) end,
        -- What the previous person wrote, shown once this shift is close.
        'last_note', case when d.user_id = auth.uid() and d.starts_at < now() + interval '15 minutes' then
          (select jsonb_build_object('note', o.handover_note, 'from', p.full_name, 'at', o.ended_at)
           from duty_shifts o join profiles p on p.id = o.user_id
           where o.handover_note is not null and o.id <> d.id
             and (o.room_id = d.room_id or o.checkpoint_id = d.checkpoint_id)
           order by o.ended_at desc limit 1) end)
        order by d.starts_at), '[]')
      from duty_shifts d left join rooms r on r.id = d.room_id
      left join checkpoints c on c.id = d.checkpoint_id
      where d.user_id = auth.uid() or (d.offered_to = auth.uid() and d.ends_at > now())),
    'colleagues', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'full_name', full_name)
        order by full_name), '[]')
      from profiles where role = private.my_role() and id <> auth.uid()));
end $$;

-- A coordinator sees the room they are on duty in. An admin can open any room.
create function room_board(room uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare target uuid;
begin
  if private.is_admin() then
    target := room;
  else
    select x into target from private.my_room_ids() x where room is null or x = room limit 1;
  end if;
  if target is null then return null; end if;

  return (select jsonb_build_object(
    'id', m.id, 'name', m.name, 'building', m.building, 'capacity', m.capacity,
    'on_duty', (select coalesce(jsonb_agg(p.full_name), '[]') from duty_shifts d
      join profiles p on p.id = d.user_id where d.room_id = m.id and private.on_duty(d)),
    'max_rest_minutes', (select max_rest_minutes from event_settings),
    'break_limit_minutes', (select break_limit_minutes from event_settings),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'team', t.name,
        'gate', (select jsonb_build_object('direction', direction, 'at', scanned_at) from scans
          where participant_id = p.id and kind = 'gate' order by scanned_at desc limit 1),
        'rest', (select jsonb_build_object('id', r.id, 'started_at', r.started_at, 'due_at', r.due_at,
            'alarmed_at', r.alarmed_at, 'override_reason', r.override_reason)
          from rests r where r.participant_id = p.id and r.ended_at is null),
        'blocked', b.reason, 'allowed_at', b.allowed_at) order by t.name, p.full_name), '[]')
      from room_allocations a join teams t on t.id = a.team_id
      join participants p on p.team_id = t.id, private.rest_blocked(p.id) b
      where a.room_id = m.id),
    'tickets', private.open_tickets(m.id))
  from rooms m where m.id = target);
end $$;

-- Open requests, emergencies first. A null room means every room.
create function private.open_tickets(room uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.is_emergency desc, x.created_at), '[]') from (
    select h.id, h.message, h.is_emergency, h.status, h.created_at, t.name as team, r.name as room,
      (select full_name from profiles where id = h.assigned_to) as assigned_to
    from help_tickets h join teams t on t.id = h.team_id
    left join room_allocations a on a.team_id = t.id left join rooms r on r.id = a.room_id
    where h.status <> 'resolved' and (room is null or a.room_id = room)) x;
$$;

create function help_desk() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return private.open_tickets(null);
end $$;

create function admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare break_limit int := (select break_limit_minutes from event_settings);
begin
  perform private.require_admin();
  return (
    with gate as materialized (
      select p.id, p.team_id, p.full_name, p.user_id, last.direction, last.scanned_at
      from participants p left join lateral (
        select direction, scanned_at from scans s
        where s.participant_id = p.id and s.kind = 'gate' order by scanned_at desc limit 1) last on true
    ), resting as materialized (
      select r.room_id, r.due_at < now() as overdue from rests r where r.ended_at is null
    )
    select jsonb_build_object(
      'registered', (select count(*) from gate),
      'logged_in', (select count(*) from gate where user_id is not null),
      'arrived', (select count(*) from gate where direction is not null),
      'inside', (select count(*) from gate where direction = 'in'),
      'outside', (select count(*) from gate where direction = 'out'),
      'resting', (select count(*) from resting),
      'overdue', (select count(*) from resting where overdue),
      'open_tickets', (select count(*) from help_tickets where status <> 'resolved'),
      'emergencies', (select count(*) from help_tickets where status <> 'resolved' and is_emergency),
      'teams', (select count(*) from teams),
      'submitted', (select count(*) from submissions),
      'long_breaks', (select coalesce(jsonb_agg(x order by x.left_at), '[]') from (
        select g.id, g.full_name, t.name as team, r.name as room, g.scanned_at as left_at
        from gate g left join teams t on t.id = g.team_id
        left join room_allocations a on a.team_id = g.team_id left join rooms r on r.id = a.room_id
        where g.direction = 'out' and g.scanned_at < now() - make_interval(mins => break_limit)
        order by g.scanned_at limit 50) x),
      'rooms', (select coalesce(jsonb_agg(x order by x.name), '[]') from (
        select m.id, m.name, m.building, m.capacity,
          (select count(*) from room_allocations a join gate g on g.team_id = a.team_id
           where a.room_id = m.id)::int as allotted,
          (select count(*) from room_allocations a join gate g on g.team_id = a.team_id
           where a.room_id = m.id and g.direction = 'in')::int as inside,
          (select count(*) from resting where room_id = m.id)::int as resting,
          (select count(*) from resting where room_id = m.id and overdue)::int as overdue,
          (select count(*) from help_tickets h join room_allocations a on a.team_id = h.team_id
           where a.room_id = m.id and h.status <> 'resolved')::int as tickets,
          (select string_agg(p.full_name, ', ') from duty_shifts d join profiles p on p.id = d.user_id
           where d.room_id = m.id and private.on_duty(d)) as on_duty,
          exists (select 1 from duty_shifts d where d.room_id = m.id
            and now() between d.starts_at and d.ends_at) as should_be_staffed
        from rooms m where m.is_active) x)));
end $$;

create function admin_people(search text default '', page int default 0) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare term text := lower(trim(coalesce(search, '')));
begin
  perform private.require_admin();
  return (
    with found as (
      select p.*, t.name as team, t.track from participants p left join teams t on t.id = p.team_id
      where term = '' or strpos(lower(p.full_name), term) > 0 or strpos(p.email, term) > 0
        or strpos(lower(t.name), term) > 0 or strpos(p.phone, term) > 0)
    select jsonb_build_object('total', (select count(*) from found),
      'rows', (select coalesce(jsonb_agg(x), '[]') from (
        select f.id, f.full_name, f.email, f.phone, f.college, f.team, f.track, r.name as room,
          f.user_id is not null as logged_in,
          (select direction from scans where participant_id = f.id and kind = 'gate'
           order by scanned_at desc limit 1) as gate
        from found f left join room_allocations a on a.team_id = f.team_id
        left join rooms r on r.id = a.room_id
        order by f.full_name, f.id limit 50 offset greatest(page, 0) * 50) x)));
end $$;

create function admin_duty() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x order by x.starts_at, x.post), '[]') from (
    select d.id, d.user_id, p.full_name, d.room_id, d.checkpoint_id, coalesce(r.name, c.name) as post,
      d.starts_at, d.ends_at, d.checked_in_at, d.ended_at, d.handover_note
    from duty_shifts d join profiles p on p.id = d.user_id
    left join rooms r on r.id = d.room_id left join checkpoints c on c.id = d.checkpoint_id) x);
end $$;

-- Names for printed badges, one room at a time or everyone without a room.
create function admin_badges(room uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x), '[]') from (
    select p.id, p.full_name, t.name as team, r.name as room
    from participants p left join teams t on t.id = p.team_id
    left join room_allocations a on a.team_id = p.team_id left join rooms r on r.id = a.room_id
    where a.room_id is not distinct from room order by t.name, p.full_name limit 200) x);
end $$;

create function admin_attendance() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x), '[]') from (
    select p.full_name, p.email, p.phone, p.college, t.name as team, r.name as room,
      (select min(scanned_at) from scans where participant_id = p.id and kind = 'gate'
         and direction = 'in') as first_entry,
      (select max(scanned_at) from scans where participant_id = p.id and kind = 'gate'
         and direction = 'out') as last_exit,
      (select count(*) from scans where participant_id = p.id and kind = 'meal') as meals,
      (select coalesce(round(sum(extract(epoch from coalesce(ended_at, now()) - started_at) / 60)), 0)
         from rests where participant_id = p.id) as rest_minutes,
      exists (select 1 from submissions where team_id = p.team_id) as submitted
    from participants p left join teams t on t.id = p.team_id
    left join room_allocations a on a.team_id = p.team_id left join rooms r on r.id = a.room_id
    order by t.name, p.full_name) x);
end $$;

-- ---------- Lock down ----------

-- Every function in "public" can be called over the internet by default. Close
-- them all, then open only the ones the app needs. Each one checks the caller.
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

-- The access rules in 0002 call these.
grant execute on function private.my_role(), private.is_admin(), private.my_team_id(),
  private.my_room_team_ids(), private.submissions_open() to authenticated;

grant execute on function
  my_home(), my_duty(), room_board(uuid), my_judging(), save_scores(uuid, jsonb),
  record_scans(jsonb), find_participant(text), start_rest(uuid, text), end_rest(uuid),
  alarm_team(uuid), check_in_duty(uuid), hand_over_duty(uuid, text), offer_shift(uuid, uuid),
  accept_shift(uuid), set_staff(text, text, app_role), remove_staff(text), list_staff(),
  import_participants(jsonb), room_plan_input(), apply_room_plan(jsonb), apply_rota(text, jsonb),
  assign_judges(int), judging_results(), help_desk(), admin_overview(), admin_people(text, int),
  admin_duty(), admin_badges(uuid), admin_attendance()
to authenticated;

-- The only thing a visitor who is not logged in can call.
grant execute on function public_feed() to anon, authenticated;
