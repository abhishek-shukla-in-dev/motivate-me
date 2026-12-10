-- Row-level security on every table, found by the script itself so a table added later is
-- checked (or fails here until someone classifies it). Also the grants that keep signed-out
-- visitors out, the owner-only tables closed to everyone else, and add_xp, the only way XP
-- moves. Run after migrations, against a disposable database or production inside a
-- rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/rls_all_tables.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f81', 'rls-alice@example.test'),
  ('00000000-0000-0000-0000-000000000f82', 'rls-bob@example.test');

insert into public.boosts (id, text) values ('sql-rls-boost', 'A boost to favorite');
insert into public.challenges (id, title, description, duration_days, xp_reward)
values ('sql-rls-challenge', 'RLS test', 'A challenge to join', 7, 10);

-- Alice has one row in every table that has a user_id column, and Bob has one note she can report.
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-000000000f81';
  b constant uuid := '00000000-0000-0000-0000-000000000f82';
  g uuid;
  e uuid;
  n uuid;
begin
  insert into public.boost_favorites (user_id, boost_id) values (a, 'sql-rls-boost');
  insert into public.daily_boost_state (user_id, day_key, offset_count) values (a, current_date, 1);
  insert into public.goals (user_id, title) values (a, 'Alice goal') returning id into g;
  insert into public.tiny_steps (user_id, goal_id, text, scheduled_for) values (a, g, 'Alice step', current_date);
  insert into public.repeating_steps (user_id, goal_id, text) values (a, g, 'Alice repeat');
  insert into public.challenge_enrollments (user_id, challenge_id, start_day) values (a, 'sql-rls-challenge', current_date)
    returning id into e;
  insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key) values (a, e, 1, current_date);
  insert into public.badges (user_id, badge_key) values (a, 'first_step');
  insert into public.cheer_notes (user_id, body, day_key) values (a, 'Alice note', current_date);
  insert into public.cheer_notes (user_id, body, day_key) values (b, 'Bob note', current_date) returning id into n;
  insert into public.cheer_note_reports (note_id, user_id) values (n, a);
  insert into public.note_reactions (note_id, user_id, kind) values (n, a, 'heart');
  insert into public.analytics_events (user_id, name) values (a, 'probe');
  insert into public.ai_requests (user_id) values (a);
  insert into public.feedback (user_id, body) values (a, 'Alice feedback');
  insert into public.buddy_invites (code, user_id, expires_at) values ('ABCD1234', a, now() + interval '1 day');
  insert into public.notifications (user_id, kind, title) values (a, 'step_completed', 'Alice completed a step');
  insert into public.app_owners (user_id) values (a);
end $$;

-- 1. Every table in the public schema has row-level security on.
do $$
declare
  names text;
begin
  select string_agg(c.relname, ', ') into names
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if names is not null then
    raise exception 'FAIL row-level security is off for: %', names;
  end if;
end $$;

-- 2. Every table is either per-person (has user_id, and Alice has a fixture row above) or on
-- the short list of tables that are not. A new table must fit one of those, or this fails.
do $$
declare
  t record;
  known_other text[] := array['profiles', 'boosts', 'challenges', 'app_settings', 'announcements', 'admin_actions', 'buddy_pairs', 'buddy_cheers'];
  n bigint;
begin
  for t in
    select c.relname,
           exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped) as has_user_id
      from pg_class c
      join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind in ('r', 'p')
     order by c.relname
  loop
    if t.has_user_id then
      execute format('select count(*) from public.%I where user_id = $1', t.relname)
        into n using '00000000-0000-0000-0000-000000000f81'::uuid;
      if n = 0 then
        raise exception 'FAIL table % has a user_id column but no fixture row for Alice. Add one at the top of this file.', t.relname;
      end if;
    elsif not (t.relname = any (known_other)) then
      raise exception 'FAIL table % is new. Decide who may read and write it, add a check here, then list it in known_other.', t.relname;
    end if;
  end loop;
end $$;

create temp table alice_before (tbl text, n bigint);
do $$
declare
  t text;
  n bigint;
begin
  for t in
    select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind in ('r', 'p')
       and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped)
  loop
    execute format('select count(*) from public.%I where user_id = $1', t) into n
      using '00000000-0000-0000-0000-000000000f81'::uuid;
    insert into alice_before values (t, n);
  end loop;
end $$;

-- 3. Bob cannot read, change or delete any of Alice's rows in any table. A table that refuses
-- him outright counts as a pass.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f82","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-000000000f81';
  t text;
  n bigint;
  rows_changed bigint;
begin
  for t in
    select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind in ('r', 'p')
       and exists (select 1 from pg_attribute x where x.attrelid = c.oid and x.attname = 'user_id' and not x.attisdropped)
     order by c.relname
  loop
    begin
      execute format('select count(*) from public.%I where user_id = $1', t) into n using a;
      if n <> 0 then
        raise exception 'FAIL Bob can read % of Alice''s rows in %', n, t;
      end if;
    exception when insufficient_privilege then
      null;
    end;

    begin
      execute format('update public.%I set user_id = user_id where user_id = $1', t) using a;
      get diagnostics rows_changed = row_count;
      if rows_changed <> 0 then
        raise exception 'FAIL Bob updated % of Alice''s rows in %', rows_changed, t;
      end if;
    exception when insufficient_privilege then
      null;
    end;

    begin
      execute format('delete from public.%I where user_id = $1', t) using a;
      get diagnostics rows_changed = row_count;
      if rows_changed <> 0 then
        raise exception 'FAIL Bob deleted % of Alice''s rows in %', rows_changed, t;
      end if;
    exception when insufficient_privilege then
      null;
    end;
  end loop;

  -- Profiles are keyed by id.
  if (select count(*) from public.profiles where id = a) <> 0 then
    raise exception 'FAIL Bob can read Alice''s profile';
  end if;
  update public.profiles set display_name = 'Hijacked' where id = a;
  get diagnostics rows_changed = row_count;
  if rows_changed <> 0 then
    raise exception 'FAIL Bob renamed Alice';
  end if;
end $$;
reset role;

do $$
begin
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-000000000f81') = 'Hijacked' then
    raise exception 'FAIL Alice was renamed';
  end if;
end $$;
do $$
declare
  r record;
  now_count bigint;
begin
  for r in select b.tbl, b.n as before_n from alice_before b loop
    execute format('select count(*) from public.%I where user_id = $1', r.tbl) into now_count
      using '00000000-0000-0000-0000-000000000f81'::uuid;
    if now_count <> r.before_n then
      raise exception 'FAIL Alice''s rows in % changed from % to %', r.tbl, r.before_n, now_count;
    end if;
  end loop;
end $$;

-- 4. Signed-out visitors have no privileges on any table, view or sequence in the schema.
do $$
declare
  names text;
begin
  select string_agg(c.relname, ', ') into names
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public'
     and c.relkind in ('r', 'p', 'v', 'm')
     and case when c.relkind in ('r', 'p', 'v', 'm')
              then has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
         end;
  if names is not null then
    raise exception 'FAIL signed-out visitors hold privileges on: %', names;
  end if;

  select string_agg(c.relname, ', ') into names
    from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relkind = 'S'
     and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage,select,update') end;
  if names is not null then
    raise exception 'FAIL signed-out visitors hold privileges on sequences: %', names;
  end if;
end $$;

-- 5. Tables only the owner functions may change are closed to signed-in people.
do $$
begin
  if has_table_privilege('authenticated', 'public.app_owners', 'select,insert,update,delete')
     or has_table_privilege('authenticated', 'public.admin_actions', 'select,insert,update,delete') then
    raise exception 'FAIL signed-in people hold privileges on the owner list or the audit log';
  end if;
  if has_table_privilege('authenticated', 'public.feedback', 'select,update,delete') then
    raise exception 'FAIL signed-in people can read, change or delete feedback';
  end if;
  if has_table_privilege('authenticated', 'public.note_reactions', 'insert,update,delete,truncate') then
    raise exception 'FAIL signed-in people can write reactions without going through toggle_note_reaction';
  end if;
  if has_table_privilege('authenticated', 'public.app_settings', 'insert,update,delete')
     or has_table_privilege('authenticated', 'public.announcements', 'insert,update,delete') then
    raise exception 'FAIL signed-in people can write settings or announcements';
  end if;
end $$;

-- Bob tries every kind of write on the shared content and owner tables. Each is refused outright
-- or changes nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f82","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  stmt text;
  rows_changed bigint;
  must_raise text[] := array[
    $s$insert into public.boosts (id, text) values ('sql-rls-intruder', 'x')$s$,
    $s$insert into public.challenges (id, title, description, duration_days, xp_reward) values ('sql-rls-intruder', 't', 'd', 1, 1)$s$,
    $s$insert into public.app_settings (key, value) values ('wall_enabled', 'true'::jsonb)$s$,
    $s$insert into public.announcements (body) values ('x')$s$,
    $s$insert into public.admin_actions (action) values ('x')$s$,
    $s$insert into public.app_owners (user_id) values ('00000000-0000-0000-0000-000000000f82')$s$,
    $s$update public.profiles set xp = 9999 where id = '00000000-0000-0000-0000-000000000f82'$s$
  ];
  must_change_nothing text[] := array[
    $s$update public.boosts set text = 'changed'$s$,
    $s$delete from public.boosts$s$,
    $s$update public.challenges set xp_reward = 9999$s$,
    $s$delete from public.challenges$s$,
    $s$update public.app_settings set value = 'false'::jsonb$s$,
    $s$delete from public.app_settings$s$,
    $s$update public.announcements set body = 'changed'$s$,
    $s$delete from public.announcements$s$
  ];
begin
  foreach stmt in array must_raise loop
    begin
      execute stmt;
      raise exception 'FAIL a signed-in person ran: %', stmt;
    exception when insufficient_privilege then
      null;
    end;
  end loop;

  foreach stmt in array must_change_nothing loop
    begin
      execute stmt;
      get diagnostics rows_changed = row_count;
      if rows_changed <> 0 then
        raise exception 'FAIL a signed-in person changed % rows with: %', rows_changed, stmt;
      end if;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.boosts where id = 'sql-rls-intruder' or text = 'changed')
     or exists (select 1 from public.challenges where id = 'sql-rls-intruder') then
    raise exception 'FAIL shared content was changed by a signed-in person';
  end if;
  if (select value from public.app_settings where key = 'wall_enabled') is null then
    raise exception 'FAIL a signed-in person removed a setting';
  end if;
end $$;

-- 6. XP moves only through add_xp: capped at 500 a call, never negative, nothing for no one.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f81","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.add_xp(10) <> 10 then raise exception 'FAIL add_xp(10) did not give 10'; end if;
  if public.add_xp(10000) <> 510 then raise exception 'FAIL add_xp is not capped at 500 a call'; end if;
  if public.add_xp(-50) <> 510 then raise exception 'FAIL a negative award took XP away'; end if;
  if public.add_xp(0) <> 510 then raise exception 'FAIL add_xp(0) changed XP'; end if;
  if public.add_xp(null) <> 510 then raise exception 'FAIL a missing amount gave XP'; end if;
end $$;
reset role;
do $$
begin
  if (select xp from public.profiles where id = '00000000-0000-0000-0000-000000000f81') <> 510 then
    raise exception 'FAIL the profile does not hold the XP add_xp reported';
  end if;
  if (select xp from public.profiles where id = '00000000-0000-0000-0000-000000000f82') <> 0 then
    raise exception 'FAIL add_xp gave XP to someone else';
  end if;
end $$;

-- A token for someone with no profile gets nothing back and changes nothing.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f99","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.add_xp(10) is not null then
    raise exception 'FAIL add_xp returned a value for someone with no profile';
  end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: row-level security is on for every table, every per-person table hides Alice from Bob for read, update and delete, signed-out visitors hold no privileges, owner-only tables and shared content refuse signed-in writes, and add_xp is capped and never negative';
end $$;

rollback;
