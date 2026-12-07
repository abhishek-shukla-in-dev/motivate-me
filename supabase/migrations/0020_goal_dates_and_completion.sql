-- Goal target dates and completion.
--
-- target_day: an optional day the person wants to reach the goal by.
-- completed_at: set when the person marks the goal done. A done goal is also archived, so
-- Today, carry-over and streaks need no change; completed_at is what tells "done" from
-- "put away". Restoring a goal clears it.
alter table public.goals
  add column target_day date,
  add column completed_at timestamptz;

alter table public.goals
  add constraint goals_completed_is_archived check (completed_at is null or archived);

-- A one-time badge for finishing a goal. The primary key (user_id, badge_key) means it can be
-- earned once, so restoring and finishing again gives nothing more.
alter table public.badges drop constraint if exists badges_badge_key_check;
alter table public.badges
  add constraint badges_badge_key_check check (
    badge_key in ('first_step', 'streak_3', 'challenge_complete', 'first_note', 'collector', 'goal_done')
  );
