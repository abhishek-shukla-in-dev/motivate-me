-- Profile column checks. People can change their own name, timezone, onboarding
-- flag and boost themes, but not their XP. Run after migrations, against a disposable database or
-- production inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/profile_column_grants.sql
-- Raises "FAIL: ..." if a check fails. Otherwise raises "RESULTS: ..." with the
-- checks that passed. Either way the whole script rolls back.

begin;

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000000c1', 'xp-test@example.test');
-- The handle_new_user trigger creates the profile row.

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  r text := '';
  n integer;
begin
  -- XP cannot be written directly. The only way to earn it is add_xp().
  begin
    update public.profiles set xp = 999 where id = '00000000-0000-0000-0000-0000000000c1';
    r := r || 'FAIL xp writable; ';
  exception when insufficient_privilege then
    r := r || 'xp refused; ';
  end;

  -- The three columns the app writes still work.
  update public.profiles set display_name = 'Test Name' where id = '00000000-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'display_name ok; ' else 'FAIL display_name; ' end;

  update public.profiles set timezone = 'Asia/Kolkata' where id = '00000000-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'timezone ok; ' else 'FAIL timezone; ' end;

  update public.profiles set onboarded_at = now() where id = '00000000-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'onboarded_at ok; ' else 'FAIL onboarded_at; ' end;

  -- Boost themes can be set (up to three, kept short) and cleared.
  update public.profiles set boost_themes = array['focus', 'habits'] where id = '00000000-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'boost_themes ok; ' else 'FAIL boost_themes; ' end;

  begin
    update public.profiles set boost_themes = array['a', 'b', 'c', 'd'] where id = '00000000-0000-0000-0000-0000000000c1';
    r := r || 'FAIL four themes accepted; ';
  exception when check_violation then
    r := r || 'four themes refused; ';
  end;

  begin
    update public.profiles set boost_themes = array[repeat('x', 101)] where id = '00000000-0000-0000-0000-0000000000c1';
    r := r || 'FAIL a very long theme accepted; ';
  exception when check_violation then
    r := r || 'long theme refused; ';
  end;

  update public.profiles set boost_themes = '{}' where id = '00000000-0000-0000-0000-0000000000c1';
  get diagnostics n = row_count;
  r := r || case when n = 1 then 'themes cleared; ' else 'FAIL clear themes; ' end;

  if r like '%FAIL%' then
    raise exception 'FAIL: %', r;
  end if;
  raise exception 'RESULTS: %', r;
end $$;

rollback;
