-- Rode uma vez no Supabase: SQL Editor > New query > cole e clique em Run.
-- Cada pessoa só enxerga e altera as próprias linhas.
create table if not exists public.user_data (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,          -- 'config' ou 'm-AAAA-MM' (lançamentos do mês)
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.user_data enable row level security;

drop policy if exists "dono le e escreve" on public.user_data;
create policy "dono le e escreve" on public.user_data
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
