-- Who can see and change what. Everything is closed unless a line below opens it.
--
--   admin        everything
--   coordinator  only the room they are on duty in, only while on duty
--   volunteer    only scanning, only at their assigned checkpoint
--   judge        only the teams assigned to them
--   participant  only their own team
--
-- Most reads and every sensitive action go through a function that checks the
-- caller first (0003 to 0007). Tables are opened only where that is simpler.

-- The "private" schema is not reachable from the internet.
create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = public, pg_temp as
$$ select role from profiles where id = auth.uid() $$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce((select role = 'admin' from profiles where id = auth.uid()), false) $$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.is_admin() then
    raise exception 'Only admins can do this' using errcode = '42501';
  end if;
end $$;

create function private.my_team_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select team_id from participants where user_id = auth.uid() $$;

-- On duty means checked in and not yet handed over. Access ends by itself one
-- hour after the shift, so a forgotten handover does not leave the door open.
create function private.on_duty(shift public.duty_shifts) returns boolean
language sql stable set search_path = public, pg_temp as
$$ select shift.checked_in_at is not null and shift.ended_at is null
     and now() < shift.ends_at + interval '1 hour' $$;

create function private.my_room_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select d.room_id from duty_shifts d
   where d.user_id = auth.uid() and d.room_id is not null and private.on_duty(d)
     and private.my_role() = 'coordinator' $$;

create function private.my_room_team_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select team_id from room_allocations where room_id in (select private.my_room_ids()) $$;

create function private.submissions_open() returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce((select now() between starts_at and submissions_close_at
                    from event_settings), false) $$;

-- ---------- Tables ----------

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;

  -- Tables that admins edit directly in the app.
  foreach t in array array['event_settings', 'schedule_items', 'announcements', 'teams',
    'participants', 'rooms', 'checkpoints', 'duty_shifts'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_all on public.%I for all to authenticated
      using ((select private.is_admin())) with check ((select private.is_admin()))', t);
  end loop;

  -- Records that even an admin can only read, so history cannot be rewritten.
  foreach t in array array['profiles', 'staff', 'room_allocations', 'scans', 'rests', 'scores',
    'judge_assignments', 'audit_log'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy admin_read on public.%I for select to authenticated
      using ((select private.is_admin()))', t);
  end loop;
end $$;

-- Everyone who is logged in can read the event rules.
create policy read_all on event_settings for select to authenticated using (true);

create policy read_own on profiles for select to authenticated
  using (id = (select auth.uid()));
create policy read_own on participants for select to authenticated
  using (user_id = (select auth.uid()));

-- Help desk: a team raises a ticket, and the coordinator of its room works on it.
grant select, insert on help_tickets to authenticated;
grant update (status, assigned_to) on help_tickets to authenticated;
create policy admin_all on help_tickets for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy read_tickets on help_tickets for select to authenticated
  using (team_id = (select private.my_team_id())
         or team_id in (select private.my_room_team_ids()));
create policy raise_ticket on help_tickets for insert to authenticated
  with check (team_id = (select private.my_team_id()) and raised_by = (select auth.uid())
              and status = 'open' and assigned_to is null);
create policy work_ticket on help_tickets for update to authenticated
  using (team_id in (select private.my_room_team_ids()))
  with check (team_id in (select private.my_room_team_ids()));

-- Submissions close by the server's clock, not the phone's.
grant select, insert on submissions to authenticated;
-- team_id is needed to save over an earlier version. The rule below keeps it their own.
grant update (team_id, title, repo_url, demo_url, updated_at) on submissions to authenticated;
create policy admin_read on submissions for select to authenticated
  using ((select private.is_admin()));
create policy read_own_team on submissions for select to authenticated
  using (team_id = (select private.my_team_id()));
create policy submit on submissions for insert to authenticated
  with check (team_id = (select private.my_team_id()) and (select private.submissions_open()));
create policy edit_submission on submissions for update to authenticated
  using (team_id = (select private.my_team_id()) and (select private.submissions_open()))
  with check (team_id = (select private.my_team_id()));

grant select on notifications to authenticated;
grant update (read_at) on notifications to authenticated;
create policy read_own on notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy mark_read on notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Live connections are for staff only, because the free plan allows 200.
-- Each person can listen only to their own alerts, and nobody can send.
create policy staff_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast'
         and (select realtime.topic()) = 'user:' || (select auth.uid())::text
         and (select private.my_role()) in ('volunteer', 'coordinator', 'admin'));

-- ---------- Change history ----------

create function private.log_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into audit_log (actor, action, detail) values (auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    jsonb_strip_nulls(jsonb_build_object(
      'before', case when tg_op <> 'INSERT' then to_jsonb(old) end,
      'after', case when tg_op <> 'DELETE' then to_jsonb(new) end)));
  return null;
end $$;

create trigger log_change after insert or update or delete on staff
  for each row execute function private.log_change();
create trigger log_change after insert or update or delete on event_settings
  for each row execute function private.log_change();
create trigger log_change after insert or update or delete on announcements
  for each row execute function private.log_change();
create trigger log_change after insert or update or delete on duty_shifts
  for each row execute function private.log_change();
create trigger log_change after update or delete on participants
  for each row when (pg_trigger_depth() = 0) execute function private.log_change();
