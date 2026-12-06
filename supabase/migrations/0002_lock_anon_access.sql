-- Motivate Me: remove anonymous (signed-out) table access.
--
-- Supabase grants anon/authenticated access to new public tables and views by
-- default. RLS protects most tables, but public_cheer_notes is a view, and views
-- run as their owner and bypass RLS. Without this migration, anyone holding the
-- public anon key could read every visible wall note.
--
-- Signed-out visitors need no table access: sign-in goes through the Auth API.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Keep future objects closed to anon by default.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- The wall stays readable by signed-in users only.
grant select on public.public_cheer_notes to authenticated;
