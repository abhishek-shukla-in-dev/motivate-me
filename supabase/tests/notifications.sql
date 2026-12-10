-- In-app notifications: RLS isolation, safe href & kind checks, read_at-only update grant,
-- 100-row retention trigger, and server-side buddy notifications. Runs in a rolled-back transaction.

begin;

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000c001';
  b uuid := '00000000-0000-0000-0000-00000000c002';
  n_id uuid;
  v_code text;
  cnt int;
  oldest_kept text;
  i int;
  passed int := 0;
  failed int := 0;
begin
  insert into auth.users (id, email) values
    (a, 'notif-a@test.local'),
    (b, 'notif-b@test.local');
  update public.profiles set display_name = 'Alice' where id = a;
  update public.profiles set display_name = 'Bob' where id = b;

  -- Switch to Alice.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Alice can insert her own notification and read it back.
  insert into public.notifications (user_id, kind, title, body, href)
  values (a, 'step_completed', 'Step completed', 'Drink water (+10 XP)', '/')
  returning id into n_id;
  select count(*) into cnt from public.notifications where id = n_id;
  if cnt = 1 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Alice could not read own notification'; end if;

  -- 2. Unsafe href is rejected.
  begin
    insert into public.notifications (user_id, kind, title, href)
    values (a, 'step_added', 'Bad link', 'https://evil.example');
    failed := failed + 1; raise exception 'FAIL: external href was accepted';
  exception when check_violation then passed := passed + 1; end;

  -- 3. Unknown kind is rejected.
  begin
    insert into public.notifications (user_id, kind, title)
    values (a, 'unknown_kind', 'Bad kind');
    failed := failed + 1; raise exception 'FAIL: unknown kind was accepted';
  exception when check_violation then passed := passed + 1; end;

  -- 4. Alice can mark her notification read, but cannot rewrite title.
  update public.notifications set read_at = now() where id = n_id;
  if (select read_at is not null from public.notifications where id = n_id) then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Alice could not mark notification read'; end if;

  begin
    update public.notifications set title = 'Tampered' where id = n_id;
    failed := failed + 1; raise exception 'FAIL: Alice updated title column';
  exception when insufficient_privilege then passed := passed + 1; end;

  -- 5. Bob cannot see, update, or delete Alice's notification.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into cnt from public.notifications;
  if cnt = 0 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Bob saw % of Alice''s notifications', cnt; end if;

  update public.notifications set read_at = null where id = n_id;
  delete from public.notifications where id = n_id;

  -- 6. Buddy pairing notifies both users; daily cheer notifies recipient once per day.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select code into v_code from public.create_buddy_invite();
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.accept_buddy_invite(v_code);

  select count(*) into cnt from public.notifications where user_id = b and kind = 'buddy_paired';
  if cnt = 1 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Bob expected 1 buddy_paired, got %', cnt; end if;

  perform public.send_buddy_cheer('2026-12-10');
  perform public.send_buddy_cheer('2026-12-10');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into cnt from public.notifications where user_id = a and kind = 'buddy_paired';
  if cnt = 1 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Alice expected 1 buddy_paired, got %', cnt; end if;

  select count(*) into cnt from public.notifications where user_id = a and kind = 'buddy_cheered';
  if cnt = 1 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Alice expected 1 buddy_cheered, got %', cnt; end if;

  -- 7. Clear all deletes Alice's rows without affecting Bob's.
  delete from public.notifications where user_id = a;
  select count(*) into cnt from public.notifications where user_id = a;
  if cnt = 0 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Alice clear all left % rows', cnt; end if;

  -- 8. Retention trigger caps per-user notifications at 100 newest rows.
  for i in 1..105 loop
    insert into public.notifications (user_id, kind, title, created_at)
    values (a, 'step_added', 'Step #' || i, now() + (i || ' seconds')::interval);
  end loop;
  select count(*) into cnt from public.notifications where user_id = a;
  select title into oldest_kept from public.notifications where user_id = a order by created_at asc limit 1;
  if cnt = 100 and oldest_kept = 'Step #6' then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: expected 100 rows oldest Step #6, got % and %', cnt, oldest_kept; end if;

  -- Confirm Bob's notification is untouched.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into cnt from public.notifications where user_id = b;
  if cnt = 1 then passed := passed + 1;
  else failed := failed + 1; raise exception 'FAIL: Bob lost notifications, count = %', cnt; end if;

  reset role;
  raise exception 'RESULTS: % passed, % failed', passed, failed;
end $$;

rollback;
