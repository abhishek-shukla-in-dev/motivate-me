-- Per-user starred wall notes, shown alongside favorite boosts in Favorites.
create table public.note_favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  note_id uuid not null references public.cheer_notes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, note_id)
);

alter table public.note_favorites enable row level security;

create policy note_favorites_select_own on public.note_favorites
  for select using (user_id = auth.uid());

create policy note_favorites_insert_own on public.note_favorites
  for insert with check (user_id = auth.uid());

create policy note_favorites_delete_own on public.note_favorites
  for delete using (user_id = auth.uid());
