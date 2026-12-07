-- Owner actions. What each owner function does when the owner runs it: the change it makes,
-- the input it refuses, and the audit row it leaves. Who may call them is in owner_gating.sql,
-- and block and unblock are in block_notes.sql. Run after migrations, against a disposable
-- database or production inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/owner_actions.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f11', 'actions-owner@example.test'),
  ('00000000-0000-0000-0000-000000000f12', 'actions-person@example.test'),
  ('00000000-0000-0000-0000-000000000f13', 'actions-other@example.test');
insert into public.app_owners (user_id) values ('00000000-0000-0000-0000-000000000f11');

update public.profiles set display_name = 'Actions Owner' where id = '00000000-0000-0000-0000-000000000f11';
update public.profiles set display_name = 'Actions Person', xp = 40 where id = '00000000-0000-0000-0000-000000000f12';
update public.profiles set display_name = 'Actions Other' where id = '00000000-0000-0000-0000-000000000f13';

-- The person finished two steps today and has one open.
insert into public.goals (id, user_id, title) values
  ('00000000-0000-0000-0000-000000000f21', '00000000-0000-0000-0000-000000000f12', 'Secret goal text');
insert into public.tiny_steps (user_id, goal_id, text, scheduled_for, completed_at) values
  ('00000000-0000-0000-0000-000000000f12', '00000000-0000-0000-0000-000000000f21', 'Secret step one', current_date, now()),
  ('00000000-0000-0000-0000-000000000f12', '00000000-0000-0000-0000-000000000f21', 'Secret step two', current_date, now()),
  ('00000000-0000-0000-0000-000000000f12', '00000000-0000-0000-0000-000000000f21', 'Secret step three', current_date, null);

-- Three wall notes: one reported twice, one hidden by a moderator, one clean.
insert into public.cheer_notes (id, user_id, body, day_key, status, report_count) values
  ('00000000-0000-0000-0000-000000000f31', '00000000-0000-0000-0000-000000000f12', 'Reported note', current_date, 'visible', 2),
  ('00000000-0000-0000-0000-000000000f32', '00000000-0000-0000-0000-000000000f12', 'Hidden note', current_date, 'hidden', 0),
  ('00000000-0000-0000-0000-000000000f33', '00000000-0000-0000-0000-000000000f12', 'Clean note', current_date, 'visible', 0);
insert into public.cheer_note_reports (note_id, user_id) values
  ('00000000-0000-0000-0000-000000000f31', '00000000-0000-0000-0000-000000000f13'),
  ('00000000-0000-0000-0000-000000000f31', '00000000-0000-0000-0000-000000000f11');

insert into public.feedback (user_id, body, page) values
  ('00000000-0000-0000-0000-000000000f12', 'Please add dark mode', 'today');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f11","role":"authenticated"}', true);

-- 1. Settings: only valid values are accepted, every change is audited.
set local role authenticated;
do $$
declare
  bad text[][] := array[
    array['wall_enabled', '"yes"'],
    array['step_ideas_enabled', '1'],
    array['ai_daily_global_limit', '-1'],
    array['ai_daily_global_limit', '10001'],
    array['ai_daily_global_limit', '"many"'],
    array['ai_daily_global_limit', 'true'],
    array['not_a_setting', 'true']
  ];
  i integer;
begin
  for i in 1..array_length(bad, 1) loop
    begin
      perform public.owner_set_setting(bad[i][1], bad[i][2]::jsonb);
      raise exception 'FAIL setting % accepted %', bad[i][1], bad[i][2];
    exception when sqlstate '22023' then
      null;
    end;
  end loop;

  perform public.owner_set_setting('wall_enabled', 'false'::jsonb);
  perform public.owner_set_setting('step_ideas_enabled', 'false'::jsonb);
  perform public.owner_set_setting('ai_daily_global_limit', '0'::jsonb);
  perform public.owner_set_setting('ai_daily_global_limit', '10000'::jsonb);
  perform public.owner_set_setting('ai_daily_global_limit', '500'::jsonb);
end $$;
reset role;
do $$
begin
  if (select value from public.app_settings where key = 'wall_enabled') <> 'false'::jsonb then
    raise exception 'FAIL wall_enabled did not change';
  end if;
  if (select value from public.app_settings where key = 'step_ideas_enabled') <> 'false'::jsonb then
    raise exception 'FAIL step_ideas_enabled did not change';
  end if;
  if (select value from public.app_settings where key = 'ai_daily_global_limit') <> '500'::jsonb then
    raise exception 'FAIL ai_daily_global_limit did not change';
  end if;
  if (select count(*) from public.admin_actions
       where owner_id = '00000000-0000-0000-0000-000000000f11' and action = 'setting') <> 5 then
    raise exception 'FAIL expected 5 audited setting changes, and none for the refused ones';
  end if;
  if not exists (
    select 1 from public.admin_actions
     where owner_id = '00000000-0000-0000-0000-000000000f11' and action = 'setting'
       and target = 'wall_enabled' and detail = '{"value": false}'::jsonb
  ) then
    raise exception 'FAIL the audit row does not name the setting and its value';
  end if;
end $$;
-- Put the wall back on so the note checks below can post.
update public.app_settings set value = 'true'::jsonb where key = 'wall_enabled';

-- 2. The audit log: the owner can add a row and read the recent list. Nobody else has the table.
set local role authenticated;
do $$
begin
  perform public.owner_log_action('custom_probe', 'target-1', '{"k": 1}'::jsonb);
  perform public.owner_log_action('custom_null', 'target-2', null);
  if not exists (select 1 from public.owner_recent_actions() r where r.action = 'custom_probe' and r.detail = '{"k": 1}'::jsonb) then
    raise exception 'FAIL owner_recent_actions did not list the new row';
  end if;
  if (select count(*) from public.owner_recent_actions()) > 50 then
    raise exception 'FAIL owner_recent_actions returned more than 50 rows';
  end if;
end $$;
reset role;
do $$
begin
  if (select detail from public.admin_actions where action = 'custom_null') <> '{}'::jsonb then
    raise exception 'FAIL a null detail was not stored as an empty object';
  end if;
  if (select owner_id from public.admin_actions where action = 'custom_probe') <> '00000000-0000-0000-0000-000000000f11' then
    raise exception 'FAIL the audit row does not name the owner';
  end if;
end $$;

-- 3. Wall moderation.
set local role authenticated;
do $$
begin
  if not exists (select 1 from public.owner_reported_notes() r
                  where r.note_id = '00000000-0000-0000-0000-000000000f31'
                    and r.report_count = 2 and r.author_name = 'Actions Person' and r.note_status = 'visible') then
    raise exception 'FAIL the reported note is missing from the moderation list';
  end if;
  if not exists (select 1 from public.owner_reported_notes() r where r.note_id = '00000000-0000-0000-0000-000000000f32') then
    raise exception 'FAIL the hidden note is missing from the moderation list';
  end if;
  if exists (select 1 from public.owner_reported_notes() r where r.note_id = '00000000-0000-0000-0000-000000000f33') then
    raise exception 'FAIL a clean visible note is in the moderation list';
  end if;

  perform public.owner_set_note_status('00000000-0000-0000-0000-000000000f31', 'hidden');
end $$;
reset role;
do $$
begin
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f31') <> 'hidden' then
    raise exception 'FAIL hide did not hide the note';
  end if;
  if (select count(*) from public.cheer_note_reports where note_id = '00000000-0000-0000-0000-000000000f31') <> 2 then
    raise exception 'FAIL hiding a note changed its reports';
  end if;
end $$;
set local role authenticated;
do $$
begin
  perform public.owner_set_note_status('00000000-0000-0000-0000-000000000f31', 'visible');
  begin
    perform public.owner_set_note_status('00000000-0000-0000-0000-000000000f31', 'deleted');
    raise exception 'FAIL an unknown note status was accepted';
  exception when sqlstate '22023' then
    null;
  end;
  begin
    perform public.owner_set_note_status('00000000-0000-0000-0000-000000000f99', 'hidden');
    raise exception 'FAIL set status on a note that does not exist';
  exception when sqlstate 'P0002' then
    null;
  end;
  perform public.owner_delete_note('00000000-0000-0000-0000-000000000f33');
  begin
    perform public.owner_delete_note('00000000-0000-0000-0000-000000000f33');
    raise exception 'FAIL deleted a note twice';
  exception when sqlstate 'P0002' then
    null;
  end;
end $$;
reset role;
do $$
begin
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f31') <> 'visible' then
    raise exception 'FAIL show did not show the note';
  end if;
  if (select report_count from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f31') <> 0
     or exists (select 1 from public.cheer_note_reports where note_id = '00000000-0000-0000-0000-000000000f31') then
    raise exception 'FAIL showing a note again did not clear its reports';
  end if;
  if exists (select 1 from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f33') then
    raise exception 'FAIL the deleted note is still there';
  end if;
  if (select count(*) from public.admin_actions
       where owner_id = '00000000-0000-0000-0000-000000000f11'
         and action in ('note_hide', 'note_show', 'note_delete')) <> 3 then
    raise exception 'FAIL expected one audit row each for hide, show and delete';
  end if;
  if exists (select 1 from public.admin_actions where action like 'note\_%' and detail <> '{}'::jsonb) then
    raise exception 'FAIL a moderation audit row carries note text';
  end if;
end $$;

-- 4. Accounts: names, dates and counts only. Never an email address or any text people wrote.
update auth.users set banned_until = now() + interval '1 day' where id = '00000000-0000-0000-0000-000000000f13';
set local role authenticated;
do $$
declare
  r record;
  n integer;
  nm text;
begin
  select * into r from public.owner_accounts() a where a.account_id = '00000000-0000-0000-0000-000000000f12';
  if not found then raise exception 'FAIL the person is missing from owner_accounts'; end if;
  if r.account_name <> 'Actions Person' or r.steps_last_7 <> 2 or r.account_xp <> 40
     or r.is_blocked or r.is_owner_account then
    raise exception 'FAIL owner_accounts row is wrong: %', r;
  end if;
  if not (select a.is_blocked from public.owner_accounts() a where a.account_id = '00000000-0000-0000-0000-000000000f13') then
    raise exception 'FAIL a banned account is not shown as blocked';
  end if;
  if not (select a.is_owner_account from public.owner_accounts() a where a.account_id = '00000000-0000-0000-0000-000000000f11') then
    raise exception 'FAIL the owner account is not marked as the owner';
  end if;

  perform public.owner_rename_account('00000000-0000-0000-0000-000000000f12', '   Renamed Person   ');
  foreach nm in array array['', '   ', repeat('x', 41)] loop
    begin
      perform public.owner_rename_account('00000000-0000-0000-0000-000000000f12', nm);
      raise exception 'FAIL rename accepted a name of length %', char_length(nm);
    exception when sqlstate '22023' then
      null;
    end;
  end loop;
  begin
    perform public.owner_rename_account('00000000-0000-0000-0000-000000000f12', null);
    raise exception 'FAIL rename accepted a null name';
  exception when sqlstate '22023' then
    null;
  end;
  begin
    perform public.owner_rename_account('00000000-0000-0000-0000-000000000f98', 'Nobody');
    raise exception 'FAIL renamed an account that does not exist';
  exception when sqlstate 'P0002' then
    null;
  end;
  perform public.owner_rename_account('00000000-0000-0000-0000-000000000f12', repeat('y', 40));
  select count(*) into n from public.owner_accounts();
  if n < 3 then raise exception 'FAIL owner_accounts listed % accounts, expected at least 3', n; end if;
end $$;
reset role;
do $$
begin
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-000000000f12') <> repeat('y', 40) then
    raise exception 'FAIL rename did not save the 40 character name';
  end if;
  if (select count(*) from public.admin_actions where action = 'rename'
        and owner_id = '00000000-0000-0000-0000-000000000f11') <> 2 then
    raise exception 'FAIL expected two audited renames';
  end if;
  -- The column lists are part of the privacy promise: no email, no text people wrote.
  if (select proargnames from pg_proc where oid = 'public.owner_accounts()'::regprocedure)
     <> array['account_id', 'account_name', 'joined_at', 'last_sign_in_at', 'is_blocked',
              'is_owner_account', 'steps_last_7', 'account_xp'] then
    raise exception 'FAIL owner_accounts returns different columns than the privacy rule allows';
  end if;
  if (select proargnames from pg_proc where oid = 'public.friends_activity()'::regprocedure)
     <> array['display_name', 'last_active_day', 'steps_last_7', 'days_active_last_7', 'xp'] then
    raise exception 'FAIL friends_activity returns different columns than the privacy rule allows';
  end if;
end $$;
update public.profiles set display_name = 'Actions Person' where id = '00000000-0000-0000-0000-000000000f12';

-- 5. AI usage: totals the last day's requests, tokens and the current daily limit.
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.owner_ai_usage();
  perform set_config('actions.req_before', r.requests_last_day::text, true);
  perform set_config('actions.in_before', r.total_input_tokens::text, true);
  perform set_config('actions.out_before', r.total_output_tokens::text, true);
end $$;
reset role;
insert into public.ai_requests (user_id, model, input_tokens, output_tokens, succeeded) values
  ('00000000-0000-0000-0000-000000000f12', 'test-model', 1000, 500, true),
  ('00000000-0000-0000-0000-000000000f12', 'test-model', 2000, 1000, false);
insert into public.ai_requests (user_id, created_at, input_tokens, output_tokens) values
  ('00000000-0000-0000-0000-000000000f12', now() - interval '2 days', 90000, 90000);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.owner_ai_usage();
  if r.requests_last_day - current_setting('actions.req_before')::bigint <> 2 then
    raise exception 'FAIL usage counted % new requests, expected 2 (older ones excluded)',
      r.requests_last_day - current_setting('actions.req_before')::bigint;
  end if;
  if r.total_input_tokens - current_setting('actions.in_before')::bigint <> 3000 then
    raise exception 'FAIL usage input tokens are wrong';
  end if;
  if r.total_output_tokens - current_setting('actions.out_before')::bigint <> 1500 then
    raise exception 'FAIL usage output tokens are wrong';
  end if;
  if r.global_daily_limit <> 500 then
    raise exception 'FAIL usage reports limit %, expected 500', r.global_daily_limit;
  end if;
  if r.estimated_usd <> round((r.total_input_tokens * 0.10 + r.total_output_tokens * 0.50) / 1000000.0, 4) then
    raise exception 'FAIL the cost estimate does not match the token totals';
  end if;
end $$;
reset role;

-- 6. Boosts and challenges: validated, retired rather than deleted, audited.
set local role authenticated;
do $$
begin
  perform public.owner_save_boost('sql-test-boost', '  Be kind to yourself  ', '  Me  ', array['a', 'b']::text[], true);
  perform public.owner_save_boost('sql-test-boost', 'Be kind to yourself today', 'Me', array['a']::text[], false);
  perform public.owner_save_boost('sql-test-null-active', 'Defaults to live', 'Me', null, null);
  perform public.owner_set_boost_active('sql-test-boost', true);

  perform public.owner_save_challenge('sql-test-challenge', '  Seven days  ', '  Do one thing a day  ', 7, 50, true);
  perform public.owner_save_challenge('sql-test-challenge', 'Ten days', 'Do one thing a day', 10, 80, true);
  perform public.owner_set_challenge_active('sql-test-challenge', false);
end $$;
reset role;
do $$
begin
  if (select count(*) from public.boosts where id = 'sql-test-boost') <> 1 then
    raise exception 'FAIL saving the same boost twice made a duplicate';
  end if;
  if (select text from public.boosts where id = 'sql-test-boost') <> 'Be kind to yourself today' then
    raise exception 'FAIL the second save did not update the boost';
  end if;
  if not (select active from public.boosts where id = 'sql-test-boost') then
    raise exception 'FAIL owner_set_boost_active did not turn the boost on';
  end if;
  if (select array_length(tags, 1) from public.boosts where id = 'sql-test-boost') <> 1 then
    raise exception 'FAIL the second save did not replace the tags';
  end if;
  if (select author from public.boosts where id = 'sql-test-boost') <> 'Me' then
    raise exception 'FAIL the author was not trimmed or saved';
  end if;
  if not (select active from public.boosts where id = 'sql-test-null-active')
     or (select tags from public.boosts where id = 'sql-test-null-active') <> '{}'::text[] then
    raise exception 'FAIL a boost saved with no tags and no active flag did not default to live with no tags';
  end if;
  if (select duration_days from public.challenges where id = 'sql-test-challenge') <> 10
     or (select xp_reward from public.challenges where id = 'sql-test-challenge') <> 80 then
    raise exception 'FAIL the second save did not update the challenge';
  end if;
  if (select active from public.challenges where id = 'sql-test-challenge') then
    raise exception 'FAIL owner_set_challenge_active did not retire the challenge';
  end if;
  if (select count(*) from public.admin_actions
       where owner_id = '00000000-0000-0000-0000-000000000f11'
         and action in ('boost_save', 'boost_active', 'challenge_save', 'challenge_active')) <> 7 then
    raise exception 'FAIL expected seven audit rows for boost and challenge changes';
  end if;
end $$;
set local role authenticated;
do $$
declare
  bad_ids text[] := array['A', 'x', '-ab', 'ab cd', 'UPPER', repeat('a', 41), ''];
  one text;
begin
  foreach one in array bad_ids loop
    begin
      perform public.owner_save_boost(one, 'Text', 'Author', array[]::text[], true);
      raise exception 'FAIL boost saved with id "%"', one;
    exception when sqlstate '22023' then
      null;
    end;
    begin
      perform public.owner_save_challenge(one, 'Title', 'Description', 7, 50, true);
      raise exception 'FAIL challenge saved with id "%"', one;
    exception when sqlstate '22023' then
      null;
    end;
  end loop;
  begin
    perform public.owner_save_boost(null, 'Text', 'Author', array[]::text[], true);
    raise exception 'FAIL boost saved with a null id';
  exception when sqlstate '22023' then null; end;

  begin perform public.owner_save_boost('sql-bad', '', 'Author', array[]::text[], true);
    raise exception 'FAIL boost saved with no text';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_boost('sql-bad', repeat('t', 281), 'Author', array[]::text[], true);
    raise exception 'FAIL boost saved with 281 characters';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_boost('sql-bad', 'Text', '   ', array[]::text[], true);
    raise exception 'FAIL boost saved with a blank author';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_boost('sql-bad', 'Text', repeat('a', 41), array[]::text[], true);
    raise exception 'FAIL boost saved with a 41 character author';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_boost('sql-bad', 'Text', 'Author', array['1', '2', '3', '4', '5', '6']::text[], true);
    raise exception 'FAIL boost saved with six tags';
  exception when sqlstate '22023' then null; end;

  begin perform public.owner_save_challenge('sql-bad', '', 'Description', 7, 50, true);
    raise exception 'FAIL challenge saved with no title';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', repeat('t', 81), 'Description', 7, 50, true);
    raise exception 'FAIL challenge saved with an 81 character title';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', '', 7, 50, true);
    raise exception 'FAIL challenge saved with no description';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', repeat('d', 281), 7, 50, true);
    raise exception 'FAIL challenge saved with 281 characters of description';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', 0, 50, true);
    raise exception 'FAIL challenge saved with 0 days';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', 61, 50, true);
    raise exception 'FAIL challenge saved with 61 days';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', null, 50, true);
    raise exception 'FAIL challenge saved with no length';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', 7, -1, true);
    raise exception 'FAIL challenge saved with negative XP';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', 7, 1001, true);
    raise exception 'FAIL challenge saved with 1001 XP';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_save_challenge('sql-bad', 'Title', 'Description', 7, null, true);
    raise exception 'FAIL challenge saved with no XP';
  exception when sqlstate '22023' then null; end;

  -- Edge values that are allowed.
  perform public.owner_save_boost('sql-edge-boost', repeat('t', 280), repeat('a', 40), array['1', '2', '3', '4', '5']::text[], true);
  perform public.owner_save_challenge('sql-edge-challenge', repeat('t', 80), repeat('d', 280), 60, 1000, true);
  perform public.owner_save_challenge('sql-edge-zero', 'Zero XP', 'No reward', 1, 0, true);

  begin perform public.owner_set_boost_active('sql-missing-boost', true);
    raise exception 'FAIL toggled a boost that does not exist';
  exception when sqlstate 'P0002' then null; end;
  begin perform public.owner_set_challenge_active('sql-missing-challenge', true);
    raise exception 'FAIL toggled a challenge that does not exist';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;

-- 7. Announcements: live ones reach signed-in people, ended ones do not.
set local role authenticated;
do $$
declare
  v_live bigint;
  v_timed bigint;
begin
  v_live := public.owner_create_announcement('  New challenges are live  ', null);
  v_timed := public.owner_create_announcement('Short notice', now() + interval '1 day');
  perform set_config('actions.live_id', v_live::text, true);
  perform set_config('actions.timed_id', v_timed::text, true);

  begin perform public.owner_create_announcement('', null);
    raise exception 'FAIL created an empty announcement';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_create_announcement('   ', null);
    raise exception 'FAIL created a blank announcement';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_create_announcement(repeat('a', 281), null);
    raise exception 'FAIL created a 281 character announcement';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_create_announcement('Late', now() - interval '1 minute');
    raise exception 'FAIL created an announcement that had already ended';
  exception when sqlstate '22023' then null; end;

  if not exists (select 1 from public.owner_announcements() a where a.announcement_id = v_live and a.body = 'New challenges are live') then
    raise exception 'FAIL the owner list is missing the new announcement, or did not trim it';
  end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f13","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.announcements
       where id in (current_setting('actions.live_id')::bigint, current_setting('actions.timed_id')::bigint)) <> 2 then
    raise exception 'FAIL a signed-in person cannot see the live announcements';
  end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f11","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_live bigint := current_setting('actions.live_id')::bigint;
begin
  perform public.owner_end_announcement(v_live);
  begin perform public.owner_end_announcement(v_live);
    raise exception 'FAIL ended an announcement twice';
  exception when sqlstate 'P0002' then null; end;
  begin perform public.owner_end_announcement(-1);
    raise exception 'FAIL ended an announcement that does not exist';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f13","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.announcements where id = current_setting('actions.live_id')::bigint) then
    raise exception 'FAIL an ended announcement is still shown to people';
  end if;
  if not exists (select 1 from public.announcements where id = current_setting('actions.timed_id')::bigint) then
    raise exception 'FAIL ending one announcement hid another';
  end if;
end $$;
reset role;

-- 8. Feedback: the owner reads it and tracks it; the audit row carries the status only.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f11","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_id bigint;
begin
  select f.feedback_id into v_id from public.owner_feedback() f
   where f.display_name = 'Actions Person' and f.body = 'Please add dark mode' and f.page = 'today'
     and f.feedback_status = 'new';
  if v_id is null then raise exception 'FAIL the new feedback is missing from the owner list'; end if;
  perform set_config('actions.feedback_id', v_id::text, true);

  perform public.owner_set_feedback_status(v_id, 'reviewed');
  perform public.owner_set_feedback_status(v_id, 'done');
  begin perform public.owner_set_feedback_status(v_id, 'archived');
    raise exception 'FAIL an unknown feedback status was accepted';
  exception when sqlstate '22023' then null; end;
  begin perform public.owner_set_feedback_status(-1, 'done');
    raise exception 'FAIL set the status of feedback that does not exist';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;
do $$
begin
  if (select status from public.feedback where id = current_setting('actions.feedback_id')::bigint) <> 'done' then
    raise exception 'FAIL the feedback status did not change';
  end if;
  if (select count(*) from public.admin_actions where action = 'feedback_status'
        and owner_id = '00000000-0000-0000-0000-000000000f11') <> 2 then
    raise exception 'FAIL expected two audited feedback status changes';
  end if;
end $$;

-- 9. Friends' activity: a summary of numbers, never what people wrote.
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.friends_activity() f where f.display_name = 'Actions Person';
  if not found then raise exception 'FAIL friends_activity is missing the person'; end if;
  if r.steps_last_7 <> 2 or r.days_active_last_7 <> 1 or r.xp <> 40 or r.last_active_day <> current_date then
    raise exception 'FAIL friends_activity numbers are wrong: %', r;
  end if;
  if exists (select 1 from public.friends_activity() f where f.display_name = 'Actions Owner') then
    raise exception 'FAIL friends_activity lists the owner';
  end if;
  if (select f.last_active_day from public.friends_activity() f where f.display_name = 'Actions Other') is not null then
    raise exception 'FAIL a person with no finished steps has a last active day';
  end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: settings, audit log, wall moderation, accounts, AI usage, boosts and challenges, announcements, feedback and friends activity all behave and are audited, and every refused input leaves no change';
end $$;

rollback;
