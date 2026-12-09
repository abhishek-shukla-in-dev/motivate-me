-- Supabase grants default execute on public functions to anon; revoke it explicitly.
revoke execute on function public.is_valid_weekdays(smallint[]) from anon;
