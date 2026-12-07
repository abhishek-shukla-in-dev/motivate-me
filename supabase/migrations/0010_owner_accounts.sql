-- Motivate Me: account management for the app owner.
--
-- owner_accounts() lists accounts with display names, dates and counts only.
-- It never returns email addresses, goal text, step text or note text.
-- Blocking, unblocking, deleting and exporting need the auth admin API, so
-- they live in the owner-admin Edge Function. Its database steps are below.

create or replace function public.owner_accounts()
returns table (
  account_id uuid,
  account_name text,
  joined_at timestamptz,
  last_sign_in_at timestamptz,
  is_blocked boolean,
  is_owner_account boolean,
  steps_last_7 integer,
  account_xp integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  return query
    select
      p.id,
      p.display_name,
      p.created_at,
      u.last_sign_in_at,
      coalesce(u.banned_until > now(), false),
      exists (select 1 from public.app_owners o where o.user_id = p.id),
      (
        select count(*)::integer from public.tiny_steps s
         where s.user_id = p.id
           and s.completed_at is not null
           and s.completed_at >= now() - interval '7 days'
      ),
      p.xp
      from public.profiles p
      join auth.users u on u.id = p.id
     order by p.created_at desc
     limit 500;
end;
$$;

create or replace function public.owner_rename_account(p_user_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform public.assert_owner();
  if char_length(v_name) not between 1 and 40 then
    raise exception 'Display names must be 1 to 40 characters.' using errcode = '22023';
  end if;

  update public.profiles set display_name = v_name where id = p_user_id;
  if not found then
    raise exception 'That account no longer exists.' using errcode = 'P0002';
  end if;

  perform public.log_admin_action('rename', p_user_id::text, '{}'::jsonb);
end;
$$;

-- Used by the Edge Function when an account is blocked: their wall notes come down.
-- Returns how many were hidden so the audit trail shows the effect.
create or replace function public.owner_hide_account_notes(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.assert_owner();

  update public.cheer_notes
     set status = 'hidden'
   where user_id = p_user_id and status = 'visible';
  get diagnostics v_count = row_count;

  return v_count;
end;
$$;

revoke execute on function public.owner_accounts() from public, anon;
revoke execute on function public.owner_rename_account(uuid, text) from public, anon;
revoke execute on function public.owner_hide_account_notes(uuid) from public, anon;
grant execute on function public.owner_accounts() to authenticated;
grant execute on function public.owner_rename_account(uuid, text) to authenticated;
grant execute on function public.owner_hide_account_notes(uuid) to authenticated;
