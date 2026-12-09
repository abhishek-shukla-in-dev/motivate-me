-- Tests the 1:1 accountability buddy lifecycle, strict 1:1 enforcement, daily cheers,
-- unpairing cascade, and privacy boundaries. Runs in a rolled-back transaction.

begin;

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000b001';
  b uuid := '00000000-0000-0000-0000-00000000b002';
  c uuid := '00000000-0000-0000-0000-00000000b003';
  v_code text;
  v_exp timestamptz;
  v_status record;
  g uuid;
  cnt int;
  passed int := 0;
  failed int := 0;
begin
  insert into auth.users (id, email) values
    (a, 'buddy-a@test.local'),
    (b, 'buddy-b@test.local'),
    (c, 'buddy-c@test.local');
  update public.profiles set display_name = 'Alice' where id = a;
  update public.profiles set display_name = 'Bob' where id = b;
  update public.profiles set display_name = 'Carol' where id = c;

  insert into public.goals (user_id, title) values (a, 'Secret Alice Goal') returning id into g;
  insert into public.tiny_steps (user_id, goal_id, text, scheduled_for, completed_at)
    values (a, g, 'Secret Alice Step', '2026-12-09', now());

  -- Switch to Alice.
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  -- 1. Alice creates an invite code.
  select i.code, i.expires_at into v_code, v_exp from public.create_buddy_invite() i;
  if v_code ~ '^[A-Z0-9]{8}$' and v_exp > now() then passed := passed + 1;
  else failed := failed + 1; raise notice 'FAIL: invalid invite %', v_code; end if;

  -- 2. Alice cannot accept her own invite.
  begin
    perform public.accept_buddy_invite(v_code);
    failed := failed + 1; raise notice 'FAIL: self-invite allowed';
  exception when raise_exception then passed := passed + 1; end;

  -- 3. Bob accepts Alice's invite (lowercase/padded works).
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform public.accept_buddy_invite(' ' || lower(v_code) || ' ');
  select * into v_status from public.get_my_buddy('2026-12-09');
  if v_status.buddy_name = 'Alice' and v_status.done_today = true and v_status.active_days_last_7 = 1
     and v_status.cheered_by_me_today = false and v_status.cheered_me_today = false then
    passed := passed + 1;
  else
    failed := failed + 1; raise notice 'FAIL: unexpected buddy status %', v_status;
  end if;

  -- 4. Reuse of accepted invite fails.
  perform set_config('request.jwt.claim.sub', c::text, true);
  begin
    perform public.accept_buddy_invite(v_code);
    failed := failed + 1; raise notice 'FAIL: reused code allowed';
  exception when raise_exception then passed := passed + 1; end;

  -- 5. Carol creates an invite; Bob (already paired) cannot accept it (strict 1:1).
  select i.code into v_code from public.create_buddy_invite() i;
  perform set_config('request.jwt.claim.sub', b::text, true);
  begin
    perform public.accept_buddy_invite(v_code);
    failed := failed + 1; raise notice 'FAIL: second buddy allowed';
  exception when raise_exception then passed := passed + 1; end;

  -- 6. Bob sends a cheer (idempotent on same day), Alice sees cheered_me_today = true.
  perform public.send_buddy_cheer('2026-12-09');
  perform public.send_buddy_cheer('2026-12-09');
  perform set_config('request.jwt.claim.sub', a::text, true);
  select * into v_status from public.get_my_buddy('2026-12-09');
  if v_status.buddy_name = 'Bob' and v_status.done_today = false and v_status.cheered_me_today = true then
    passed := passed + 1;
  else
    failed := failed + 1; raise notice 'FAIL: Alice buddy status %', v_status;
  end if;

  -- 7. Carol cannot see Alice & Bob's pair or cheers via RLS.
  perform set_config('request.jwt.claim.sub', c::text, true);
  select count(*) into cnt from public.buddy_pairs;
  if cnt = 0 then passed := passed + 1;
  else failed := failed + 1; raise notice 'FAIL: Carol saw % pairs', cnt; end if;

  -- 8. Alice unpairs; pair and cheers are gone.
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform public.unpair_buddy();
  select count(*) into cnt from public.get_my_buddy('2026-12-09');
  if cnt = 0 then passed := passed + 1;
  else failed := failed + 1; raise notice 'FAIL: still paired after unpair'; end if;

  -- 9. Unpaired user cannot send a cheer.
  begin
    perform public.send_buddy_cheer('2026-12-09');
    failed := failed + 1; raise notice 'FAIL: unpaired cheer allowed';
  exception when raise_exception then passed := passed + 1; end;

  raise notice 'RESULTS: % passed, % failed', passed, failed;
  if failed > 0 then raise exception 'accountability_buddy failed'; end if;
end $$;

rollback;
