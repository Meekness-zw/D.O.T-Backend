-- One row per paid order: has the DOT team's "new order" alert reached every
-- team phone? The backend retries until it has (src/teamOrderAlert.js).
create table if not exists public.team_order_alerts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  order_number text,
  store_name text,
  amount numeric,
  -- pending: still sending/retrying; sent: every phone; covered: part of
  -- another order's alert (or older than this table); expired: gave up.
  status text not null default 'pending',
  attempts int not null default 0,
  sent_tokens text[] not null default '{}',
  last_error text,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists team_order_alerts_due_idx
  on public.team_order_alerts(next_attempt_at) where status = 'pending';

alter table public.team_order_alerts enable row level security;

-- Orders already paid before this ran must not alert again.
insert into public.team_order_alerts (order_id, status)
select id, 'covered' from public.orders where payment_status = 'paid'
on conflict (order_id) do nothing;
