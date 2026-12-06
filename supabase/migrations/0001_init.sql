-- Motivate Me: initial schema, row-level security, and RPCs.
-- Apply with the Supabase CLI (`supabase db push`) or the SQL editor, then run seed.sql.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Friend' check (char_length(display_name) between 1 and 40),
  timezone text not null default 'UTC',
  xp integer not null default 0 check (xp >= 0),
  created_at timestamptz not null default now()
);

create table public.boosts (
  id text primary key,
  text text not null check (char_length(text) between 1 and 280),
  author text not null default 'Motivate Me',
  tags text[] not null default '{}'
);

create table public.boost_favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  boost_id text not null references public.boosts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, boost_id)
);

create table public.daily_boost_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  day_key date not null,
  offset_count integer not null default 0 check (offset_count between 0 and 3),
  primary key (user_id, day_key)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index goals_user_idx on public.goals (user_id);

create table public.tiny_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null references public.goals (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 120),
  scheduled_for date not null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index tiny_steps_user_day_idx on public.tiny_steps (user_id, scheduled_for);

create table public.challenges (
  id text primary key,
  title text not null,
  description text not null,
  duration_days integer not null check (duration_days > 0),
  xp_reward integer not null check (xp_reward >= 0)
);

create table public.challenge_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  challenge_id text not null references public.challenges (id) on delete cascade,
  start_day date not null,
  status text not null default 'active' check (status in ('active', 'completed', 'ended')),
  created_at timestamptz not null default now()
);
-- One active run per challenge per user.
create unique index challenge_enrollments_one_active
  on public.challenge_enrollments (user_id, challenge_id)
  where status = 'active';

create table public.challenge_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  enrollment_id uuid not null references public.challenge_enrollments (id) on delete cascade,
  day_number integer not null check (day_number > 0),
  day_key date not null,
  created_at timestamptz not null default now(),
  unique (enrollment_id, day_number)
);

create table public.badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_key text not null check (
    badge_key in ('first_step', 'streak_3', 'challenge_complete', 'first_note', 'collector')
  ),
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_key)
);

create table public.cheer_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 140),
  day_key date not null,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  report_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index cheer_notes_user_day_idx on public.cheer_notes (user_id, day_key);

create table public.cheer_note_reports (
  note_id uuid not null references public.cheer_notes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (note_id, user_id)
);

create table public.analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Anonymous wall view: exposes body and counts, never the author id.
-- The view runs as its owner, so it can read other users' visible notes
-- while the base table stays private under RLS.
-- ---------------------------------------------------------------------------

create view public.public_cheer_notes as
select id, body, created_at, report_count
from public.cheer_notes
where status = 'visible';

grant select on public.public_cheer_notes to authenticated;

-- ---------------------------------------------------------------------------
-- Functions and triggers
-- ---------------------------------------------------------------------------

-- Create a profile for each new sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Add XP to the signed-in user's profile. Capped per call as a basic guard.
create or replace function public.add_xp(p_amount integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_xp integer;
begin
  update public.profiles
     set xp = xp + greatest(0, least(p_amount, 500))
   where id = auth.uid()
  returning xp into v_xp;
  return v_xp;
end;
$$;

-- Enforce the daily note limit in the database, not only in the app.
create or replace function public.enforce_note_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    select count(*) from public.cheer_notes
     where user_id = new.user_id and day_key = new.day_key
  ) >= 3 then
    raise exception 'Daily note limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger cheer_notes_rate_limit
  before insert on public.cheer_notes
  for each row execute function public.enforce_note_rate_limit();

-- One report per user per note. Three distinct reports hide the note.
create or replace function public.report_cheer_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  insert into public.cheer_note_reports (note_id, user_id)
  values (p_note_id, auth.uid())
  on conflict do nothing;

  select count(*) into v_count
    from public.cheer_note_reports
   where note_id = p_note_id;

  update public.cheer_notes
     set report_count = v_count,
         status = case when v_count >= 3 then 'hidden' else status end
   where id = p_note_id;
end;
$$;

-- Permanently delete the signed-in user. Child rows cascade.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.report_cheer_note(uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function public.add_xp(integer) from public, anon;
grant execute on function public.report_cheer_note(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.add_xp(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.boosts enable row level security;
alter table public.boost_favorites enable row level security;
alter table public.daily_boost_state enable row level security;
alter table public.goals enable row level security;
alter table public.tiny_steps enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_enrollments enable row level security;
alter table public.challenge_checkins enable row level security;
alter table public.badges enable row level security;
alter table public.cheer_notes enable row level security;
alter table public.cheer_note_reports enable row level security;
alter table public.analytics_events enable row level security;

-- Profiles: own row only.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Reference content: readable by any signed-in user.
create policy boosts_read on public.boosts
  for select to authenticated using (true);
create policy challenges_read on public.challenges
  for select to authenticated using (true);

-- Per-user tables: full access to own rows only (no update on immutable logs).
create policy boost_favorites_select_own on public.boost_favorites
  for select to authenticated using (user_id = auth.uid());
create policy boost_favorites_insert_own on public.boost_favorites
  for insert to authenticated with check (user_id = auth.uid());
create policy boost_favorites_delete_own on public.boost_favorites
  for delete to authenticated using (user_id = auth.uid());

create policy daily_boost_state_select_own on public.daily_boost_state
  for select to authenticated using (user_id = auth.uid());
create policy daily_boost_state_insert_own on public.daily_boost_state
  for insert to authenticated with check (user_id = auth.uid());
create policy daily_boost_state_update_own on public.daily_boost_state
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy goals_select_own on public.goals
  for select to authenticated using (user_id = auth.uid());
create policy goals_insert_own on public.goals
  for insert to authenticated with check (user_id = auth.uid());
create policy goals_update_own on public.goals
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy tiny_steps_select_own on public.tiny_steps
  for select to authenticated using (user_id = auth.uid());
create policy tiny_steps_insert_own on public.tiny_steps
  for insert to authenticated with check (user_id = auth.uid());
create policy tiny_steps_update_own on public.tiny_steps
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy challenge_enrollments_select_own on public.challenge_enrollments
  for select to authenticated using (user_id = auth.uid());
create policy challenge_enrollments_insert_own on public.challenge_enrollments
  for insert to authenticated with check (user_id = auth.uid());
create policy challenge_enrollments_update_own on public.challenge_enrollments
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy challenge_checkins_select_own on public.challenge_checkins
  for select to authenticated using (user_id = auth.uid());
create policy challenge_checkins_insert_own on public.challenge_checkins
  for insert to authenticated with check (user_id = auth.uid());

create policy badges_select_own on public.badges
  for select to authenticated using (user_id = auth.uid());
create policy badges_insert_own on public.badges
  for insert to authenticated with check (user_id = auth.uid());

-- Wall notes: authors read their own rows here; everyone else reads via public_cheer_notes.
create policy cheer_notes_select_own on public.cheer_notes
  for select to authenticated using (user_id = auth.uid());
create policy cheer_notes_insert_own on public.cheer_notes
  for insert to authenticated with check (user_id = auth.uid());

create policy cheer_note_reports_select_own on public.cheer_note_reports
  for select to authenticated using (user_id = auth.uid());
create policy cheer_note_reports_insert_own on public.cheer_note_reports
  for insert to authenticated with check (user_id = auth.uid());

create policy analytics_events_insert_own on public.analytics_events
  for insert to authenticated with check (user_id = auth.uid());
