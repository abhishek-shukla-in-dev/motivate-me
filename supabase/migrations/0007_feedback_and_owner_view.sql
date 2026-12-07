-- Motivate Me: feedback from users, and a private friends' activity view for the app owner.
--
-- Owners are listed in app_owners. No client role can read that table, and the
-- owner functions below check it on the server. The owner's own id is added
-- separately (not in this file), because this repository is public.

-- ---------------------------------------------------------------------------
-- Owners
-- ---------------------------------------------------------------------------

create table public.app_owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.app_owners enable row level security;
-- Supabase grants new tables to signed-in users by default. Remove that, so
-- only the security definer functions below can read the list.
revoke all on public.app_owners from anon, authenticated;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_owners where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  page text check (char_length(page) <= 60),
  created_at timestamptz not null default now()
);
create index feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
-- Users can send feedback but cannot read it back. Only the owner reads it.
revoke all on public.feedback from anon, authenticated;
create policy feedback_insert_own on public.feedback
  for insert to authenticated with check (user_id = auth.uid());
grant insert on public.feedback to authenticated;

create or replace function public.owner_feedback()
returns table (created_at timestamptz, display_name text, page text, body text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_owners where user_id = auth.uid()) then
    raise exception 'Only the app owner can read feedback.' using errcode = '42501';
  end if;
  return query
    select f.created_at, p.display_name, f.page, f.body
    from public.feedback f
    join public.profiles p on p.id = f.user_id
    order by f.created_at desc
    limit 100;
end;
$$;

-- ---------------------------------------------------------------------------
-- Friends' activity: a summary only. No goal text, step text or notes.
-- ---------------------------------------------------------------------------

create or replace function public.friends_activity()
returns table (
  display_name text,
  last_active_day date,
  steps_last_7 integer,
  days_active_last_7 integer,
  xp integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_owners where user_id = auth.uid()) then
    raise exception 'Only the app owner can see friends'' activity.' using errcode = '42501';
  end if;
  return query
    select
      p.display_name,
      max(t.scheduled_for) filter (where t.completed_at is not null),
      (count(t.id) filter (
        where t.completed_at is not null and t.scheduled_for > current_date - 7
      ))::integer,
      (count(distinct t.scheduled_for) filter (
        where t.completed_at is not null and t.scheduled_for > current_date - 7
      ))::integer,
      p.xp
    from public.profiles p
    left join public.tiny_steps t on t.user_id = p.id
    where p.id <> auth.uid()
    group by p.id, p.display_name, p.xp
    order by max(t.scheduled_for) filter (where t.completed_at is not null) desc nulls last;
end;
$$;

-- Clients may call these only when signed in. Anonymous callers get nothing.
revoke execute on function public.is_owner() from public, anon;
revoke execute on function public.owner_feedback() from public, anon;
revoke execute on function public.friends_activity() from public, anon;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.owner_feedback() to authenticated;
grant execute on function public.friends_activity() to authenticated;
