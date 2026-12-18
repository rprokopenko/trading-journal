-- Ledger — trading journal schema.
-- Run once in Supabase: SQL Editor → New query → paste → Run.

create table if not exists public.trades (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol        text not null default '',
  opened_at     date,
  closed_at     date,
  direction     text check (direction in ('long', 'short')), -- null = not recorded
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

-- Direction is optional (older installs had it required, defaulting to long).
alter table public.trades alter column direction drop not null;
alter table public.trades alter column direction drop default;

-- Strategies: every trade belongs to one. The (id, user_id) key lets trades
-- reference only strategies of the same user.
create table if not exists public.strategies (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 60),
  created_at  timestamptz not null default now(),
  unique (id, user_id)
);
create unique index if not exists strategies_user_name_idx on public.strategies (user_id, lower(name));

-- Per-strategy settings: account size, risk per trade, prop challenge rules (see src/lib/money.ts).
alter table public.strategies add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.strategies drop constraint if exists strategies_settings_ok;
alter table public.strategies add constraint strategies_settings_ok
  check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 4096);

alter table public.trades add column if not exists strategy_id uuid;

-- Trades saved before strategies existed go into a "Main" strategy of their owner.
insert into public.strategies (user_id, name)
select distinct t.user_id, 'Main' from public.trades t
where t.strategy_id is null
  and not exists (select 1 from public.strategies s where s.user_id = t.user_id);
update public.trades t
set strategy_id = (select s.id from public.strategies s where s.user_id = t.user_id order by s.created_at limit 1)
where t.strategy_id is null;

alter table public.trades alter column strategy_id set not null;
alter table public.trades drop constraint if exists trades_strategy_fk;
alter table public.trades add constraint trades_strategy_fk
  foreign key (strategy_id, user_id) references public.strategies (id, user_id) on delete cascade;
create index if not exists trades_strategy_idx on public.trades (strategy_id);

-- At most 50 strategies per account.
create or replace function public.strategies_quota() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.strategies where user_id = new.user_id) >= 50 then
    raise exception 'Strategy limit reached (50 per account)';
  end if;
  return new;
end $$;
drop trigger if exists strategies_quota on public.strategies;
create trigger strategies_quota before insert on public.strategies
  for each row execute function public.strategies_quota();

grant select, insert, update, delete on public.strategies to authenticated;
revoke all on public.strategies from anon;
alter table public.strategies enable row level security;
drop policy if exists "strategies: owner select" on public.strategies;
drop policy if exists "strategies: owner insert" on public.strategies;
drop policy if exists "strategies: owner update" on public.strategies;
drop policy if exists "strategies: owner delete" on public.strategies;
create policy "strategies: owner select" on public.strategies for select using (auth.uid() = user_id);
create policy "strategies: owner insert" on public.strategies for insert with check (auth.uid() = user_id);
create policy "strategies: owner update" on public.strategies for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "strategies: owner delete" on public.strategies for delete using (auth.uid() = user_id);

-- Sanity limits, enforced by the database so they hold even for requests that skip the app.
create or replace function public.tags_ok(tags text[], max_len int) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(length(t) between 1 and max_len), true) from unnest(tags) as t
$$;

alter table public.trades drop constraint if exists trades_limits;
alter table public.trades add constraint trades_limits check (
  length(symbol) <= 32
  and length(notes) <= 20000
  and cardinality(setups) <= 30 and public.tags_ok(setups, 80)
  and cardinality(move_types) <= 10 and public.tags_ok(move_types, 40)
  and cardinality(screenshots) <= 30 and public.tags_ok(screenshots, 200)
  and (potential_rr is null or potential_rr between -1000 and 1000)
  and (rr is null or rr between -1000 and 1000)
  and (opened_at is null or opened_at between date '1990-01-01' and date '2100-01-01')
  and (closed_at is null or closed_at between date '1990-01-01' and date '2100-01-01')
);

-- At most 10 000 trades per account.
create or replace function public.trades_quota() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.trades where user_id = new.user_id) >= 10000 then
    raise exception 'Trade limit reached (10 000 per account)';
  end if;
  return new;
end $$;

drop trigger if exists trades_quota on public.trades;
create trigger trades_quota before insert on public.trades
  for each row execute function public.trades_quota();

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
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "screenshots: owner read" on storage.objects;
drop policy if exists "screenshots: owner write" on storage.objects;
drop policy if exists "screenshots: owner delete" on storage.objects;

create policy "screenshots: owner read" on storage.objects for select
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
-- Uploads only into your own folder, at most 3 000 files per account.
create policy "screenshots: owner write" on storage.objects for insert
  with check (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (select count(*) from storage.objects o
         where o.bucket_id = 'screenshots' and (storage.foldername(o.name))[1] = auth.uid()::text) < 3000
  );
create policy "screenshots: owner delete" on storage.objects for delete
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- Keep-alive: free Supabase projects pause after 7 idle days. A scheduled GitHub
-- Action calls this every 3 days. It touches no user data.
create or replace function public.ping() returns text
language sql stable set search_path = '' as $$ select 'pong' $$;
grant execute on function public.ping() to anon;
