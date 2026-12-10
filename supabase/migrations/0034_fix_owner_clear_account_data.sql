-- Fix owner_clear_account_data(): 0033 referenced three tables that do not exist
-- (boost_offsets, cheer_note_reactions, events). Every statement below uses the
-- real table names. Also clears the account's buddy link and invite codes, since
-- buddy cheers and the paired view are derived from activity.
--
-- Keeps: the sign-in account, display name, timezone, and the owner check.
-- Refuses admin accounts. Writes one admin_actions row without any user text.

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

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'That account no longer exists.' using errcode = 'P0002';
  end if;

  -- Activity: steps, goals, challenges, and their check-ins.
  delete from public.challenge_checkins where user_id = p_user_id;
  delete from public.challenge_enrollments where user_id = p_user_id;
  delete from public.tiny_steps where user_id = p_user_id;
  delete from public.repeating_steps where user_id = p_user_id;
  delete from public.goals where user_id = p_user_id;

  -- Progress and saved items.
  delete from public.badges where user_id = p_user_id;
  delete from public.boost_favorites where user_id = p_user_id;
  delete from public.note_favorites where user_id = p_user_id;
  delete from public.daily_boost_state where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from public.analytics_events where user_id = p_user_id;

  -- Wall: reactions and reports this person made, then their own notes.
  -- Reactions and reports on a deleted note go with it (cascade).
  delete from public.note_reactions where user_id = p_user_id;
  delete from public.cheer_note_reports where user_id = p_user_id;
  delete from public.cheer_notes where user_id = p_user_id;

  -- Accountability buddy: the link and any invite codes. The buddy is unpaired
  -- too, because the pair's cheers and status come from this person's activity.
  delete from public.buddy_invites where user_id = p_user_id;
  delete from public.buddy_pairs where user_a = p_user_id or user_b = p_user_id;

  update public.profiles
     set xp = 0,
         boost_themes = '{}'::text[]
   where id = p_user_id;

  perform public.log_admin_action('account_clear_data', p_user_id::text, '{}'::jsonb);
end;
$$;

revoke execute on function public.owner_clear_account_data(uuid) from public, anon;
grant execute on function public.owner_clear_account_data(uuid) to authenticated;
