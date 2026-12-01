-- Store branches: one store (one menu, one login, one wallet) with several
-- locations. A customer's order goes to the nearest branch that is open and
-- delivers to their address (see src/storeBranches.js).
--
-- The store's own address is its main location; rows here are its other
-- branches. A store with no rows here works exactly as before.

create table if not exists public.store_branches (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  address_line1 text not null,
  city text,
  latitude double precision not null,
  longitude double precision not null,
  phone text,
  is_open boolean not null default true,
  is_active boolean not null default true,
  -- null = same hours as the main store
  operating_hours jsonb,
  -- null = same delivery distance as the main store
  delivery_radius_km numeric,
  -- Where this branch's money is paid (null = the store's own payout account).
  -- method: 'mobile_money' or 'bank'; provider: e.g. ecocash, or the bank's name;
  -- provider_code: the bank branch (banks only).
  payout_method_type text,
  payout_provider text,
  payout_provider_code text,
  payout_account_number text,
  payout_account_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- For databases where the table was created before the payout columns.
alter table public.store_branches add column if not exists payout_method_type text;
alter table public.store_branches add column if not exists payout_provider text;
alter table public.store_branches add column if not exists payout_provider_code text;
alter table public.store_branches add column if not exists payout_account_number text;
alter table public.store_branches add column if not exists payout_account_name text;

create index if not exists store_branches_store_id_idx on public.store_branches(store_id);

alter table public.store_branches enable row level security;

-- The main location's own branch name, e.g. "Chisi Walk" (shown on orders).
alter table public.stores add column if not exists main_branch_name text;

-- Which branch an order went to. null = the main location.
alter table public.orders add column if not exists branch_id uuid references public.store_branches(id) on delete set null;
alter table public.orders add column if not exists branch_name text;

create index if not exists orders_branch_id_idx on public.orders(branch_id);

-- A withdrawal paid to one branch's own account (null = the store's account).
alter table public.withdrawal_requests add column if not exists branch_id uuid references public.store_branches(id) on delete set null;
