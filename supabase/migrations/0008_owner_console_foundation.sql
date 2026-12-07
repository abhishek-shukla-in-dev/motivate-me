-- Motivate Me: owner console foundation.
--
-- Shared pieces for every owner action:
--   assert_owner()        raises 42501 unless the caller is listed in app_owners
--   log_admin_action()    writes one row to admin_actions (never granted to clients)
--   app_settings          switches the owner can flip without a deploy
--   owner_set_setting()   the only way to change app_settings
--   owner_log_action()    lets the owner-admin Edge Function record its own actions
--   owner_recent_actions() the audit list shown on the owner page

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------

create table public.admin_actions (
  id bigint generated always as identity primary key,
  owner_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  target text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_actions_created_idx on public.admin_actions (created_at desc);

alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Owner check and audit helper
-- ---------------------------------------------------------------------------

create or replace function public.assert_owner()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.app_owners where user_id = auth.uid()
  ) then
    raise exception 'Only the app owner can do this.' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.log_admin_action(p_action text, p_target text, p_detail jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_actions (owner_id, action, target, detail)
  values (public.assert_owner(), p_action, p_target, coalesce(p_detail, '{}'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create table public.app_settings (
  key text primary key check (key in ('wall_enabled', 'step_ideas_enabled', 'ai_daily_global_limit')),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value) values
  ('wall_enabled', 'true'::jsonb),
  ('step_ideas_enabled', 'true'::jsonb),
  ('ai_daily_global_limit', '200'::jsonb)
on conflict (key) do nothing;

alter table public.app_settings enable row level security;
-- Signed-in users can read the switches (the app needs them). Only the owner writes.
create policy app_settings_read on public.app_settings
  for select to authenticated using (true);
grant select on public.app_settings to authenticated;

create or replace function public.owner_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();

  if p_key in ('wall_enabled', 'step_ideas_enabled') then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception 'Expected true or false for %', p_key using errcode = '22023';
    end if;
  elsif p_key = 'ai_daily_global_limit' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 0 and 10000 then
      raise exception 'Daily AI limit must be between 0 and 10000' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown setting %', p_key using errcode = '22023';
  end if;

  update public.app_settings
     set value = p_value, updated_at = now()
   where key = p_key;

  perform public.log_admin_action('setting', p_key, jsonb_build_object('value', p_value));
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner-only helpers for the Edge Function and the audit list
-- ---------------------------------------------------------------------------

create or replace function public.owner_log_action(p_action text, p_target text, p_detail jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.log_admin_action(p_action, p_target, p_detail);
$$;

create or replace function public.owner_recent_actions()
returns table (created_at timestamptz, action text, target text, detail jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  return query
    select a.created_at, a.action, a.target, a.detail
    from public.admin_actions a
    order by a.created_at desc
    limit 50;
end;
$$;

-- Clients call only the owner functions above. assert_owner and the logger are internal.
revoke execute on function public.assert_owner() from public, anon, authenticated;
revoke execute on function public.log_admin_action(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.owner_set_setting(text, jsonb) from public, anon;
revoke execute on function public.owner_log_action(text, text, jsonb) from public, anon;
revoke execute on function public.owner_recent_actions() from public, anon;
grant execute on function public.owner_set_setting(text, jsonb) to authenticated;
grant execute on function public.owner_log_action(text, text, jsonb) to authenticated;
grant execute on function public.owner_recent_actions() to authenticated;
