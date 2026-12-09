-- Revoke default PUBLIC execute privilege on is_valid_weekdays so anon cannot call it directly.
revoke all on function public.is_valid_weekdays(smallint[]) from public;
grant execute on function public.is_valid_weekdays(smallint[]) to authenticated;
