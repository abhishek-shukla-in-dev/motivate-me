-- Goal completion rules. Run after migrations, against a disposable database or production
-- inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/goal_completion.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'goal-a-test@example.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'goal-b-test@example.test');
insert into public.goals (id, user_id, title) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', 'Alice goal');

-- 1. The owner can set a target day and mark the goal done (done also means archived).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  update public.goals set target_day = '2026-12-31' where id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL owner could not set a target day'; end if;

  update public.goals set archived = true, completed_at = now() where id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL owner could not complete a goal'; end if;

  if (select target_day from public.goals where id = '00000000-0000-0000-0000-0000000000a1') <> date '2026-12-31' then
    raise exception 'FAIL target day not saved';
  end if;
end $$;

-- 2. A goal cannot be done and active at the same time.
do $$
begin
  begin
    update public.goals set archived = false where id = '00000000-0000-0000-0000-0000000000a1';
    raise exception 'FAIL a completed goal was made active without clearing completed_at';
  exception when check_violation then
    null;
  end;
  update public.goals set archived = false, completed_at = null where id = '00000000-0000-0000-0000-0000000000a1';
  if (select completed_at from public.goals where id = '00000000-0000-0000-0000-0000000000a1') is not null then
    raise exception 'FAIL restoring did not clear completed_at';
  end if;
end $$;

-- 3. The finisher badge is accepted once; other made-up badge keys are still refused.
do $$
declare
  n integer;
begin
  insert into public.badges (user_id, badge_key) values ('00000000-0000-0000-0000-0000000000f1', 'goal_done');
  begin
    insert into public.badges (user_id, badge_key) values ('00000000-0000-0000-0000-0000000000f1', 'goal_done');
    raise exception 'FAIL the finisher badge was granted twice';
  exception when unique_violation then
    null;
  end;
  begin
    insert into public.badges (user_id, badge_key) values ('00000000-0000-0000-0000-0000000000f1', 'made_up');
    raise exception 'FAIL an unknown badge key was accepted';
  exception when check_violation then
    null;
  end;
end $$;

-- 4. Someone else cannot change the goal.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
do $$
declare
  n integer;
begin
  update public.goals set target_day = '2027-01-01', archived = true, completed_at = now()
    where id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL another person changed a goal'; end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: owner sets target and completes, done implies archived, finisher badge once, other badge keys refused, others cannot change goals';
end $$;

rollback;
