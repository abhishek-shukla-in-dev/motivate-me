-- Motivate Me: guided first run.
--
-- Records when a user finished or skipped onboarding. Existing users are
-- backfilled so they never see the first-run card; only new sign-ups do.
-- Profiles already have own-row select and update policies (0001), so no new
-- policy is needed for this column.

alter table public.profiles add column onboarded_at timestamptz;

update public.profiles set onboarded_at = created_at where onboarded_at is null;
