-- Owner gating. Every function that only the app owner may run must refuse anyone else:
-- a signed-in person who is not the owner, a signed-in token with no identity, and a
-- signed-out visitor. Run after migrations, against a disposable database or production
-- inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/owner_gating.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f01', 'gating-owner@example.test'),
  ('00000000-0000-0000-0000-000000000f02', 'gating-person@example.test');
insert into public.app_owners (user_id) values ('00000000-0000-0000-0000-000000000f01');

-- One line per owner function. Each line is run as the role under test.
select set_config('gating.owner_calls', $calls$select public.owner_feedback()
select public.friends_activity()
select public.owner_set_setting('wall_enabled', 'false'::jsonb)
select public.owner_log_action('probe', 'target', '{}'::jsonb)
select public.owner_recent_actions()
select public.owner_reported_notes()
select public.owner_set_note_status('00000000-0000-0000-0000-000000000f99'::uuid, 'hidden')
select public.owner_delete_note('00000000-0000-0000-0000-000000000f99'::uuid)
select public.owner_accounts()
select public.owner_rename_account('00000000-0000-0000-0000-000000000f02'::uuid, 'Renamed')
select public.owner_hide_account_notes('00000000-0000-0000-0000-000000000f02'::uuid)
select public.owner_restore_account_notes('00000000-0000-0000-0000-000000000f02'::uuid)
select public.owner_ai_usage()
select public.owner_insights()
select public.owner_save_boost('gating-boost', 'Text', 'Author', array['a']::text[], true)
select public.owner_save_challenge('gating-challenge', 'Title', 'Description', 7, 50, true)
select public.owner_set_boost_active('b001', false)
select public.owner_set_challenge_active('gating-challenge', false)
select public.owner_create_announcement('Hello', null)
select public.owner_end_announcement(1)
select public.owner_announcements()
select public.owner_set_feedback_status(1, 'done')
select public.assert_owner()
select public.log_admin_action('probe', 'target', '{}'::jsonb)$calls$, true);

-- Functions a signed-out visitor must not run either, beyond the owner list above.
select set_config('gating.anon_extra', $calls$select public.is_owner()
select public.add_xp(10)
select public.report_cheer_note('00000000-0000-0000-0000-000000000f99'::uuid)
select public.toggle_note_reaction('00000000-0000-0000-0000-000000000f99'::uuid, 'heart')
select public.delete_my_account()$calls$, true);

-- Remember what the audit log and settings look like before anyone tries anything.
create temp table before_state as
  select (select count(*) from public.admin_actions) as actions,
         (select count(*) from public.announcements) as announcements,
         (select string_agg(key || '=' || value::text, ',' order by key) from public.app_settings) as settings,
         (select count(*) from public.boosts) as boosts,
         (select count(*) from public.challenges) as challenges,
         (select count(*) from public.boosts where not active) as retired_boosts;

-- 1. A signed-in person who is not the owner is refused by every owner function.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f02","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  stmt text;
begin
  foreach stmt in array string_to_array(current_setting('gating.owner_calls'), E'\n') loop
    begin
      execute stmt;
      raise exception 'FAIL a non-owner ran: %', stmt;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if public.is_owner() is not false then
    raise exception 'FAIL is_owner() was not false for a non-owner';
  end if;
end $$;
reset role;

-- 2. A signed-in token with no identity (no sub) is refused as well.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  stmt text;
begin
  foreach stmt in array string_to_array(current_setting('gating.owner_calls'), E'\n') loop
    begin
      execute stmt;
      raise exception 'FAIL a caller with no identity ran: %', stmt;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  if public.is_owner() is not false then
    raise exception 'FAIL is_owner() was not false with no identity';
  end if;
end $$;
reset role;

-- 3. A signed-out visitor cannot call any of them, or the signed-in-only functions.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
declare
  stmt text;
begin
  foreach stmt in array string_to_array(current_setting('gating.owner_calls'), E'\n')
                     || string_to_array(current_setting('gating.anon_extra'), E'\n') loop
    begin
      execute stmt;
      raise exception 'FAIL a signed-out visitor ran: %', stmt;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end $$;
reset role;

-- 3b. The grants say the same thing as the behaviour: no function in the public schema
-- (other than trigger functions, which cannot be called directly) is executable by anon.
-- The owner check inside each function would still refuse, but a stray grant is a mistake.
do $$
declare
  names text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into names
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prorettype <> 'pg_catalog.trigger'::regtype
     and has_function_privilege('anon', p.oid, 'execute');
  if names is not null then
    raise exception 'FAIL signed-out visitors can execute: %', names;
  end if;
end $$;

-- 4. Nothing was changed by all of those attempts.
do $$
declare
  b record;
begin
  select * into b from before_state;
  if (select count(*) from public.admin_actions) <> b.actions then
    raise exception 'FAIL a refused call still wrote to the audit log';
  end if;
  if (select count(*) from public.announcements) <> b.announcements then
    raise exception 'FAIL a refused call still created an announcement';
  end if;
  if (select string_agg(key || '=' || value::text, ',' order by key) from public.app_settings) is distinct from b.settings then
    raise exception 'FAIL a refused call still changed a setting';
  end if;
  if (select count(*) from public.boosts) <> b.boosts or (select count(*) from public.challenges) <> b.challenges then
    raise exception 'FAIL a refused call still changed boosts or challenges';
  end if;
  if (select count(*) from public.boosts where not active) <> b.retired_boosts then
    raise exception 'FAIL a refused call retired a boost';
  end if;
end $$;

-- 5. The owner is recognised, and is not refused.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f01","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.is_owner() is not true then
    raise exception 'FAIL is_owner() was not true for the owner';
  end if;
  perform public.owner_recent_actions();
  perform public.owner_accounts();
end $$;
-- The internal helpers stay closed even to the owner. Only the owner functions use them.
do $$
begin
  begin
    perform public.assert_owner();
    raise exception 'FAIL the owner could call assert_owner directly';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.log_admin_action('probe', 'target', '{}'::jsonb);
    raise exception 'FAIL the owner could call log_admin_action directly';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: 23 owner and internal functions refuse non-owners, no-identity tokens and signed-out visitors, change nothing when refused, and is_owner is true only for the owner';
end $$;

rollback;
