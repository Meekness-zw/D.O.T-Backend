-- Merge "Three By Jo - Chisi Walk" and "Three By Jo - Westgate" into one store
-- with two branches. Run AFTER 2026-12-01-store-branches.sql.
--
--  - Chisi Walk stays the main store (its menu, wallet, reviews and order
--    history), renamed "Three By Jo", main branch "Chisi Walk".
--  - Westgate becomes a branch of it, at the Westgate store's address, with its
--    hours, open/closed switch and delivery distance.
--  - The old Westgate store is switched off (is_active = false), so customers
--    no longer see it twice. Nothing is deleted: its past orders, products and
--    wallet stay as they are, and it can be switched back on in the admin
--    dashboard if needed.
--
-- Safe to run twice: it stops if Westgate is already a branch.

do $$
declare
  main_id uuid;
  west record;
begin
  select id into main_id from public.stores where store_name ilike 'Three By Jo - Chisi Walk' limit 1;
  select * into west from public.stores where store_name ilike 'Three By Jo - Westgate' limit 1;

  if main_id is null then
    raise notice 'Nothing to merge: no store named "Three By Jo - Chisi Walk" (already merged?)';
    return;
  end if;
  if west.id is null then
    raise exception 'No store named "Three By Jo - Westgate" found';
  end if;
  if exists (select 1 from public.store_branches where store_id = main_id and name ilike 'Westgate') then
    raise notice 'Westgate is already a branch of Three By Jo';
    return;
  end if;

  insert into public.store_branches
    (store_id, name, address_line1, city, latitude, longitude, phone, is_open, operating_hours, delivery_radius_km)
  values
    (main_id, 'Westgate', coalesce(nullif(west.address_line1, ''), 'Westgate'), west.city,
     west.latitude, west.longitude, west.phone, coalesce(west.is_open, true), west.operating_hours, west.delivery_radius_km);

  update public.stores
     set store_name = 'Three By Jo', main_branch_name = 'Chisi Walk'
   where id = main_id;

  update public.stores set is_active = false where id = west.id;

  raise notice 'Merged: Three By Jo now has branches Chisi Walk (main) and Westgate';
end $$;
