-- Tests repeating_steps.days_of_week default and check constraints.
-- Runs in a rolled-back transaction so nothing is left behind.

begin;

do $$
declare
  u uuid := gen_random_uuid();
  g uuid;
  r_default smallint[];
  r_custom smallint[];
  passed int := 0;
  failed int := 0;
begin
  insert into auth.users (id, email) values (u, 'repeat-' || u || '@test.local');
  insert into public.goals (user_id, title) values (u, 'Move') returning id into g;

  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  -- 1. Default schedule is all seven days.
  insert into public.repeating_steps (user_id, goal_id, text)
    values (u, g, 'Stretch') returning days_of_week into r_default;
  if r_default = array[1,2,3,4,5,6,7]::smallint[] then
    passed := passed + 1;
  else
    failed := failed + 1;
    raise notice 'FAIL: default days_of_week was %', r_default;
  end if;

  -- 2. Custom subset (Mon/Wed/Fri) is accepted.
  insert into public.repeating_steps (user_id, goal_id, text, days_of_week)
    values (u, g, 'Run', array[1,3,5]::smallint[]) returning days_of_week into r_custom;
  if r_custom = array[1,3,5]::smallint[] then
    passed := passed + 1;
  else
    failed := failed + 1;
    raise notice 'FAIL: custom days_of_week was %', r_custom;
  end if;

  -- 3. Empty array is refused.
  begin
    insert into public.repeating_steps (user_id, goal_id, text, days_of_week)
      values (u, g, 'Bad empty', array[]::smallint[]);
    failed := failed + 1;
    raise notice 'FAIL: empty days_of_week was allowed';
  exception when check_violation then
    passed := passed + 1;
  end;

  -- 4. Out-of-range weekday (0 or 8) is refused.
  begin
    insert into public.repeating_steps (user_id, goal_id, text, days_of_week)
      values (u, g, 'Bad range', array[1,8]::smallint[]);
    failed := failed + 1;
    raise notice 'FAIL: out-of-range weekday was allowed';
  exception when check_violation then
    passed := passed + 1;
  end;

  -- 5. Duplicate weekdays are refused.
  begin
    insert into public.repeating_steps (user_id, goal_id, text, days_of_week)
      values (u, g, 'Bad dup', array[1,1]::smallint[]);
    failed := failed + 1;
    raise notice 'FAIL: duplicate weekday was allowed';
  exception when check_violation then
    passed := passed + 1;
  end;

  raise notice 'RESULTS: % passed, % failed', passed, failed;
  if failed > 0 then
    raise exception 'repeating_schedules failed';
  end if;
end $$;

rollback;
