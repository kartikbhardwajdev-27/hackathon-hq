-- Who can see and change what

create function my_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create function my_team_id() returns uuid
language sql stable security definer set search_path = public as
$$ select team_id from participants where user_id = auth.uid() $$;

create function is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(my_role() in ('volunteer', 'admin'), false) $$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin', false) $$;

alter table profiles enable row level security;
alter table teams enable row level security;
alter table participants enable row level security;
alter table rooms enable row level security;
alter table room_allocations enable row level security;
alter table checkpoints enable row level security;
alter table scans enable row level security;
alter table schedule_items enable row level security;
alter table announcements enable row level security;
alter table help_tickets enable row level security;
alter table submissions enable row level security;
alter table scores enable row level security;
alter table audit_log enable row level security;

-- Admins manage everything except scans and the audit log, which nobody edits.
create policy admin_all on profiles for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on teams for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on participants for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on rooms for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on room_allocations for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on checkpoints for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on schedule_items for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on announcements for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on help_tickets for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on submissions for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_read on scores for select to authenticated using (is_admin());
create policy admin_read on audit_log for select to authenticated using (is_admin());

-- Everyone who is logged in
create policy read_own on profiles for select to authenticated using (id = auth.uid());
create policy read_all on rooms for select to authenticated using (true);
create policy read_all on schedule_items for select to authenticated using (true);
create policy read_all on announcements for select to authenticated using (true);

-- Participants see their own team. Staff see everyone.
create policy read_team on teams for select to authenticated
  using (id = my_team_id() or is_staff() or my_role() = 'judge');
create policy read_team on participants for select to authenticated
  using (user_id = auth.uid() or team_id = my_team_id() or is_staff());
create policy read_team on room_allocations for select to authenticated
  using (team_id = my_team_id() or is_staff());
create policy staff_read on checkpoints for select to authenticated using (is_staff());
create policy staff_read on scans for select to authenticated using (is_staff());

create policy read_tickets on help_tickets for select to authenticated
  using (team_id = my_team_id() or is_staff());
create policy raise_ticket on help_tickets for insert to authenticated
  with check (team_id = my_team_id() and status = 'open' and assigned_to is null);
create policy work_ticket on help_tickets for update to authenticated
  using (is_staff()) with check (is_staff());

create policy read_submission on submissions for select to authenticated
  using (team_id = my_team_id() or my_role() = 'judge');
create policy submit on submissions for insert to authenticated
  with check (team_id = my_team_id());
create policy edit_submission on submissions for update to authenticated
  using (team_id = my_team_id()) with check (team_id = my_team_id());

create policy judge_scores on scores for all to authenticated
  using (my_role() = 'judge' and judge_id = auth.uid())
  with check (my_role() = 'judge' and judge_id = auth.uid());

-- Logged-in users may listen to the one live channel.
create policy listen_live on realtime.messages for select to authenticated
  using (realtime.topic() = 'event:live');
