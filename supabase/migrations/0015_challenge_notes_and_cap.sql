-- Motivate Me: more challenges, optional check-in notes, and a cap of three active challenges.
--
-- Check-in notes are private: challenge_checkins already allows each person to read
-- and write only their own rows, so the new column inherits that.
--
-- The cap lives in the database as well as the app, so it holds even if someone
-- calls the API directly.

alter table public.challenge_checkins
  add column note text check (note is null or char_length(note) between 1 and 200);

-- New challenges. Rows that already exist (for example edited from the admin page) are left alone.
insert into public.challenges (id, title, description, duration_days, xp_reward) values
  ('water-8', 'Drink 8 glasses of water', 'Keep count and finish eight glasses of water each day for a week.', 7, 80),
  ('stretch-10', 'Stretch for 10 minutes', 'Loosen up with ten minutes of gentle stretching every day for a week.', 7, 80),
  ('screens-off', 'Screens off before bed', 'Put screens away 30 minutes before bed every night for a week.', 7, 100),
  ('journal-3', 'Three lines in a journal', 'Write three honest lines about your day, every day for a week.', 7, 90),
  ('tidy-10', 'Tidy for 10 minutes', 'Spend ten minutes tidying one small area each day for a week.', 7, 80),
  ('learn-15', 'Learn something for 15 minutes', 'Spend fifteen minutes on a skill or topic you are curious about, every day for a week.', 7, 100),
  ('kind-act', 'One kind act a day', 'Do one small kind thing for someone each day for a week.', 7, 90),
  ('calm-5', 'Five calm minutes', 'Sit quietly or breathe slowly for five minutes every day for a week.', 7, 80),
  ('plan-tomorrow', 'Plan tomorrow tonight', 'Each evening, write down the one thing that matters most tomorrow, for a week.', 7, 90)
on conflict (id) do nothing;

-- At most three active runs per person. The lock keeps two requests at the same moment
-- from both slipping under the limit. Message and code (P0001) are written for the user.
create or replace function public.enforce_active_challenge_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'active' then
      return new;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

  if (
    select count(*)
      from public.challenge_enrollments
     where user_id = new.user_id
       and status = 'active'
  ) >= 3 then
    raise exception 'You can be in 3 challenges at a time. Finish one before joining another.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger challenge_enrollments_cap
  before insert or update of status on public.challenge_enrollments
  for each row execute function public.enforce_active_challenge_cap();
