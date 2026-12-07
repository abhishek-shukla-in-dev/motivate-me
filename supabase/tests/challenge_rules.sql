-- Challenge rules enforced by the database: a run keeps the length and XP it started with,
-- retired challenges cannot be started, a person can have three active runs at a time, one
-- active run per challenge, and check-ins are one per day with a short optional note.
-- Run after migrations, against a disposable database or production inside a rolled-back
-- transaction:
--   npx supabase db query --remote --yes -f supabase/tests/challenge_rules.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f51', 'runner-one@example.test'),
  ('00000000-0000-0000-0000-000000000f52', 'runner-two@example.test');

insert into public.challenges (id, title, description, duration_days, xp_reward, active) values
  ('sql-ch-a', 'Rule test A', 'First', 7, 50, true),
  ('sql-ch-b', 'Rule test B', 'Second', 14, 100, true),
  ('sql-ch-c', 'Rule test C', 'Third', 21, 150, true),
  ('sql-ch-d', 'Rule test D', 'Fourth', 7, 50, true),
  ('sql-ch-old', 'Rule test retired', 'Retired', 7, 50, false);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f51","role":"authenticated"}', true);
set local role authenticated;

-- 1. The terms come from the challenge at the moment of joining, whatever the client sends.
do $$
begin
  insert into public.challenge_enrollments (user_id, challenge_id, start_day, duration_days, xp_reward)
  values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-a', current_date, 1, 0);
  if (select duration_days from public.challenge_enrollments where challenge_id = 'sql-ch-a') <> 7
     or (select xp_reward from public.challenge_enrollments where challenge_id = 'sql-ch-a') <> 50 then
    raise exception 'FAIL the client chose the length or XP of its own run';
  end if;

  -- Leaving the terms out works too: the database fills them in.
  insert into public.challenge_enrollments (user_id, challenge_id, start_day)
  values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-b', current_date);
  if (select duration_days from public.challenge_enrollments where challenge_id = 'sql-ch-b') <> 14
     or (select xp_reward from public.challenge_enrollments where challenge_id = 'sql-ch-b') <> 100 then
    raise exception 'FAIL the database did not fill in the length and XP';
  end if;
end $$;

-- 2. Editing a challenge later never changes a run already under way.
reset role;
update public.challenges set duration_days = 30, xp_reward = 999 where id in ('sql-ch-a', 'sql-ch-b');
set local role authenticated;
do $$
begin
  if (select duration_days from public.challenge_enrollments where challenge_id = 'sql-ch-a') <> 7
     or (select xp_reward from public.challenge_enrollments where challenge_id = 'sql-ch-a') <> 50 then
    raise exception 'FAIL editing a challenge changed a run that had already begun';
  end if;
end $$;

-- 3. A retired challenge, or one that does not exist, cannot be started.
do $$
begin
  begin
    insert into public.challenge_enrollments (user_id, challenge_id, start_day)
    values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-old', current_date);
    raise exception 'FAIL a retired challenge was started';
  exception when sqlstate 'P0002' then
    null;
  end;
  begin
    insert into public.challenge_enrollments (user_id, challenge_id, start_day)
    values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-missing', current_date);
    raise exception 'FAIL a challenge that does not exist was started';
  exception when sqlstate 'P0002' then
    null;
  end;
end $$;

-- 4. One active run per challenge.
do $$
begin
  begin
    insert into public.challenge_enrollments (user_id, challenge_id, start_day)
    values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-a', current_date);
    raise exception 'FAIL the same challenge was started twice at once';
  exception when unique_violation then
    null;
  end;
end $$;

-- 5. At most three active runs. The refusal has a message written for the person.
do $$
begin
  insert into public.challenge_enrollments (user_id, challenge_id, start_day)
  values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-c', current_date);
  begin
    insert into public.challenge_enrollments (user_id, challenge_id, start_day)
    values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-d', current_date);
    raise exception 'FAIL a fourth active challenge was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm not like 'You can be in 3 challenges%' then raise; end if;
  end;
end $$;

-- 6. Ending or finishing a run frees a place. Starting an ended run again counts as joining.
do $$
begin
  update public.challenge_enrollments set status = 'ended' where challenge_id = 'sql-ch-a';
  insert into public.challenge_enrollments (user_id, challenge_id, start_day)
  values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-d', current_date);

  -- Three are active again (b, c, d). Re-activating the ended run is a fourth.
  begin
    update public.challenge_enrollments set status = 'active' where challenge_id = 'sql-ch-a';
    raise exception 'FAIL an ended run was reactivated past the limit';
  exception when sqlstate 'P0001' then
    null;
  end;

  -- Finishing a run frees a place too, and a finished run does not count.
  update public.challenge_enrollments set status = 'completed' where challenge_id = 'sql-ch-b';
  update public.challenge_enrollments set status = 'active' where challenge_id = 'sql-ch-a';
  if (select count(*) from public.challenge_enrollments where status = 'active') <> 3 then
    raise exception 'FAIL expected exactly 3 active runs';
  end if;

  -- Changing a run that is already active does not trip the limit.
  update public.challenge_enrollments set start_day = current_date - 1 where challenge_id = 'sql-ch-c';
end $$;

-- 7. Someone else's runs do not count against me, and I cannot see them.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f52","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  insert into public.challenge_enrollments (user_id, challenge_id, start_day)
  values ('00000000-0000-0000-0000-000000000f52', 'sql-ch-a', current_date);
  if (select count(*) from public.challenge_enrollments) <> 1 then
    raise exception 'FAIL a person can see someone else''s runs';
  end if;
  begin
    insert into public.challenge_enrollments (user_id, challenge_id, start_day)
    values ('00000000-0000-0000-0000-000000000f51', 'sql-ch-b', current_date);
    raise exception 'FAIL a person joined a challenge on someone else''s behalf';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- 8. Check-ins: one per day number, a positive day, and a short optional note.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f51","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_run uuid;
begin
  select id into v_run from public.challenge_enrollments where challenge_id = 'sql-ch-a';

  insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key)
  values ('00000000-0000-0000-0000-000000000f51', v_run, 1, current_date);
  insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key, note)
  values ('00000000-0000-0000-0000-000000000f51', v_run, 2, current_date, repeat('n', 200));

  begin
    insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key)
    values ('00000000-0000-0000-0000-000000000f51', v_run, 1, current_date);
    raise exception 'FAIL day 1 was checked in twice';
  exception when unique_violation then null; end;
  begin
    insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key)
    values ('00000000-0000-0000-0000-000000000f51', v_run, 0, current_date);
    raise exception 'FAIL day 0 was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key, note)
    values ('00000000-0000-0000-0000-000000000f51', v_run, 3, current_date, '');
    raise exception 'FAIL an empty note was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.challenge_checkins (user_id, enrollment_id, day_number, day_key, note)
    values ('00000000-0000-0000-0000-000000000f51', v_run, 3, current_date, repeat('n', 201));
    raise exception 'FAIL a 201 character note was accepted';
  exception when check_violation then null; end;
end $$;
reset role;

-- Check-ins are private to the person who made them.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f52","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.challenge_checkins) <> 0 then
    raise exception 'FAIL a person can read someone else''s check-ins';
  end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: terms are copied when a run starts and survive edits, retired and missing challenges refused, one active run per challenge, a limit of three with a clear message, ended or finished runs free a place, check-ins are one per day with a note of 200 or fewer characters';
end $$;

rollback;
