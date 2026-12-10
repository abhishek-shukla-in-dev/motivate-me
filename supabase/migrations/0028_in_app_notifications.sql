-- Motivate Me: in-app notifications synced per user.
--
-- Stores a bounded history (up to 100 newest items per person) of activity,
-- milestones, and buddy events. Only the owning user can read, mark read,
-- or clear their notifications.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (
    kind in (
      'step_added',
      'step_completed',
      'goal_added',
      'goal_completed',
      'challenge_joined',
      'challenge_checkin',
      'challenge_completed',
      'badge_earned',
      'wall_posted',
      'profile_updated',
      'buddy_paired',
      'buddy_cheered'
    )
  ),
  title text not null check (char_length(title) between 1 and 120),
  body text check (body is null or char_length(body) <= 240),
  href text check (href is null or href ~ '^/[a-z0-9/_-]*$'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc, id desc);

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy notifications_insert_own on public.notifications
  for insert to authenticated with check (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notifications_delete_own on public.notifications
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.notifications from public, anon;
grant select, insert, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Keep each person's inbox bounded to the newest 100 notifications.
create or replace function public.prune_user_notifications()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.notifications
   where user_id = new.user_id
     and id not in (
       select n.id
         from public.notifications n
        where n.user_id = new.user_id
        order by n.created_at desc, n.id desc
        limit 100
     );
  return null;
end;
$$;

revoke all on function public.prune_user_notifications() from public, anon;

create trigger notifications_prune_to_100
  after insert on public.notifications
  for each row execute function public.prune_user_notifications();

-- Notify both people when an accountability buddy invite is accepted.
create or replace function public.accept_buddy_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_clean text := upper(trim(coalesce(p_code, '')));
  v_creator uuid;
  v_creator_name text;
  v_me_name text;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  select i.user_id into v_creator
    from public.buddy_invites i
   where i.code = v_clean and i.expires_at > now();

  if v_creator is null then
    raise exception 'That invite code is invalid or has expired.' using errcode = 'P0001';
  end if;

  if v_creator = v_me then
    raise exception 'You cannot pair with your own invite code.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.buddy_pairs
     where user_a in (v_me, v_creator) or user_b in (v_me, v_creator)
  ) then
    raise exception 'One of you already has a buddy paired.' using errcode = 'P0001';
  end if;

  delete from public.buddy_invites where user_id in (v_me, v_creator);

  insert into public.buddy_pairs (user_a, user_b)
  values (least(v_me, v_creator), greatest(v_me, v_creator));

  select coalesce(pr.display_name, 'Friend') into v_creator_name
    from public.profiles pr where pr.id = v_creator;
  select coalesce(pr.display_name, 'Friend') into v_me_name
    from public.profiles pr where pr.id = v_me;

  insert into public.notifications (user_id, kind, title, body, href) values
    (
      v_creator,
      'buddy_paired',
      'Accountability buddy paired',
      left(coalesce(v_me_name, 'Friend'), 60) || ' accepted your invite.',
      '/profile'
    ),
    (
      v_me,
      'buddy_paired',
      'Accountability buddy paired',
      'You are now paired with ' || left(coalesce(v_creator_name, 'Friend'), 60) || '.',
      '/profile'
    );
end;
$$;

revoke all on function public.accept_buddy_invite(text) from public, anon;
grant execute on function public.accept_buddy_invite(text) to authenticated;

-- Notify the buddy when a new daily cheer is sent (idempotent per day).
create or replace function public.send_buddy_cheer(p_today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_pair record;
  v_other uuid;
  v_me_name text;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  select p.id, p.user_a, p.user_b into v_pair
    from public.buddy_pairs p
   where p.user_a = v_me or p.user_b = v_me
   limit 1;

  if v_pair is null then
    raise exception 'You do not have a buddy paired right now.' using errcode = 'P0001';
  end if;

  insert into public.buddy_cheers (pair_id, sender_id, day_key)
  values (v_pair.id, v_me, p_today)
  on conflict (pair_id, sender_id, day_key) do nothing;

  if found then
    v_other := case when v_pair.user_a = v_me then v_pair.user_b else v_pair.user_a end;
    select coalesce(pr.display_name, 'Your buddy') into v_me_name
      from public.profiles pr where pr.id = v_me;

    insert into public.notifications (user_id, kind, title, body, href)
    values (
      v_other,
      'buddy_cheered',
      left(coalesce(v_me_name, 'Your buddy'), 60) || ' sent you a cheer',
      'Keep going with your tiny steps today.',
      '/'
    );
  end if;
end;
$$;

revoke all on function public.send_buddy_cheer(date) from public, anon;
grant execute on function public.send_buddy_cheer(date) to authenticated;
