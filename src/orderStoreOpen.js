/**
 * Is the store (or branch) an unpaid order is for open right now?
 *
 * Checkout refuses orders for closed stores, but an order is created before it
 * is paid, and the customer can come back to pay it later (order history →
 * complete payment). Without a second check, an order made last night could
 * be paid this morning and land at a store that has not opened yet. So:
 *   - starting a payment re-checks (server.js: refuseIfStoreClosed), and
 *   - a payment that confirms re-checks (paymentService.js), with a short
 *     grace for a payment started while open that finished just after closing.
 */
import { getStoreOrderEligibility } from './storeHours.js';
import { refreshPlatformClosure } from './platformSettings.js';
import { loadBranchesByStore, branchLocations } from './storeBranches.js';

/** A payment started while the store was open may finish this long after closing. */
export const CLOSING_GRACE_MS = 20 * 60 * 1000;

const ORDER_COLS = 'id, order_number, store_id, branch_id, group_id, status, payment_method, discount_code';

async function loadOrders(supabase, orderId) {
  let { data: order, error } = await supabase.from('orders').select(ORDER_COLS).eq('id', orderId).maybeSingle();
  if (error && /branch_id/.test(error.message || '')) {
    ({ data: order, error } = await supabase
      .from('orders')
      .select(ORDER_COLS.replace(' branch_id,', ''))
      .eq('id', orderId)
      .maybeSingle());
  }
  if (error || !order) return [];
  if (!order.group_id) return [order];
  const { data: group } = await supabase
    .from('orders')
    .select(ORDER_COLS)
    .eq('group_id', order.group_id)
    .neq('status', 'cancelled');
  return group?.length ? group : [order];
}

/** Whether one order's store/branch takes orders at `at`. */
async function locationEligibility(supabase, order, at) {
  const { data: store } = await supabase
    .from('stores')
    .select('id, store_name, is_active, is_open, operating_hours, address_line1, city, latitude, longitude, delivery_radius_km')
    .eq('id', order.store_id)
    .maybeSingle();
  if (!store) return { accepting: true, storeName: null };
  let location = { is_open: store.is_open, operating_hours: store.operating_hours };
  if (order.branch_id) {
    const branches = (await loadBranchesByStore(supabase, [store.id])).get(store.id) || [];
    const branch = branchLocations(store, branches).find((l) => l.branch_id === order.branch_id);
    if (branch) location = branch;
  }
  const eligibility = getStoreOrderEligibility(
    { is_active: store.is_active, is_open: location.is_open, operating_hours: location.operating_hours },
    at,
  );
  return { ...eligibility, storeName: store.store_name };
}

/**
 * The order (and its partner-store order, if any) and the first of their
 * stores that is closed at `at`, or closed: null when all are open.
 */
export async function checkOrderStoresOpen(supabase, orderId, at = new Date()) {
  await refreshPlatformClosure().catch(() => {});
  const orders = await loadOrders(supabase, orderId);
  for (const order of orders) {
    const el = await locationEligibility(supabase, order, at);
    if (!el.accepting) return { closed: { ...el, orderId: order.id }, orders };
  }
  return { closed: null, orders };
}

/** What the customer is told when an unpaid order is cancelled for this. */
// Fixed text, so the app can show it in the customer's language.
export function storeClosedMessage() {
  return 'This store is closed right now, so this unpaid order was cancelled. You have not been charged. Please order again when the store is open.';
}

/**
 * A payment just confirmed: should it be turned back because the store is
 * closed? Not when the customer started paying while it was open and the
 * hours ran out in the last few minutes.
 */
export async function paidWhileStoreClosed(supabase, orderId, paymentStartedAt, now = new Date()) {
  const { closed, orders } = await checkOrderStoresOpen(supabase, orderId, now);
  if (!closed) return { closed: null, orders };
  const started = paymentStartedAt ? new Date(paymentStartedAt) : null;
  const recent = started && !Number.isNaN(started.getTime()) && now - started <= CLOSING_GRACE_MS;
  if (closed.reason === 'outside_hours' && recent) {
    const atStart = await checkOrderStoresOpen(supabase, orderId, started);
    if (!atStart.closed) return { closed: null, orders };
  }
  return { closed, orders };
}
