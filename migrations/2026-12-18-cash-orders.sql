-- Cash on delivery. The customer pays the rider in cash at the door; DOT pays
-- the store for the food up front so it can start preparing, and is paid
-- back when the rider hands the cash in. The admin "Cash orders" page records
-- both steps. ('cash' is already allowed by orders_payment_method_check.)
alter table public.orders
  add column if not exists cash_store_paid_at timestamptz,
  add column if not exists cash_store_paid_by text,
  add column if not exists cash_settled_at timestamptz,
  add column if not exists cash_settled_by text;

create index if not exists orders_cash_idx
  on public.orders (created_at desc)
  where payment_method = 'cash';
