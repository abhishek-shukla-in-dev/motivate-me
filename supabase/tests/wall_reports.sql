-- The wall. What may be posted (word filter, length, three a day, the owner's off switch),
-- how reports work (one per person per note, three distinct reports hide a note), and what
-- other people can read (a view with no author and no hidden notes). Run after migrations,
-- against a disposable database or production inside a rolled-back transaction:
--   npx supabase db query --remote --yes -f supabase/tests/wall_reports.sql
-- Raises "FAIL: ..." on a broken rule. Otherwise raises "RESULTS: ...". Either way the
-- whole script rolls back.

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f61', 'wall-author@example.test'),
  ('00000000-0000-0000-0000-000000000f62', 'wall-reader-one@example.test'),
  ('00000000-0000-0000-0000-000000000f63', 'wall-reader-two@example.test'),
  ('00000000-0000-0000-0000-000000000f64', 'wall-reader-three@example.test');

-- 1. Posting rules.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f61","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  unkind text[] := array[
    'You are an idiot', 'what a stupid plan', 'Moron', 'LOSER', 'so dumb', 'ugly day',
    'I hate Mondays', 'Kill it today', 'Never die trying'
  ];
  -- 'diet' and 'Skill' contain filtered letters but not filtered words. The fourth is only
  -- refused by the daily limit, which is checked right after this block.
  fine text[] := array['Proud of you', 'Take a diet break', 'Skill grows', 'Fourth note of the day'];
  one text;
begin
  foreach one in array unkind loop
    begin
      insert into public.cheer_notes (user_id, body, day_key)
      values ('00000000-0000-0000-0000-000000000f61', one, '2030-01-01');
      raise exception 'FAIL an unkind note was accepted: %', one;
    exception when sqlstate 'P0002' then
      null;
    end;
  end loop;

  foreach one in array fine loop
    begin
      insert into public.cheer_notes (user_id, body, day_key)
      values ('00000000-0000-0000-0000-000000000f61', one, '2030-01-02');
    exception when sqlstate 'P0001' then
      -- The daily limit: only the fourth reaches this.
      null;
    end;
  end loop;

  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-000000000f61', '', '2030-01-03');
    raise exception 'FAIL an empty note was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-000000000f61', repeat('n', 141), '2030-01-03');
    raise exception 'FAIL a 141 character note was accepted';
  exception when check_violation then null; end;
  insert into public.cheer_notes (user_id, body, day_key)
  values ('00000000-0000-0000-0000-000000000f61', repeat('n', 140), '2030-01-03');
end $$;
reset role;
do $$
begin
  -- The word filter checks whole words. The first three fine notes on 2030-01-02 are saved.
  if (select count(*) from public.cheer_notes
       where user_id = '00000000-0000-0000-0000-000000000f61' and day_key = '2030-01-02') <> 3 then
    raise exception 'FAIL expected the first three fine notes of the day to be saved, and the fourth refused';
  end if;
end $$;

-- 2. Three a day, counted per person and per day.
set local role authenticated;
do $$
begin
  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-000000000f61', 'One too many', '2030-01-02');
    raise exception 'FAIL a fourth note on the same day was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Daily note limit reached' then raise; end if;
  end;
  -- Another day is a fresh allowance.
  insert into public.cheer_notes (user_id, body, day_key)
  values ('00000000-0000-0000-0000-000000000f61', 'A new day', '2030-01-04');
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f62","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  -- Another person has their own allowance for the same day.
  insert into public.cheer_notes (user_id, body, day_key)
  values ('00000000-0000-0000-0000-000000000f62', 'Reader note', '2030-01-02');

  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-000000000f61', 'Posting as someone else', '2030-01-09');
    raise exception 'FAIL a person posted a note as someone else';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3. The owner's off switch. While the wall is paused nobody can post. Reading still works.
update public.app_settings set value = 'false'::jsonb where key = 'wall_enabled';
set local role authenticated;
do $$
begin
  begin
    insert into public.cheer_notes (user_id, body, day_key)
    values ('00000000-0000-0000-0000-000000000f62', 'While paused', '2030-01-10');
    raise exception 'FAIL a note was posted while the wall was paused';
  exception when insufficient_privilege then null; end;
  perform 1 from public.public_cheer_notes limit 1;
end $$;
reset role;
update public.app_settings set value = 'true'::jsonb where key = 'wall_enabled';
set local role authenticated;
do $$
begin
  insert into public.cheer_notes (user_id, body, day_key)
  values ('00000000-0000-0000-0000-000000000f62', 'After resuming', '2030-01-10');
end $$;
reset role;

-- 4. Reports. A note to report, and two more to read about afterwards.
update public.cheer_notes set id = '00000000-0000-0000-0000-000000000f71'
 where user_id = '00000000-0000-0000-0000-000000000f61' and day_key = '2030-01-04';
update public.cheer_notes set id = '00000000-0000-0000-0000-000000000f72'
 where user_id = '00000000-0000-0000-0000-000000000f61' and day_key = '2030-01-03';

-- A token with no identity cannot report.
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.report_cheer_note('00000000-0000-0000-0000-000000000f71');
    raise exception 'FAIL a report was filed with no identity';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Not signed in' then raise; end if;
  end;
end $$;
reset role;

-- Reader one reports twice: it counts once.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f62","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.report_cheer_note('00000000-0000-0000-0000-000000000f71');
  perform public.report_cheer_note('00000000-0000-0000-0000-000000000f71');
  begin
    perform public.report_cheer_note('00000000-0000-0000-0000-000000000f99');
    raise exception 'FAIL a note that does not exist was reported';
  exception when foreign_key_violation then null; end;
  -- Each person sees only the reports they made.
  if (select count(*) from public.cheer_note_reports) <> 1 then
    raise exception 'FAIL a reporter sees reports that are not theirs';
  end if;
end $$;
reset role;
do $$
begin
  if (select report_count from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 1 then
    raise exception 'FAIL one person reporting twice counted more than once';
  end if;
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 'visible' then
    raise exception 'FAIL one report hid a note';
  end if;
end $$;

-- Reader two makes it two. Still visible.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f63","role":"authenticated"}', true);
set local role authenticated;
select public.report_cheer_note('00000000-0000-0000-0000-000000000f71');
-- While it is visible, other people read it through the view, with no author.
do $$
begin
  if not exists (select 1 from public.public_cheer_notes where id = '00000000-0000-0000-0000-000000000f71' and report_count = 2) then
    raise exception 'FAIL a visible note with two reports is not on the wall';
  end if;
end $$;
reset role;
do $$
begin
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 'visible'
     or (select report_count from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 2 then
    raise exception 'FAIL two reports should leave the note visible with a count of 2';
  end if;
end $$;

-- Reader three makes it three. Hidden.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f64","role":"authenticated"}', true);
set local role authenticated;
select public.report_cheer_note('00000000-0000-0000-0000-000000000f71');
do $$
begin
  if exists (select 1 from public.public_cheer_notes where id = '00000000-0000-0000-0000-000000000f71') then
    raise exception 'FAIL a note with three reports is still on the wall';
  end if;
  if not exists (select 1 from public.public_cheer_notes where id = '00000000-0000-0000-0000-000000000f72') then
    raise exception 'FAIL an unreported visible note is missing from the wall';
  end if;
end $$;
reset role;
do $$
begin
  if (select status from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 'hidden'
     or (select report_count from public.cheer_notes where id = '00000000-0000-0000-0000-000000000f71') <> 3 then
    raise exception 'FAIL three reports should hide the note with a count of 3';
  end if;
end $$;

-- 5. What other people can read: no author, no day, no status. Only the wall columns and the
-- reaction counts.
do $$
begin
  if (select array_agg(column_name::text order by column_name)
        from information_schema.columns
       where table_schema = 'public' and table_name = 'public_cheer_notes')
     <> array['body', 'created_at', 'heart_count', 'id', 'report_count', 'strong_count', 'thanks_count'] then
    raise exception 'FAIL the wall view exposes columns beyond the note, its report count and the reaction counts';
  end if;
end $$;

-- Only signed-in people read the wall. A signed-out visitor reads neither it nor the notes table.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  begin
    perform 1 from public.public_cheer_notes limit 1;
    raise exception 'FAIL a signed-out visitor read the wall';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.cheer_notes limit 1;
    raise exception 'FAIL a signed-out visitor read the notes table';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.cheer_note_reports limit 1;
    raise exception 'FAIL a signed-out visitor read the reports table';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A person reads their own notes from the notes table, and nobody else's.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000f62","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.cheer_notes where user_id = '00000000-0000-0000-0000-000000000f61') <> 0 then
    raise exception 'FAIL a reader can read the author''s rows straight from the notes table';
  end if;
  if (select count(*) from public.cheer_notes) <> (select count(*) from public.cheer_notes where user_id = '00000000-0000-0000-0000-000000000f62') then
    raise exception 'FAIL the notes table shows rows that are not the reader''s own';
  end if;
end $$;
reset role;

do $$
begin
  raise exception 'RESULTS: the word filter works on whole words, notes are 1 to 140 characters, three a day per person, the owner''s pause blocks posting, reports count once per person, three hide a note, and the wall view has no author and no hidden notes, and no signed-out access';
end $$;

rollback;
