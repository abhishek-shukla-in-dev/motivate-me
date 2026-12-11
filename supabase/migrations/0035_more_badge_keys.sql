-- Five more one-time badges: Week Warrior, Habit Builder, Better Together, Encourager and
-- Goal Getter. Badges are stored by key, so the allowed list has to include the new keys.
alter table public.badges drop constraint if exists badges_badge_key_check;
alter table public.badges
  add constraint badges_badge_key_check check (
    badge_key in (
      'first_step',
      'streak_3',
      'challenge_complete',
      'first_note',
      'collector',
      'goal_done',
      'week_warrior',
      'habit_builder',
      'better_together',
      'encourager',
      'goal_getter'
    )
  );
