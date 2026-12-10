-- Default new users' profile display_name to their email address (clipped to 40 chars)
-- instead of 'Friend', and backfill existing 'Friend' profiles from auth.users.email.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := coalesce(nullif(left(trim(coalesce(new.email, '')), 40), ''), 'Friend');
begin
  insert into public.profiles (id, display_name)
  values (new.id, v_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon;

update public.profiles p
   set display_name = left(trim(u.email), 40)
  from auth.users u
 where p.id = u.id
   and p.display_name = 'Friend'
   and u.email is not null
   and trim(u.email) <> '';
