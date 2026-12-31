-- Judging: assignment, scoring and results

-- Shares submitted projects equally between judges.
create function assign_judges(judges_per_team int) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  judges uuid[];
  saved int;
begin
  perform private.require_admin();
  select array_agg(id order by full_name, id) into judges from profiles where role = 'judge';
  if coalesce(cardinality(judges), 0) = 0 then
    raise exception 'No judge has logged in yet';
  end if;
  if judges_per_team not between 1 and cardinality(judges) then
    raise exception 'Choose between 1 and % judges per team', cardinality(judges);
  end if;
  if exists (select 1 from scores) then
    raise exception 'Scoring has already started, so assignments are locked';
  end if;

  delete from judge_assignments where true;
  insert into judge_assignments (judge_id, team_id)
    select judges[1 + ((t.n - 1) * judges_per_team + k) % cardinality(judges)], t.team_id
    from (select team_id, row_number() over (order by team_id) as n from submissions) t,
         generate_series(0, judges_per_team - 1) k;
  get diagnostics saved = row_count;
  return saved;
end $$;

create function my_judging() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if private.my_role() is distinct from 'judge' then
    raise exception 'Only judges can do this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open', (select judging_open from event_settings),
    'criteria', (select judging_criteria from event_settings),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object(
        'team_id', t.id, 'team', t.name, 'track', t.track, 'room', r.name,
        'title', s.title, 'repo_url', s.repo_url, 'demo_url', s.demo_url,
        'scores', (select coalesce(jsonb_object_agg(criterion, points), '{}') from scores
                   where team_id = t.id and judge_id = auth.uid())) order by r.name, t.name), '[]')
      from judge_assignments j join teams t on t.id = j.team_id
      join submissions s on s.team_id = t.id
      left join room_allocations a on a.team_id = t.id left join rooms r on r.id = a.room_id
      where j.judge_id = auth.uid()));
end $$;

-- Saves all of a judge's scores for one team together.
create function save_scores(team uuid, points jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare criteria text[] := (select judging_criteria from event_settings);
begin
  if private.my_role() is distinct from 'judge' or not exists (
      select 1 from judge_assignments where judge_id = auth.uid() and team_id = team) then
    raise exception 'This team is not assigned to you' using errcode = '42501';
  end if;
  if not coalesce((select judging_open from event_settings), false) then
    raise exception 'Judging is closed';
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(points) k)
     is distinct from (select array_agg(c order by c) from unnest(criteria) c) then
    raise exception 'Give a score for every criterion';
  end if;

  insert into scores (team_id, judge_id, criterion, points)
    select team, auth.uid(), x.key, x.value::int from jsonb_each_text(points) x
    on conflict (team_id, judge_id, criterion) do update set points = excluded.points;
end $$;

-- Ranks by the average of each judge's total, so a team seen by three judges has
-- no advantage over a team seen by two.
create function judging_results() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x order by x.average desc nulls last, x.team), '[]') from (
    select t.id as team_id, t.name as team, t.track, s.title,
      (select count(*) from judge_assignments where team_id = t.id)::int as judges,
      count(totals.judge_id)::int as scored, round(avg(totals.total), 2)::float as average
    from submissions s join teams t on t.id = s.team_id
    left join (select team_id, judge_id, sum(points) as total from scores
               group by team_id, judge_id) totals on totals.team_id = t.id
    group by t.id, s.title) x);
end $$;
