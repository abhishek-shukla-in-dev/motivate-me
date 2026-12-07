-- Wall reactions. A person toggles a heart, "strong" or "thanks" on a visible note through
-- toggle_note_reaction; the wall view shows counts only; a person reads only their own
-- reactions; nobody writes the table directly; hidden and missing notes refuse; and a person
-- can add at most 60 a day. Run after migrations, against a disposable database or production
-- inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/note_reactions.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f91', 'react-author@example.test'),
  ('00000000-0000-0000-0000-000000000f92', 'react-reader-b@example.test'),
  ('00000000-0000-0000-0000-000000000f93', 'react-reader-c@example.test');

insert into public.cheer_notes (id, user_id, body, day_key, status) values
  ('00000000-0000-0000-0000-000000000fa1', '00000000-0000-0000-0000-000000000f91', 'A visible note', '2030-01-01', 'visible'),
  ('00000000-0000-0000-0000-000000000fa2', '00000000-0000-0000-0000-000000000f91', 'A hidden note', '2030-01-01', 'hidden');

-- 1. Toggling: on, off, on again; each kind is its own reaction.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f92","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart') is not true then
    raise exception 'FAIL the first heart did not turn on';
  end if;
  if public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart') is not false then
    raise exception 'FAIL the second heart did not turn it off';
  end if;
  if public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart') is not true then
    raise exception 'FAIL the third heart did not turn it on again';
  end if;
  if public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'strong') is not true then
    raise exception 'FAIL strong did not turn on beside heart';
  end if;
  if (select count(*) from public.note_reactions) <> 2 then
    raise exception 'FAIL the reader should hold exactly two reactions';
  end if;
end $$;

-- 2. The reader sees only their own reactions; other people see none of them.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f93","role":"authenticated"}', true);
do $$
begin
  if (select count(*) from public.note_reactions) <> 0 then
    raise exception 'FAIL a person could read someone else''s reactions';
  end if;
  -- The wall shows counts, one per kind, and no one's name.
  if not exists (
    select 1 from public.public_cheer_notes
     where id = '00000000-0000-0000-0000-000000000fa1'
       and heart_count = 1 and strong_count = 1 and thanks_count = 0
  ) then
    raise exception 'FAIL the wall view does not show the counts';
  end if;
  if exists (select 1 from public.public_cheer_notes where id = '00000000-0000-0000-0000-000000000fa2') then
    raise exception 'FAIL a hidden note is on the wall';
  end if;
end $$;

-- 3. Two people add up; one person never counts twice.
do $$
begin
  perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart');
  perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'thanks');
  if not exists (
    select 1 from public.public_cheer_notes
     where id = '00000000-0000-0000-0000-000000000fa1'
       and heart_count = 2 and strong_count = 1 and thanks_count = 1
  ) then
    raise exception 'FAIL counts do not add up across people';
  end if;
end $$;

-- 4. Nobody writes the table directly.
do $$
begin
  begin
    insert into public.note_reactions (note_id, user_id, kind)
    values ('00000000-0000-0000-0000-000000000fa1', '00000000-0000-0000-0000-000000000f93', 'strong');
    raise exception 'FAIL a person inserted a reaction directly';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.note_reactions;
    raise exception 'FAIL a person deleted reactions directly';
  exception when insufficient_privilege then null; end;
  begin
    update public.note_reactions set kind = 'thanks';
    raise exception 'FAIL a person updated reactions directly';
  exception when insufficient_privilege then null; end;
end $$;

-- 5. Hidden notes, missing notes and made-up kinds are refused, and nothing is recorded.
do $$
begin
  begin
    perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa2', 'heart');
    raise exception 'FAIL a reaction on a hidden note was accepted';
  exception when sqlstate 'P0002' then
    if sqlerrm <> 'That note is not available.' then raise; end if;
  end;
  begin
    perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fff', 'heart');
    raise exception 'FAIL a reaction on a missing note was accepted';
  exception when sqlstate 'P0002' then null; end;
  begin
    perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'angry');
    raise exception 'FAIL an unknown kind was accepted';
  exception when sqlstate 'P0002' then
    if sqlerrm <> 'That reaction is not available.' then raise; end if;
  end;
  begin
    perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', null);
    raise exception 'FAIL a missing kind was accepted';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.note_reactions) <> 4 then
    raise exception 'FAIL a refused reaction left a row behind';
  end if;
end $$;

-- 6. A token with no identity cannot react.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart');
    raise exception 'FAIL a caller with no identity reacted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Not signed in' then raise; end if;
  end;
end $$;
reset role;

-- 7. Sixty new reactions a day. Taking one back is always allowed, and frees a place.
insert into public.cheer_notes (user_id, body, day_key, status)
select '00000000-0000-0000-0000-000000000f91', 'Cap note ' || g, date '2031-01-01' + g, 'visible'
  from generate_series(1, 61) as g;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f92","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  one uuid;
  added integer := 0;
  mine integer;
begin
  -- The reader already holds 2 today. Fill up to the limit with new ones.
  select count(*) into mine from public.note_reactions;
  for one in select id from public.public_cheer_notes where body like 'Cap note %' order by body loop
    exit when mine + added >= 60;
    perform public.toggle_note_reaction(one, 'heart');
    added := added + 1;
  end loop;
  if (select count(*) from public.note_reactions) <> 60 then
    raise exception 'FAIL expected to hold 60 reactions, hold %', (select count(*) from public.note_reactions);
  end if;

  select id into one from public.public_cheer_notes
   where body like 'Cap note %'
     and id not in (select note_id from public.note_reactions)
   limit 1;
  begin
    perform public.toggle_note_reaction(one, 'heart');
    raise exception 'FAIL the 61st reaction of the day was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'You have reacted a lot today. Come back tomorrow.' then raise; end if;
  end;

  -- Taking one back still works at the limit, and then a new one fits.
  if public.toggle_note_reaction('00000000-0000-0000-0000-000000000fa1', 'heart') is not false then
    raise exception 'FAIL a reaction could not be taken back at the limit';
  end if;
  if public.toggle_note_reaction(one, 'heart') is not true then
    raise exception 'FAIL a freed place could not be used';
  end if;
end $$;
reset role;

-- 8. A reaction goes when its note goes.
delete from public.cheer_notes where id = '00000000-0000-0000-0000-000000000fa1';
do $$
begin
  if exists (select 1 from public.note_reactions where note_id = '00000000-0000-0000-0000-000000000fa1') then
    raise exception 'FAIL reactions outlived their note';
  end if;
end $$;

do $$
begin
  raise exception 'RESULTS: reactions toggle on and off per kind, counts add up across people with no names, people read only their own, direct writes are refused, hidden and missing notes and unknown kinds are refused, no identity cannot react, 60 new a day with take-backs always allowed, and reactions go with their note';
end $$;

rollback;
