-- Motivate Me: make add_xp work again.
--
-- Migration 0016 removed people's right to write profiles.xp directly, so XP could move
-- only through add_xp(). But add_xp was created in 0001 as "security invoker", which means
-- it ran with the caller's rights and was refused by that same revoke ("permission denied
-- for table profiles"). Finishing a step or a challenge check-in saved, then failed to award
-- XP. Found by the new SQL test supabase/tests/rls_all_tables.sql.
--
-- The fix: run as the function owner, as 0016 intended. It is still safe, because the function
-- only ever updates the row of auth.uid(), and still caps each call at 500. A missing amount
-- now counts as zero instead of the cap. The existing grants (signed-in only) are kept by
-- "create or replace".

create or replace function public.add_xp(p_amount integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_xp integer;
begin
  update public.profiles
     set xp = xp + greatest(0, least(coalesce(p_amount, 0), 500))
   where id = auth.uid()
  returning xp into v_xp;
  return v_xp;
end;
$$;

revoke execute on function public.add_xp(integer) from public, anon;
grant execute on function public.add_xp(integer) to authenticated;
