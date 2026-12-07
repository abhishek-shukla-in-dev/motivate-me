-- Motivate Me: announcements from the app owner.
--
-- One short message shown in a banner to signed-in users while it is live.
-- Each person can dismiss it (kept in their own browser). The owner can end it early.

create table public.announcements (
  id bigint generated always as identity primary key,
  body text not null check (char_length(body) between 1 and 280),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);

alter table public.announcements enable row level security;
-- Everyone signed in reads only the live ones. Only owner functions write.
create policy announcements_read_live on public.announcements
  for select to authenticated
  using (starts_at <= now() and (ends_at is null or ends_at > now()));

revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to authenticated;

create or replace function public.owner_create_announcement(p_body text, p_ends_at timestamptz)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_id bigint;
begin
  perform public.assert_owner();
  if char_length(v_body) not between 1 and 280 then
    raise exception 'Announcements must be 1 to 280 characters.' using errcode = '22023';
  end if;
  if p_ends_at is not null and p_ends_at <= now() then
    raise exception 'The end time must be in the future.' using errcode = '22023';
  end if;

  insert into public.announcements (body, ends_at)
  values (v_body, p_ends_at)
  returning id into v_id;

  perform public.log_admin_action('announcement_create', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

create or replace function public.owner_end_announcement(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  update public.announcements
     set ends_at = now()
   where id = p_id
     and (ends_at is null or ends_at > now());
  if not found then
    raise exception 'That announcement is not live.' using errcode = 'P0002';
  end if;
  perform public.log_admin_action('announcement_end', p_id::text, '{}'::jsonb);
end;
$$;

-- Owner's list: recent announcements, live or not.
create or replace function public.owner_announcements()
returns table (announcement_id bigint, body text, starts_at timestamptz, ends_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_owner();
  return query
    select a.id, a.body, a.starts_at, a.ends_at
      from public.announcements a
     order by a.created_at desc
     limit 20;
end;
$$;

revoke execute on function public.owner_create_announcement(text, timestamptz) from public, anon;
revoke execute on function public.owner_end_announcement(bigint) from public, anon;
revoke execute on function public.owner_announcements() from public, anon;
grant execute on function public.owner_create_announcement(text, timestamptz) to authenticated;
grant execute on function public.owner_end_announcement(bigint) to authenticated;
grant execute on function public.owner_announcements() to authenticated;

-- Defense in depth: the owner-only settings and audit tables take no direct writes from clients.
-- RLS already blocks these; the revokes make the rule visible in the grants too.
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
revoke all on public.app_owners from anon, authenticated;
