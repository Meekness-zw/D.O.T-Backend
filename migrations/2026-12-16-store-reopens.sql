-- "Close until next opening time": when the store's switch goes back on by
-- itself (src/storeReopen.js). No row: the store stays closed until someone
-- opens it.
create table if not exists public.store_reopens (
  store_id uuid primary key references public.stores(id) on delete cascade,
  reopen_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.store_reopens enable row level security;
