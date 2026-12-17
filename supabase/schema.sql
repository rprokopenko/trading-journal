-- Ledger — trading journal schema.
-- Run once in Supabase: SQL Editor → New query → paste → Run.

create table if not exists public.trades (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol        text not null default '',
  opened_at     date,
  closed_at     date,
  direction     text not null default 'long' check (direction in ('long', 'short')),
  result        text not null default 'take'
                check (result in ('take', 'loss', 'breakeven', 'missed')),
  potential_rr  numeric,
  rr            numeric,
  move_types    text[] not null default '{}',
  setups        text[] not null default '{}',
  notes         text not null default '',
  screenshots   text[] not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists trades_user_opened_idx on public.trades (user_id, opened_at);

-- New Supabase projects may not expose new tables to the API by default.
-- Signed-in users get table access here; RLS below still limits them to their own rows.
grant select, insert, update, delete on public.trades to authenticated;
revoke all on public.trades from anon;

-- Row Level Security: every user sees and changes only their own rows.
alter table public.trades enable row level security;

drop policy if exists "trades: owner select" on public.trades;
drop policy if exists "trades: owner insert" on public.trades;
drop policy if exists "trades: owner update" on public.trades;
drop policy if exists "trades: owner delete" on public.trades;

create policy "trades: owner select" on public.trades for select using (auth.uid() = user_id);
create policy "trades: owner insert" on public.trades for insert with check (auth.uid() = user_id);
create policy "trades: owner update" on public.trades for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "trades: owner delete" on public.trades for delete using (auth.uid() = user_id);

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists trades_touch on public.trades;
create trigger trades_touch before update on public.trades
  for each row execute function public.touch_updated_at();

-- Private bucket for chart screenshots. Files live under "<user_id>/...".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "screenshots: owner read" on storage.objects;
drop policy if exists "screenshots: owner write" on storage.objects;
drop policy if exists "screenshots: owner delete" on storage.objects;

create policy "screenshots: owner read" on storage.objects for select
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "screenshots: owner write" on storage.objects for insert
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "screenshots: owner delete" on storage.objects for delete
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
