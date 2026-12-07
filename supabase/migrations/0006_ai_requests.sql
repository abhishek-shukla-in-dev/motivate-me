-- Motivate Me: step ideas (Claude).
--
-- One row per step-ideas request, holding only the time and the user. The
-- Edge Function counts these to enforce a daily limit. No goal text or reply is
-- stored. Rows go when the account is deleted.

create table public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index ai_requests_user_time_idx on public.ai_requests (user_id, created_at);

alter table public.ai_requests enable row level security;

create policy ai_requests_select_own on public.ai_requests
  for select to authenticated using (user_id = auth.uid());
create policy ai_requests_insert_own on public.ai_requests
  for insert to authenticated with check (user_id = auth.uid());

grant select, insert on public.ai_requests to authenticated;
