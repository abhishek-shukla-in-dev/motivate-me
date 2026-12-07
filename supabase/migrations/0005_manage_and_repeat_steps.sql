-- Motivate Me: let people fix mistakes and repeat a step every day.
--
-- 1. Unfinished steps can be deleted. Finished steps are history (they drive
--    streaks, XP and badges), so the policy refuses to delete them.
-- 2. repeating_steps holds "repeat every day" templates. The app creates the
--    day's copy the first time it opens that day. tiny_steps.repeating_id links
--    a copy to its template, and the unique index makes creating it idempotent.

create table public.repeating_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null references public.goals (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 120),
  created_at timestamptz not null default now()
);
create index repeating_steps_user_idx on public.repeating_steps (user_id);

alter table public.repeating_steps enable row level security;

create policy repeating_steps_select_own on public.repeating_steps
  for select to authenticated using (user_id = auth.uid());

-- The goal must also belong to the caller, so nobody can attach a step to a
-- goal that is not theirs.
create policy repeating_steps_insert_own on public.repeating_steps
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.goals g where g.id = goal_id and g.user_id = auth.uid()
    )
  );

create policy repeating_steps_delete_own on public.repeating_steps
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.repeating_steps to authenticated;

-- Stopping a repeat deletes the template; today's copy stays as a plain step.
alter table public.tiny_steps
  add column repeating_id uuid references public.repeating_steps (id) on delete set null;

create unique index tiny_steps_repeating_day_uidx
  on public.tiny_steps (repeating_id, scheduled_for)
  where repeating_id is not null;

create policy tiny_steps_delete_own_unfinished on public.tiny_steps
  for delete to authenticated
  using (user_id = auth.uid() and completed_at is null);

grant delete on public.tiny_steps to authenticated;
