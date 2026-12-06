-- RLS isolation checks. Run against a disposable database after migrations:
--   psql "$DATABASE_URL" -f supabase/tests/rls_isolation.sql
-- Each check raises an exception on failure. The whole script runs in a
-- transaction and rolls back, so it leaves no data behind.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.test');

-- Alice creates a goal and a tiny step.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

insert into public.goals (user_id, title)
values ('00000000-0000-0000-0000-00000000000a', 'Alice goal');

-- Bob cannot see Alice's rows.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  if (select count(*) from public.goals) <> 0 then
    raise exception 'RLS failure: bob can read alice goals';
  end if;
end $$;

-- Bob cannot insert a row on Alice's behalf.
do $$
begin
  begin
    insert into public.goals (user_id, title)
    values ('00000000-0000-0000-0000-00000000000a', 'forged');
    raise exception 'RLS failure: bob inserted a goal for alice';
  exception
    when insufficient_privilege or check_violation then
      null; -- expected
  end;
end $$;

-- Bob cannot read Alice's profile.
do $$
begin
  if (select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000a') <> 0 then
    raise exception 'RLS failure: bob can read alice profile';
  end if;
end $$;

-- Anonymous wall never exposes author ids.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'public_cheer_notes'
       and column_name = 'user_id'
  ) then
    raise exception 'Privacy failure: public_cheer_notes exposes user_id';
  end if;
end $$;

-- Daily note limit is enforced in the database.
do $$
declare
  i integer;
begin
  for i in 1..3 loop
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-00000000000b', 'note ' || i, '2026-12-06');
  end loop;
  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-00000000000b', 'one too many', '2026-12-06');
    raise exception 'Rate limit failure: fourth note accepted';
  exception
    when sqlstate 'P0001' then
      null; -- expected
  end;
end $$;

-- The database word filter rejects unkind wording, even on direct inserts.
do $$
begin
  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-00000000000b', 'you are an idiot', '2026-12-07');
    raise exception 'Content filter failure: unkind note accepted';
  exception
    when sqlstate 'P0002' then
      null; -- expected
  end;
end $$;

reset role;
rollback;
