-- Motivate Me: people can change their own name, timezone and onboarding flag,
-- but not their XP.
--
-- profiles_update_own (0001) lets a signed-in user update their own row, but the
-- table-level UPDATE grant let them write any column, including xp. XP should move
-- only through add_xp(), which is a security definer function and caps each award.
--
-- The app writes only display_name, timezone and onboarded_at (see updateProfile
-- and markOnboarded in src/data/supabaseRepo.ts). Owner functions and the profile
-- trigger run as security definer, so they are not affected.

revoke update on public.profiles from authenticated;
grant update (display_name, timezone, onboarded_at) on public.profiles to authenticated;
