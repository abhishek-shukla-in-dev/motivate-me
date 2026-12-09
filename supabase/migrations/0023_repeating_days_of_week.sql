-- Motivate Me: let repeating steps run on chosen days of the week instead of every day.
--
-- ISO weekday numbers: 1 = Monday through 7 = Sunday. Existing templates default to
-- all seven days so nothing changes for habits already created.

create or replace function public.is_valid_weekdays(days smallint[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    days is not null
    and cardinality(days) between 1 and 7
    and days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
    and cardinality(days) = (select count(distinct d) from unnest(days) as d);
$$;

grant execute on function public.is_valid_weekdays(smallint[]) to authenticated;

alter table public.repeating_steps
  add column days_of_week smallint[] not null default '{1,2,3,4,5,6,7}'
  check (public.is_valid_weekdays(days_of_week));
