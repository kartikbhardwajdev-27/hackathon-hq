-- Operations that must be all-or-nothing, or safe to retry

-- Saves a batch of scans. Returns one status per scan:
-- recorded, already_synced, duplicate_meal, unknown or not_allowed.
-- Duty is checked at the time of the scan, because an offline scan can arrive
-- after the volunteer's shift has ended.
create function record_scans(batch jsonb)
returns table (scan_id uuid, status text)
language plpgsql security definer set search_path = public as $$
declare
  item record;
  cp_kind checkpoint_kind;
begin
  if my_role() is null or my_role() not in ('volunteer', 'coordinator', 'admin') then
    raise exception 'Only staff can record scans' using errcode = '42501';
  end if;
  if jsonb_array_length(batch) > 100 then
    raise exception 'At most 100 scans per batch';
  end if;

  for item in
    select * from jsonb_to_recordset(batch) as x(
      id uuid, participant_id uuid, checkpoint_id uuid,
      direction scan_direction, scanned_at timestamptz)
  loop
    scan_id := item.id;
    select kind into cp_kind from checkpoints where checkpoints.id = item.checkpoint_id;

    if cp_kind is null
       or not exists (select 1 from participants p where p.id = item.participant_id) then
      status := 'unknown';
    elsif item.scanned_at > now() + interval '5 minutes' or not (is_admin() or exists (
        select 1 from duty_shifts d
        join checkpoints c on c.id = d.checkpoint_id or c.room_id = d.room_id
        where d.user_id = auth.uid() and c.id = item.checkpoint_id
          and item.scanned_at between d.starts_at - interval '15 minutes'
                                  and d.ends_at + interval '1 hour')) then
      status := 'not_allowed';
    else
      insert into scans (id, participant_id, checkpoint_id, kind, direction, scanned_at, scanned_by)
      values (item.id, item.participant_id, item.checkpoint_id, cp_kind,
              coalesce(item.direction, 'in'), item.scanned_at, auth.uid())
      on conflict do nothing;

      if found then
        status := 'recorded';
      elsif exists (select 1 from scans s where s.id = item.id) then
        status := 'already_synced';
      else
        status := 'duplicate_meal';
      end if;
    end if;
    return next;
  end loop;
end $$;

-- Replaces the room plan, or fails without changing anything.
create function apply_room_plan(plan jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  saved int;
  full_room text;
begin
  if not is_admin() then
    raise exception 'Only admins can allot rooms' using errcode = '42501';
  end if;

  lock table room_allocations in exclusive mode;
  delete from room_allocations where true;
  insert into room_allocations (team_id, room_id)
    select x.team_id, x.room_id
    from jsonb_to_recordset(plan) as x(team_id uuid, room_id uuid);
  get diagnostics saved = row_count;

  select r.name into full_room
  from rooms r
  join room_allocations a on a.room_id = r.id
  join participants p on p.team_id = a.team_id
  group by r.id
  having count(*) > r.capacity
  limit 1;
  if full_room is not null then
    raise exception 'Room % is over capacity', full_room;
  end if;

  insert into audit_log (actor, action, detail)
    values (auth.uid(), 'rooms.allotted', jsonb_build_object('teams', saved));
  return saved;
end $$;

-- People whose latest gate scan is "out". Drives break monitoring.
create view participants_outside with (security_invoker = true) as
select latest.participant_id, p.full_name, p.team_id, latest.scanned_at as left_at,
       floor(extract(epoch from now() - latest.scanned_at) / 60)::int as minutes_outside
from (
  select distinct on (participant_id) participant_id, direction, scanned_at
  from scans
  where kind = 'gate'
  order by participant_id, scanned_at desc
) latest
join participants p on p.id = latest.participant_id
where latest.direction = 'out';

-- The shared feed for every phone. Anyone can read it, so it holds no personal
-- data: a team alarm is only the team's ID.
create function public_feed() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'announcements', coalesce((select jsonb_agg(x) from (
      select id, title, body, created_at from announcements
      order by created_at desc limit 20) x), '[]'),
    'schedule', coalesce((select jsonb_agg(x order by x.starts_at) from (
      select id, title, kind, starts_at, ends_at from schedule_items) x), '[]'),
    'alarmed_teams', coalesce((select jsonb_agg(distinct p.team_id)
      from rests r join participants p on p.id = r.participant_id
      where r.ended_at is null and r.alarmed_at is not null and p.team_id is not null), '[]'),
    'next_check_seconds', coalesce((select feed_seconds from event_settings), 60));
$$;

revoke execute on function record_scans(jsonb), apply_room_plan(jsonb) from public, anon;
grant execute on function record_scans(jsonb), apply_room_plan(jsonb) to authenticated;
