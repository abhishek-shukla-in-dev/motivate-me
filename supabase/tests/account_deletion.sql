-- Account deletion. delete_my_account() removes the signed-in person and everything they own,
-- and nothing that belongs to anyone else. The script finds every public table with a user_id
-- column by itself, so a table added later without a cascade (or without a fixture row here)
-- is caught. Run after migrations, against a disposable database or production inside a
-- rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/account_deletion.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f41', 'leaver@example.test'),
  ('00000000-0000-0000-0000-000000000f42', 'stayer@example.test');

insert into public.boosts (id, text) values ('sql-del-boost', 'A boost to favorite');
insert into public.challenges (id, title, description, duration_days, xp_reward)
values ('sql-del-challenge', 'Deletion test', 'A challenge to join', 7, 10);

-- Both people get one row in every table that is theirs, so the check is not one-sided.
do $$
declare
  u uuid;
  g uuid;
  e uuid;
  n uuid;
begin
  foreach u in array array['00000000-0000-0000-0000-000000000f41', '00000000-0000-0000-0000-000000000f42']::uuid[] loop
    insert into public.boost_favorites (user_id, boost_id) values (u, 'sql-del-boost');
    insert into public.daily_boost_state (user_id, day_key, offset_count) values (u, current_date, 1);
    insert into public.goals (user_id, title) values (u, 'A goal') returning id into g;
    insert into public.tiny_steps (user_id, goal_id, text, scheduled_for) values (u, g, 'A step', current_date);
    insert into public.repeating_steps (user_id, goal_id, text) values (u, g, 'A repeat');
    insert into public.challenge_enrollments (user_id, challenge_id, start_day) values (u, 'sql-del-challenge', current_date)
      returning id into e;
    insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key) values (u, e, 1, current_date);
    insert into public.badges (user_id, badge_key) values (u, 'first_step');
    insert into public.cheer_notes (user_id, body, day_key) values (u, 'Be well', current_date);
    insert into public.analytics_events (user_id, name) values (u, 'probe');
    insert into public.ai_requests (user_id) values (u);
    insert into public.feedback (user_id, body) values (u, 'A thought');
    insert into public.buddy_invites (code, user_id, expires_at)
      values (upper(substr(md5(u::text), 1, 8)), u, now() + interval '1 day');
    insert into public.notifications (user_id, kind, title) values (u, 'step_completed', 'Completed a step');
    insert into public.app_owners (user_id) values (u);
  end loop;

  -- Each of them reported the other's note.
  insert into public.cheer_note_reports (note_id, user_id)
    select n.id, case when n.user_id = '00000000-0000-0000-0000-000000000f41'
                      then '00000000-0000-0000-0000-000000000f42'::uuid
                      else '00000000-0000-0000-0000-000000000f41'::uuid end
      from public.cheer_notes n
     where n.user_id in ('00000000-0000-0000-0000-000000000f41', '00000000-0000-0000-0000-000000000f42');

  -- And reacted to it.
  insert into public.note_reactions (note_id, user_id, kind)
    select n.id, case when n.user_id = '00000000-0000-0000-0000-000000000f41'
                      then '00000000-0000-0000-0000-000000000f42'::uuid
                      else '00000000-0000-0000-0000-000000000f41'::uuid end, 'heart'
      from public.cheer_notes n
     where n.user_id in ('00000000-0000-0000-0000-000000000f41', '00000000-0000-0000-0000-000000000f42');
end $$;

-- The audit log keeps its history when its owner goes: the owner reference is cleared, not the row.
insert into public.admin_actions (owner_id, action, target)
values ('00000000-0000-0000-0000-000000000f41', 'deletion_probe', 'target');

-- Row counts per person and per table, for every public table that has a user_id column.
create temp table rows_before (uid uuid, tbl text, n bigint);
create temp table rows_after (uid uuid, tbl text, n bigint);
create function pg_temp.count_rows(into_table text) returns void language plpgsql as $f$
declare
  t text;
  u uuid;
  n bigint;
begin
  for t in
    select c.relname
      from pg_class c
      join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public' and c.relkind = 'r'
       and exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped)
     order by c.relname
  loop
    foreach u in array array['00000000-0000-0000-0000-000000000f41', '00000000-0000-0000-0000-000000000f42']::uuid[] loop
      execute format('select count(*) from public.%I where user_id = $1', t) into n using u;
      execute format('insert into %I values ($1, $2, $3)', into_table) using u, t, n;
    end loop;
  end loop;
end $f$;
select pg_temp.count_rows('rows_before');

do $$
begin
  if exists (select 1 from rows_before where n = 0) then
    raise exception 'FAIL no fixture row in: %. Add one for the new table.',
      (select string_agg(distinct tbl, ', ') from rows_before where n = 0);
  end if;
  if (select count(distinct tbl) from rows_before) < 15 then
    raise exception 'FAIL expected at least 15 tables with a user_id column, found %',
      (select count(distinct tbl) from rows_before);
  end if;
end $$;

-- 1. A token with no identity cannot delete anyone.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.delete_my_account();
    raise exception 'FAIL delete_my_account ran with no identity';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Not signed in' then raise; end if;
  end;
end $$;
reset role;
do $$
begin
  if (select count(*) from auth.users where id in ('00000000-0000-0000-0000-000000000f41', '00000000-0000-0000-0000-000000000f42')) <> 2 then
    raise exception 'FAIL a refused deletion removed someone';
  end if;
end $$;

-- 2. The leaver deletes their own account.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f41","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;

select pg_temp.count_rows('rows_after');

do $$
begin
  if exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000f41') then
    raise exception 'FAIL the account is still in auth.users';
  end if;
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000f41') then
    raise exception 'FAIL the profile survived the deletion';
  end if;

  -- Nothing of the leaver's is left in any table.
  if exists (select 1 from rows_after where uid = '00000000-0000-0000-0000-000000000f41' and n <> 0) then
    raise exception 'FAIL rows left behind in: %',
      (select string_agg(tbl || ' (' || n || ')', ', ')
         from rows_after where uid = '00000000-0000-0000-0000-000000000f41' and n <> 0);
  end if;

  -- Everything of the other person's is exactly as it was. The exceptions are their report and
  -- their reaction on the leaver's note: they go with the note they were about (checked just below).
  if exists (
    select 1 from rows_before b
      join rows_after a on a.uid = b.uid and a.tbl = b.tbl
     where b.uid = '00000000-0000-0000-0000-000000000f42' and a.n <> b.n
       and b.tbl not in ('cheer_note_reports', 'note_reactions')
  ) then
    raise exception 'FAIL the deletion changed the other person''s rows in: %',
      (select string_agg(b.tbl, ', ') from rows_before b
         join rows_after a on a.uid = b.uid and a.tbl = b.tbl
        where b.uid = '00000000-0000-0000-0000-000000000f42' and a.n <> b.n
          and b.tbl not in ('cheer_note_reports', 'note_reactions'));
  end if;
  if (select n from rows_after where uid = '00000000-0000-0000-0000-000000000f42' and tbl = 'cheer_note_reports') <> 0 then
    raise exception 'FAIL a report on the leaver''s note outlived the note';
  end if;
  if (select n from rows_after where uid = '00000000-0000-0000-0000-000000000f42' and tbl = 'note_reactions') <> 0 then
    raise exception 'FAIL a reaction on the leaver''s note outlived the note';
  end if;
  if (select count(*) from public.cheer_notes where user_id = '00000000-0000-0000-0000-000000000f42') <> 1 then
    raise exception 'FAIL the other person''s note was removed';
  end if;
  if not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000f42') then
    raise exception 'FAIL the other person''s profile is gone';
  end if;
  if not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000f42') then
    raise exception 'FAIL the other person''s account is gone';
  end if;

  -- Reports the leaver made on someone else's note are gone with them.
  if exists (select 1 from public.cheer_note_reports where user_id = '00000000-0000-0000-0000-000000000f41') then
    raise exception 'FAIL the leaver''s reports survived';
  end if;

  -- Reactions the leaver made on someone else's note are gone with them.
  if exists (select 1 from public.note_reactions where user_id = '00000000-0000-0000-0000-000000000f41') then
    raise exception 'FAIL the leaver''s reactions survived';
  end if;

  -- The audit row stays, with the owner reference cleared.
  if (select count(*) from public.admin_actions where action = 'deletion_probe' and owner_id is null) <> 1 then
    raise exception 'FAIL the audit row was removed or still names the deleted owner';
  end if;
end $$;

-- 3. The stayer's own session still works and sees their data.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f42","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.goals) <> 1 or (select count(*) from public.badges) <> 1 then
    raise exception 'FAIL the other person lost their own data';
  end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: deleting an account clears every table with a user_id (%), leaves the other person untouched, keeps the audit row with the owner cleared, and refuses a token with no identity',
    (select count(distinct tbl) from rows_before);
end $$;

rollback;
