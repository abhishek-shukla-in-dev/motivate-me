-- Motivate Me: opt-in 1:1 accountability buddy.
--
-- Two friends pair via a short-lived invite code. Buddies see only each other's
-- display name, whether a step was finished today, active days in the last 7,
-- and a one-tap daily cheer. Never emails, goals, step text or notes.

create table public.buddy_invites (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.buddy_invites enable row level security;

create policy buddy_invites_select_own on public.buddy_invites
  for select to authenticated using (user_id = auth.uid());

grant select on public.buddy_invites to authenticated;

create table public.buddy_pairs (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b)
);

create unique index buddy_pairs_user_a_uidx on public.buddy_pairs (user_a);
create unique index buddy_pairs_user_b_uidx on public.buddy_pairs (user_b);

-- Strict 1:1 guard: prevents a user from appearing as user_a in one pair and user_b in another.
create or replace function public.enforce_strict_buddy_pair()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.buddy_pairs
     where user_a in (new.user_a, new.user_b)
        or user_b in (new.user_a, new.user_b)
  ) then
    raise exception 'One of you already has a buddy paired.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_strict_buddy_pair() from public, anon;

create trigger buddy_pairs_strict_1to1
  before insert on public.buddy_pairs
  for each row execute function public.enforce_strict_buddy_pair();

alter table public.buddy_pairs enable row level security;

create policy buddy_pairs_select_own on public.buddy_pairs
  for select to authenticated using (user_a = auth.uid() or user_b = auth.uid());

grant select on public.buddy_pairs to authenticated;

create table public.buddy_cheers (
  id uuid primary key default gen_random_uuid(),
  pair_id uuid not null references public.buddy_pairs (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  day_key date not null,
  created_at timestamptz not null default now(),
  unique (pair_id, sender_id, day_key)
);

create index buddy_cheers_pair_day_idx on public.buddy_cheers (pair_id, day_key);

alter table public.buddy_cheers enable row level security;

create policy buddy_cheers_select_own on public.buddy_cheers
  for select to authenticated
  using (
    exists (
      select 1 from public.buddy_pairs p
       where p.id = pair_id and (p.user_a = auth.uid() or p.user_b = auth.uid())
    )
  );

grant select on public.buddy_cheers to authenticated;

create or replace function public.create_buddy_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_code text;
  v_expires timestamptz := now() + interval '48 hours';
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.buddy_pairs where user_a = v_me or user_b = v_me) then
    raise exception 'You already have an accountability buddy. Unpair first to invite someone new.'
      using errcode = 'P0001';
  end if;

  delete from public.buddy_invites where user_id = v_me;

  loop
    v_code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.buddy_invites where buddy_invites.code = v_code);
  end loop;

  insert into public.buddy_invites (code, user_id, expires_at)
  values (v_code, v_me, v_expires);

  return query select v_code, v_expires;
end;
$$;

revoke all on function public.create_buddy_invite() from public, anon;
grant execute on function public.create_buddy_invite() to authenticated;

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
end;
$$;

revoke all on function public.accept_buddy_invite(text) from public, anon;
grant execute on function public.accept_buddy_invite(text) to authenticated;

create or replace function public.get_my_buddy(p_today date)
returns table (
  buddy_name text,
  done_today boolean,
  active_days_last_7 int,
  cheered_by_me_today boolean,
  cheered_me_today boolean,
  paired_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_pair record;
  v_other uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  select p.id, p.user_a, p.user_b, p.created_at into v_pair
    from public.buddy_pairs p
   where p.user_a = v_me or p.user_b = v_me
   limit 1;

  if v_pair is null then
    return;
  end if;

  v_other := case when v_pair.user_a = v_me then v_pair.user_b else v_pair.user_a end;

  return query
  select
    coalesce((select pr.display_name from public.profiles pr where pr.id = v_other), 'Friend'),
    exists (
      select 1 from public.tiny_steps s
       where s.user_id = v_other and s.completed_at is not null and s.scheduled_for = p_today
    ),
    (
      select count(distinct s.scheduled_for)::int
        from public.tiny_steps s
       where s.user_id = v_other
         and s.completed_at is not null
         and s.scheduled_for between (p_today - 6) and p_today
    ),
    exists (
      select 1 from public.buddy_cheers c
       where c.pair_id = v_pair.id and c.sender_id = v_me and c.day_key = p_today
    ),
    exists (
      select 1 from public.buddy_cheers c
       where c.pair_id = v_pair.id and c.sender_id = v_other and c.day_key = p_today
    ),
    v_pair.created_at;
end;
$$;

revoke all on function public.get_my_buddy(date) from public, anon;
grant execute on function public.get_my_buddy(date) to authenticated;

create or replace function public.send_buddy_cheer(p_today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_pair_id uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  select p.id into v_pair_id
    from public.buddy_pairs p
   where p.user_a = v_me or p.user_b = v_me
   limit 1;

  if v_pair_id is null then
    raise exception 'You do not have a buddy paired right now.' using errcode = 'P0001';
  end if;

  insert into public.buddy_cheers (pair_id, sender_id, day_key)
  values (v_pair_id, v_me, p_today)
  on conflict (pair_id, sender_id, day_key) do nothing;
end;
$$;

revoke all on function public.send_buddy_cheer(date) from public, anon;
grant execute on function public.send_buddy_cheer(date) to authenticated;

create or replace function public.unpair_buddy()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = 'P0002';
  end if;

  delete from public.buddy_pairs where user_a = v_me or user_b = v_me;
end;
$$;

revoke all on function public.unpair_buddy() from public, anon;
grant execute on function public.unpair_buddy() to authenticated;
