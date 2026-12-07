-- Motivate Me: boosts and challenges become editable by the app owner.
--
-- Retire, don't delete: a boost or challenge with active = false stops being
-- offered, but existing favorites and running challenges keep working.
--
-- A challenge's length and XP are copied into each enrollment when it starts.
-- Editing a challenge later never changes a run someone already began.

alter table public.boosts add column active boolean not null default true;
alter table public.challenges add column active boolean not null default true;

alter table public.challenge_enrollments
  add column duration_days integer,
  add column xp_reward integer;

update public.challenge_enrollments e
   set duration_days = c.duration_days,
       xp_reward = c.xp_reward
  from public.challenges c
 where c.id = e.challenge_id;

alter table public.challenge_enrollments
  alter column duration_days set not null,
  alter column xp_reward set not null;
alter table public.challenge_enrollments
  add constraint challenge_enrollments_duration_check check (duration_days > 0),
  add constraint challenge_enrollments_xp_check check (xp_reward >= 0);

-- Whatever the client sends, the terms come from the challenge at the moment of enrolling.
-- A retired challenge cannot be started.
create or replace function public.snapshot_challenge_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_challenge public.challenges%rowtype;
begin
  select * into v_challenge from public.challenges where id = new.challenge_id;
  if not found or not v_challenge.active then
    raise exception 'That challenge is not available.' using errcode = 'P0002';
  end if;
  new.duration_days := v_challenge.duration_days;
  new.xp_reward := v_challenge.xp_reward;
  return new;
end;
$$;

create trigger challenge_enrollments_snapshot
  before insert on public.challenge_enrollments
  for each row execute function public.snapshot_challenge_terms();

-- Reads: the app lists only active boosts and challenges. The owner's page reads everything.
-- The policies already allow every signed-in user to read both tables.

create or replace function public.owner_save_boost(
  p_id text,
  p_text text,
  p_author text,
  p_tags text[],
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
  v_author text := btrim(coalesce(p_author, ''));
begin
  perform public.assert_owner();
  if coalesce(p_id, '') !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    raise exception 'Ids use lowercase letters, numbers and dashes (2 to 40 characters).' using errcode = '22023';
  end if;
  if char_length(v_text) not between 1 and 280 then
    raise exception 'Boost text must be 1 to 280 characters.' using errcode = '22023';
  end if;
  if char_length(v_author) not between 1 and 40 then
    raise exception 'Author must be 1 to 40 characters.' using errcode = '22023';
  end if;
  if coalesce(array_length(p_tags, 1), 0) > 5 then
    raise exception 'Use up to 5 tags.' using errcode = '22023';
  end if;

  insert into public.boosts (id, text, author, tags, active)
  values (p_id, v_text, v_author, coalesce(p_tags, '{}'), coalesce(p_active, true))
  on conflict (id) do update
    set text = excluded.text,
        author = excluded.author,
        tags = excluded.tags,
        active = excluded.active;

  perform public.log_admin_action('boost_save', p_id, jsonb_build_object('active', coalesce(p_active, true)));
end;
$$;

create or replace function public.owner_save_challenge(
  p_id text,
  p_title text,
  p_description text,
  p_duration_days integer,
  p_xp_reward integer,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := btrim(coalesce(p_description, ''));
begin
  perform public.assert_owner();
  if coalesce(p_id, '') !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    raise exception 'Ids use lowercase letters, numbers and dashes (2 to 40 characters).' using errcode = '22023';
  end if;
  if char_length(v_title) not between 1 and 80 then
    raise exception 'Titles must be 1 to 80 characters.' using errcode = '22023';
  end if;
  if char_length(v_description) not between 1 and 280 then
    raise exception 'Descriptions must be 1 to 280 characters.' using errcode = '22023';
  end if;
  if p_duration_days is null or p_duration_days not between 1 and 60 then
    raise exception 'Length must be 1 to 60 days.' using errcode = '22023';
  end if;
  if p_xp_reward is null or p_xp_reward not between 0 and 1000 then
    raise exception 'XP reward must be 0 to 1000.' using errcode = '22023';
  end if;

  insert into public.challenges (id, title, description, duration_days, xp_reward, active)
  values (p_id, v_title, v_description, p_duration_days, p_xp_reward, coalesce(p_active, true))
  on conflict (id) do update
    set title = excluded.title,
        description = excluded.description,
        duration_days = excluded.duration_days,
        xp_reward = excluded.xp_reward,
        active = excluded.active;

  perform public.log_admin_action('challenge_save', p_id, jsonb_build_object('active', coalesce(p_active, true)));
end;
$$;

create or replace function public.owner_set_boost_active(p_id text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  update public.boosts set active = p_active where id = p_id;
  if not found then
    raise exception 'That boost does not exist.' using errcode = 'P0002';
  end if;
  perform public.log_admin_action('boost_active', p_id, jsonb_build_object('active', p_active));
end;
$$;

create or replace function public.owner_set_challenge_active(p_id text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  update public.challenges set active = p_active where id = p_id;
  if not found then
    raise exception 'That challenge does not exist.' using errcode = 'P0002';
  end if;
  perform public.log_admin_action('challenge_active', p_id, jsonb_build_object('active', p_active));
end;
$$;

revoke execute on function public.owner_save_boost(text, text, text, text[], boolean) from public, anon;
revoke execute on function public.owner_save_challenge(text, text, text, integer, integer, boolean) from public, anon;
revoke execute on function public.owner_set_boost_active(text, boolean) from public, anon;
revoke execute on function public.owner_set_challenge_active(text, boolean) from public, anon;
grant execute on function public.owner_save_boost(text, text, text, text[], boolean) to authenticated;
grant execute on function public.owner_save_challenge(text, text, text, integer, integer, boolean) to authenticated;
grant execute on function public.owner_set_boost_active(text, boolean) to authenticated;
grant execute on function public.owner_set_challenge_active(text, boolean) to authenticated;
