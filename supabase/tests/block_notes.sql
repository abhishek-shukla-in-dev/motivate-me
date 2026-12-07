-- Block and unblock rules for wall notes. Run after migrations, against a disposable
-- database or production inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/block_notes.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner-notes-test@example.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'victim-notes-test@example.test');
insert into public.app_owners (user_id) values ('00000000-0000-0000-0000-0000000000d1');

insert into public.cheer_notes (id, user_id, body, day_key, status) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d2', 'Note one', '2026-12-07', 'visible'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d2', 'Note two', '2026-12-07', 'visible'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d2', 'Note three', '2026-12-07', 'hidden');

-- 1. Block hides the two visible notes and flags them. The moderator-hidden note is not flagged.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  n := public.owner_hide_account_notes('00000000-0000-0000-0000-0000000000d2');
  if n <> 2 then raise exception 'FAIL block hid %, expected 2', n; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.cheer_notes where hidden_by_block) <> 2 then
    raise exception 'FAIL block did not flag its two notes';
  end if;
  if (select hidden_by_block from public.cheer_notes where id = '00000000-0000-0000-0000-0000000000e3') then
    raise exception 'FAIL a moderator-hidden note was flagged by the block';
  end if;
end $$;

-- 2. Unblock shows the flagged notes again and leaves the moderator-hidden one hidden.
set local role authenticated;
do $$
declare
  n integer;
begin
  n := public.owner_restore_account_notes('00000000-0000-0000-0000-0000000000d2');
  if n <> 2 then raise exception 'FAIL unblock showed %, expected 2', n; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.cheer_notes
       where user_id = '00000000-0000-0000-0000-0000000000d2' and status = 'visible') <> 2 then
    raise exception 'FAIL unblock did not show the two notes';
  end if;
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-0000000000e3') <> 'hidden' then
    raise exception 'FAIL unblock showed a note a moderator hid';
  end if;
end $$;

-- 3. A moderator's decision made after a block is not undone by unblock.
set local role authenticated;
do $$
begin
  if public.owner_hide_account_notes('00000000-0000-0000-0000-0000000000d2') <> 2 then
    raise exception 'FAIL second block did not hide two notes';
  end if;
  perform public.owner_set_note_status('00000000-0000-0000-0000-0000000000e1', 'hidden');
end $$;
reset role;
do $$
begin
  if (select hidden_by_block from public.cheer_notes where id = '00000000-0000-0000-0000-0000000000e1') then
    raise exception 'FAIL a moderator decision left the block flag set';
  end if;
end $$;
set local role authenticated;
do $$
declare
  n integer;
begin
  n := public.owner_restore_account_notes('00000000-0000-0000-0000-0000000000d2');
  if n <> 1 then raise exception 'FAIL unblock after override showed %, expected 1', n; end if;
end $$;
reset role;
do $$
begin
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-0000000000e1') <> 'hidden' then
    raise exception 'FAIL unblock undid a moderator hide';
  end if;
end $$;

-- 4. Someone who is not the owner cannot unblock.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.owner_restore_account_notes('00000000-0000-0000-0000-0000000000d2');
    raise exception 'FAIL a non-owner could unblock';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: block flags its notes, unblock restores only those, moderator decisions stick, non-owners refused';
end $$;

rollback;
