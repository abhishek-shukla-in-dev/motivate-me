-- Add email to owner_accounts() and add owner_clear_account_data(p_user_id) for the Admin Accounts table.

drop function if exists public.owner_accounts();

create function public.owner_accounts()
returns table (
  account_id uuid,
  account_name text,
  account_email text,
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
      u.email::text,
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

create or replace function public.owner_clear_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();

  if exists (select 1 from public.app_owners where user_id = p_user_id) then
    raise exception 'Admin accounts can only be changed in the database.' using errcode = '42501';
  end if;

  delete from public.challenge_checkins where user_id = p_user_id;
  delete from public.challenge_enrollments where user_id = p_user_id;
  delete from public.tiny_steps where user_id = p_user_id;
  delete from public.repeating_steps where user_id = p_user_id;
  delete from public.goals where user_id = p_user_id;
  delete from public.badges where user_id = p_user_id;
  delete from public.boost_favorites where user_id = p_user_id;
  delete from public.note_favorites where user_id = p_user_id;
  delete from public.boost_offsets where user_id = p_user_id;
  delete from public.cheer_note_reactions where user_id = p_user_id;
  delete from public.cheer_note_reports where user_id = p_user_id;
  delete from public.cheer_notes where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from public.events where user_id = p_user_id;

  update public.profiles
     set xp = 0,
         boost_themes = '{}'::text[]
   where id = p_user_id;

  if not found then
    raise exception 'That account no longer exists.' using errcode = 'P0002';
  end if;

  perform public.log_admin_action('account_clear_data', p_user_id::text, '{}'::jsonb);
end;
$$;

revoke execute on function public.owner_accounts() from public, anon;
grant execute on function public.owner_accounts() to authenticated;

revoke execute on function public.owner_clear_account_data(uuid) from public, anon;
grant execute on function public.owner_clear_account_data(uuid) to authenticated;
