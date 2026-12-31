-- Login, staff roles and the participant list

-- Runs when someone logs in for the first time or confirms their email. The role
-- comes from the staff list, and only for a confirmed email address.
create function private.handle_login() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  login_email text := lower(new.email);
  listed staff;
begin
  if new.email_confirmed_at is not null then
    select * into listed from staff where email = login_email;
    update participants set user_id = new.id where email = login_email and user_id is null;
  end if;

  insert into profiles (id, full_name, role) values (
    new.id,
    coalesce(listed.full_name, (select full_name from participants where user_id = new.id), 'Guest'),
    coalesce(listed.role, 'participant'))
  on conflict (id) do update set full_name = excluded.full_name, role = excluded.role;
  return new;
end $$;

create trigger on_login after insert or update of email, email_confirmed_at on auth.users
  for each row execute function private.handle_login();

-- Adds a staff member or changes their role. Works before or after they log in.
create function set_staff(staff_email text, staff_name text, staff_role app_role) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  staff_email := lower(trim(staff_email));
  if staff_role <> 'admin' and exists (
      select 1 from auth.users where id = auth.uid() and lower(email) = staff_email) then
    raise exception 'You cannot remove your own admin access';
  end if;
  if exists (select 1 from participants where email = staff_email) then
    raise exception 'This email is registered as a participant';
  end if;
  insert into staff (email, full_name, role) values (staff_email, trim(staff_name), staff_role)
    on conflict (email) do update set full_name = excluded.full_name, role = excluded.role;
  update profiles p set role = staff_role, full_name = trim(staff_name)
    from auth.users u
    where u.id = p.id and lower(u.email) = staff_email and u.email_confirmed_at is not null;
end $$;

create function remove_staff(staff_email text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  staff_email := lower(trim(staff_email));
  if exists (select 1 from auth.users where id = auth.uid() and lower(email) = staff_email) then
    raise exception 'You cannot remove your own admin access';
  end if;
  delete from staff where email = staff_email;
  update profiles p set role = 'participant' from auth.users u
    where u.id = p.id and lower(u.email) = staff_email;
  -- Their unfinished duties go back to being empty.
  delete from duty_shifts d using auth.users u
    where u.id = d.user_id and lower(u.email) = staff_email and d.checked_in_at is null;
end $$;

create function list_staff() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'email', s.email, 'full_name', s.full_name, 'role', s.role, 'user_id', u.id)
      order by s.role desc, s.full_name), '[]')
    from staff s left join auth.users u
      on lower(u.email) = s.email and u.email_confirmed_at is not null);
end $$;

-- Adds or updates up to 500 people, matched by email. Bad rows are reported and
-- skipped, and good rows are still saved.
create function import_participants(people jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  item record;
  team uuid;
  is_new boolean;
  added int := 0;
  updated int := 0;
  errors jsonb := '[]'::jsonb;
begin
  perform private.require_admin();
  if jsonb_typeof(people) <> 'array' or jsonb_array_length(people) > 500 then
    raise exception 'Send a list of at most 500 people';
  end if;

  for item in
    select x.ordinality as line, trim(x.value ->> 'full_name') as full_name,
      lower(trim(x.value ->> 'email')) as email, nullif(trim(x.value ->> 'phone'), '') as phone,
      nullif(trim(x.value ->> 'college'), '') as college, nullif(trim(x.value ->> 'team'), '') as team,
      nullif(trim(x.value ->> 'track'), '') as track
    from jsonb_array_elements(people) with ordinality x
  loop
    begin
      if coalesce(item.full_name, '') = '' then raise exception 'Name is missing'; end if;
      if coalesce(item.email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'Email is not valid';
      end if;
      if exists (select 1 from staff where email = item.email) then
        raise exception 'This email is on the staff list';
      end if;

      team := null;
      if item.team is not null then
        select id into team from teams where lower(name) = lower(item.team);
        if team is null then
          insert into teams (name, track) values (item.team, item.track) returning id into team;
        elsif item.track is not null then
          update teams set track = item.track where id = team;
        end if;
      end if;

      insert into participants (full_name, email, phone, college, team_id, user_id)
        values (item.full_name, item.email, item.phone, item.college, team,
          (select id from auth.users
           where lower(email) = item.email and email_confirmed_at is not null limit 1))
        on conflict (email) do update set full_name = excluded.full_name, phone = excluded.phone,
          college = excluded.college, team_id = excluded.team_id,
          user_id = coalesce(participants.user_id, excluded.user_id)
        returning xmax = 0 into is_new;
      if is_new then added := added + 1; else updated := updated + 1; end if;
    exception when others then
      errors := errors || jsonb_build_object('line', item.line, 'email', item.email, 'reason', sqlerrm);
    end;
  end loop;

  update profiles set full_name = p.full_name from participants p
    where p.user_id = profiles.id and profiles.full_name is distinct from p.full_name;
  insert into audit_log (actor, action, detail) values (auth.uid(), 'participants.imported',
    jsonb_build_object('added', added, 'updated', updated, 'errors', jsonb_array_length(errors)));
  return jsonb_build_object('added', added, 'updated', updated, 'errors', errors);
end $$;
