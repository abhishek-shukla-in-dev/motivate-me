-- Restrict authenticated updates on public.notifications to read_at only.
-- Supabase default privileges grant table-level update on new tables in public,
-- so revoke table-level update before granting column-level update (read_at).

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
