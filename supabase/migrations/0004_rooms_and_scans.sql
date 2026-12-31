-- Room allotment and attendance scans

-- Everything the allotment needs. One JSON value, so it is not cut at 1000 rows.
create function room_plan_input() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'teams', (select coalesce(jsonb_agg(x order by x.name), '[]') from (
      select t.id, t.name, count(p.id)::int as size, a.room_id
      from teams t join participants p on p.team_id = t.id
      left join room_allocations a on a.team_id = t.id
      group by t.id, a.room_id) x),
    'rooms', (select coalesce(jsonb_agg(x order by x.name), '[]') from (
      select id, name, building, capacity from rooms where is_active) x),
    'without_team', (select count(*) from participants where team_id is null));
end $$;

-- Replaces the room plan, or fails without changing anything.
create function apply_room_plan(plan jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  saved int;
  full_room text;
begin
  perform private.require_admin();
  if exists (select 1 from rests r join participants p on p.id = r.participant_id
             left join jsonb_to_recordset(plan) as x(team_id uuid, room_id uuid) on x.team_id = p.team_id
             where r.ended_at is null and x.room_id is distinct from r.room_id) then
    raise exception 'A team that is changing rooms has someone resting. End that rest first';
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

-- Saves a batch of scans and returns one result per scan. Status is one of:
-- recorded, already_synced, duplicate_meal, unknown or not_allowed.
-- Duty is checked at the time of the scan, because an offline scan can arrive
-- after the volunteer's shift has ended.
create function record_scans(batch jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  item record;
  person_name text;
  person_team text;
  previous_direction scan_direction;
  previous_at timestamptz;
  cp_kind checkpoint_kind;
  status text;
  results jsonb := '[]'::jsonb;
begin
  if coalesce(private.my_role()::text, '') not in ('volunteer', 'admin') then
    raise exception 'Only volunteers can record scans' using errcode = '42501';
  end if;
  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) > 100 then
    raise exception 'Send a list of at most 100 scans';
  end if;

  for item in
    select x.id, x.participant_id, x.checkpoint_id, coalesce(x.direction, 'in') as direction, x.scanned_at
    from jsonb_to_recordset(batch) as x(id uuid, participant_id uuid, checkpoint_id uuid,
      direction scan_direction, scanned_at timestamptz)
    order by x.scanned_at
  loop
    select kind into cp_kind from checkpoints where id = item.checkpoint_id;
    select p.full_name, t.name into person_name, person_team
      from participants p left join teams t on t.id = p.team_id where p.id = item.participant_id;
    previous_direction := null;
    previous_at := null;

    if cp_kind is null or person_name is null or item.id is null or item.scanned_at is null then
      status := 'unknown';
    elsif item.scanned_at > now() + interval '5 minutes' or not (private.is_admin() or exists (
        select 1 from duty_shifts d
        where d.user_id = auth.uid() and d.checkpoint_id = item.checkpoint_id
          and item.scanned_at between d.starts_at - interval '15 minutes'
                                  and d.ends_at + interval '1 hour')) then
      status := 'not_allowed';
      person_name := null; -- no names for someone who is not on duty here
      person_team := null;
    else
      select s.direction, s.scanned_at into previous_direction, previous_at from scans s
        where s.participant_id = item.participant_id and s.checkpoint_id = item.checkpoint_id
          and s.id <> item.id and s.scanned_at <= item.scanned_at
        order by s.scanned_at desc limit 1;
      insert into scans (id, participant_id, checkpoint_id, kind, direction, scanned_at, scanned_by)
        values (item.id, item.participant_id, item.checkpoint_id, cp_kind,
                item.direction, item.scanned_at, auth.uid())
        on conflict do nothing;
      if found then
        status := 'recorded';
      elsif exists (select 1 from scans s where s.id = item.id) then
        status := 'already_synced';
      else
        status := 'duplicate_meal';
      end if;
    end if;

    results := results || jsonb_build_object('scan_id', item.id, 'status', status,
      'full_name', person_name, 'team', person_team,
      'previous', case when previous_at is not null then
        jsonb_build_object('direction', previous_direction, 'at', previous_at) end);
  end loop;
  return results;
end $$;

-- For a dead phone at the gate. No phone number or email is shown.
create function find_participant(search text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.is_admin() and not exists (
      select 1 from duty_shifts d where d.user_id = auth.uid() and private.on_duty(d)
        and private.my_role() = 'volunteer') then
    raise exception 'Check in to your duty before searching' using errcode = '42501';
  end if;
  if length(trim(search)) < 3 then
    raise exception 'Type at least 3 letters';
  end if;
  return (select coalesce(jsonb_agg(x), '[]') from (
    select p.id, p.full_name, t.name as team, p.college
    from participants p left join teams t on t.id = p.team_id
    where strpos(lower(p.full_name), lower(trim(search))) > 0
    order by p.full_name limit 10) x);
end $$;
