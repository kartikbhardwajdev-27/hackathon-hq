-- Who can see and change what. Everything is closed unless a rule below opens it.
--   admin        everything
--   coordinator  only the room they are on duty in, only while on duty
--   volunteer    only scanning, only at their assigned checkpoint
--   judge        only the teams assigned to them
--   participant  only their own team

create function my_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin', false) $$;

create function my_team_id() returns uuid
language sql stable security definer set search_path = public as
$$ select team_id from participants where user_id = auth.uid() $$;

-- On duty means checked in and not yet handed over. Access ends by itself one
-- hour after the shift, so a forgotten handover does not leave the door open.
create function on_duty_now(shift duty_shifts) returns boolean
language sql stable set search_path = public as
$$ select shift.checked_in_at is not null and shift.ended_at is null
     and now() < shift.ends_at + interval '1 hour' $$;

create function my_room_ids() returns setof uuid
language sql stable security definer set search_path = public as
$$ select d.room_id from duty_shifts d
   where d.user_id = auth.uid() and d.room_id is not null and on_duty_now(d)
     and my_role() = 'coordinator' $$;

create function my_room_team_ids() returns setof uuid
language sql stable security definer set search_path = public as
$$ select team_id from room_allocations where room_id in (select my_room_ids()) $$;

create function my_judged_team_ids() returns setof uuid
language sql stable security definer set search_path = public as
$$ select team_id from judge_assignments
   where judge_id = auth.uid() and my_role() = 'judge' $$;

create function submissions_open() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select now() between starts_at and submissions_close_at
                    from event_settings), false) $$;

do $$
declare t text;
begin
  -- Row security on every table, with no exceptions.
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;

  foreach t in array array['profiles', 'teams', 'participants', 'rooms', 'room_allocations',
    'checkpoints', 'schedule_items', 'announcements', 'help_tickets', 'submissions',
    'judge_assignments', 'event_settings', 'duty_shifts'] loop
    execute format('create policy admin_all on %I for all to authenticated
      using ((select is_admin())) with check ((select is_admin()))', t);
  end loop;

  -- Records that even an admin can only read, so history cannot be rewritten.
  foreach t in array array['scans', 'rests', 'scores', 'audit_log'] loop
    execute format('create policy admin_read on %I for select to authenticated
      using ((select is_admin()))', t);
  end loop;

  foreach t in array array['rooms', 'schedule_items', 'announcements', 'event_settings'] loop
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
  end loop;
end $$;

create policy read_own on profiles for select to authenticated using (id = (select auth.uid()));

-- Team data
create policy read_team on teams for select to authenticated
  using (id = (select my_team_id()) or id in (select my_room_team_ids())
         or id in (select my_judged_team_ids()));
create policy read_team on participants for select to authenticated
  using (user_id = (select auth.uid()) or team_id = (select my_team_id())
         or team_id in (select my_room_team_ids()));
create policy read_team on room_allocations for select to authenticated
  using (team_id = (select my_team_id()) or room_id in (select my_room_ids()));

-- Attendance: a coordinator sees the people in their room. Volunteers read nothing.
create policy room_read on scans for select to authenticated
  using (participant_id in (select p.id from participants p
                            where p.team_id in (select my_room_team_ids())));
create policy read_mine on checkpoints for select to authenticated
  using (id in (select d.checkpoint_id from duty_shifts d where d.user_id = (select auth.uid()))
         or room_id in (select my_room_ids()));

-- Rests: the person themselves and the room's coordinator. Not teammates,
-- because the reason for an early rest can be medical.
create policy read_rests on rests for select to authenticated
  using (room_id in (select my_room_ids())
         or participant_id in (select p.id from participants p
                               where p.user_id = (select auth.uid())));

-- Duty: own shifts, shifts offered to me, and the handover notes of my room.
create policy read_duty on duty_shifts for select to authenticated
  using (user_id = (select auth.uid()) or offered_to = (select auth.uid())
         or room_id in (select my_room_ids()));

create policy read_own on notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy mark_read on notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on notifications from anon, authenticated;
grant update (read_at) on notifications to authenticated;

-- Help desk
create policy read_tickets on help_tickets for select to authenticated
  using (team_id = (select my_team_id()) or team_id in (select my_room_team_ids()));
create policy raise_ticket on help_tickets for insert to authenticated
  with check (team_id = (select my_team_id()) and status = 'open' and assigned_to is null);
create policy work_ticket on help_tickets for update to authenticated
  using (team_id in (select my_room_team_ids()))
  with check (team_id in (select my_room_team_ids()));

-- Submissions close by the server's clock, not the phone's.
create policy read_submission on submissions for select to authenticated
  using (team_id = (select my_team_id()) or team_id in (select my_judged_team_ids()));
create policy submit on submissions for insert to authenticated
  with check (team_id = (select my_team_id()) and (select submissions_open()));
create policy edit_submission on submissions for update to authenticated
  using (team_id = (select my_team_id()) and (select submissions_open()))
  with check (team_id = (select my_team_id()));

create policy read_own on judge_assignments for select to authenticated
  using (judge_id = (select auth.uid()));
create policy judge_scores on scores for all to authenticated
  using (judge_id = (select auth.uid()) and team_id in (select my_judged_team_ids()))
  with check (judge_id = (select auth.uid()) and team_id in (select my_judged_team_ids()));

-- Live connections are for staff only, because the free plan allows 200.
-- Each person can listen only to their own alerts.
create policy listen_live on realtime.messages for select to authenticated
  using (realtime.topic() = 'user:' || (select auth.uid())::text
         and (select my_role()) in ('volunteer', 'coordinator', 'admin'));

-- Every new login starts as a participant. The role is never taken from what the
-- user sends, and a person is linked to their registration only once their email
-- is confirmed.
create function handle_login() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(
    (select full_name from participants where lower(email) = lower(new.email)
       and new.email_confirmed_at is not null), 'New user'))
  on conflict (id) do nothing;
  if new.email_confirmed_at is not null then
    update participants set user_id = new.id
      where lower(email) = lower(new.email) and user_id is null;
  end if;
  return new;
end $$;
create trigger on_login after insert or update of email_confirmed_at on auth.users
  for each row execute function handle_login();
