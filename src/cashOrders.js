/**
 * Cash on delivery, from DOT's side. For each cash order:
 *   1. DOT pays the store for the food (storeAmount) so it can start.
 *   2. The rider collects the customer's total (cashToCollect) at the door.
 *   3. The rider hands the cash to DOT: the order is settled (and marked paid).
 * The admin "Cash orders" page records steps 1 and 3.
 */
import { storeOrderAmount } from './orderPaymentSplit.js';

const COLS = `id, order_number, created_at, status, payment_status, payment_method,
  subtotal, total_amount, group_id, courier_id, customer_id, actual_delivery_time,
  cash_store_paid_at, cash_store_paid_by, cash_settled_at, cash_settled_by,
  stores ( id, store_name )`;

const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Where a cash order stands, for DOT. */
export function cashStage(o) {
  if (o.cash_settled_at) return 'settled';
  if (o.status === 'cancelled' || o.status === 'refunded') return o.cash_store_paid_at ? 'cancelled_store_paid' : 'cancelled';
  if (!o.cash_store_paid_at) return 'pay_store';
  if (o.status === 'delivered') return 'collect_cash';
  return 'in_progress';
}

export function cashOrderRow(o, names = {}) {
  return {
    id: o.id,
    order_number: o.order_number,
    created_at: o.created_at,
    status: o.status,
    group_id: o.group_id || null,
    store_name: o.stores?.store_name || null,
    customer_name: names[o.customer_id] || null,
    courier_name: names[o.courier_id] || null,
    store_amount: money(storeOrderAmount(o.subtotal)),
    cash_to_collect: money(o.total_amount),
    delivered_at: o.actual_delivery_time || null,
    store_paid_at: o.cash_store_paid_at || null,
    store_paid_by: o.cash_store_paid_by || null,
    settled_at: o.cash_settled_at || null,
    settled_by: o.cash_settled_by || null,
    stage: cashStage(o),
  };
}

async function namesFor(supabase, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await supabase.from('user_profiles').select('id, full_name, phone').in('id', unique);
  return Object.fromEntries((data || []).map((p) => [p.id, p.full_name || p.phone || null]));
}

const OPEN_STAGES = new Set(['pay_store', 'in_progress', 'collect_cash', 'cancelled_store_paid']);

export async function listCashOrders(supabase, { show = 'open', limit = 300 } = {}) {
  let query = supabase
    .from('orders')
    .select(COLS)
    .eq('payment_method', 'cash')
    .order('created_at', { ascending: false })
    .limit(Math.min(Number(limit) || 300, 1000));
  if (show === 'open') query = query.is('cash_settled_at', null);
  const { data, error } = await query;
  if (error) {
    const e = new Error(/cash_store_paid_at|cash_settled_at/.test(error.message || '')
      ? 'Run the cash orders migration (2026-12-18-cash-orders.sql) in Supabase first.'
      : error.message || 'Failed to load cash orders');
    e.status = 500;
    throw e;
  }
  const rows = data || [];
  const names = await namesFor(supabase, rows.flatMap((o) => [o.customer_id, o.courier_id]));
  let orders = rows.map((o) => cashOrderRow(o, names));
  if (show === 'open') orders = orders.filter((o) => OPEN_STAGES.has(o.stage));

  const totals = { store_unpaid: 0, cash_outstanding: 0, store_paid_not_settled: 0 };
  for (const o of orders) {
    if (o.stage === 'pay_store') totals.store_unpaid += o.store_amount;
    if (o.stage === 'collect_cash') totals.cash_outstanding += o.cash_to_collect;
    if (o.store_paid_at && !o.settled_at) totals.store_paid_not_settled += o.store_amount;
  }
  for (const k of Object.keys(totals)) totals[k] = money(totals[k]);
  return { orders, totals };
}

/**
 * step 'store_paid': DOT has paid the store. step 'settled': DOT has the
 * rider's cash (only once delivered). undo: clear that step again.
 */
export async function updateCashOrder(supabase, orderId, { step, undo = false, by = null } = {}) {
  const { data: order, error } = await supabase.from('orders').select(COLS).eq('id', orderId).maybeSingle();
  if (error) throw new Error(error.message || 'Failed to load order');
  if (!order || order.payment_method !== 'cash') {
    const e = new Error('Cash order not found'); e.status = 404; throw e;
  }
  const now = new Date().toISOString();
  let fields;
  if (step === 'store_paid') {
    if (undo && order.cash_settled_at) {
      const e = new Error('Undo "settled" first.'); e.status = 400; throw e;
    }
    fields = undo
      ? { cash_store_paid_at: null, cash_store_paid_by: null }
      : { cash_store_paid_at: order.cash_store_paid_at || now, cash_store_paid_by: order.cash_store_paid_by || by };
  } else if (step === 'settled') {
    if (!undo && order.status !== 'delivered') {
      const e = new Error('Only a delivered order can be settled: the rider has not collected the cash yet.');
      e.status = 400; throw e;
    }
    fields = undo
      ? { cash_settled_at: null, cash_settled_by: null, payment_status: 'pending' }
      // DOT now has the customer's money: the order counts as paid.
      : { cash_settled_at: order.cash_settled_at || now, cash_settled_by: order.cash_settled_by || by, payment_status: 'paid' };
  } else {
    const e = new Error('step must be store_paid or settled'); e.status = 400; throw e;
  }
  const { data: updated, error: updateError } = await supabase
    .from('orders')
    .update(fields)
    .eq('id', orderId)
    .select(COLS)
    .maybeSingle();
  if (updateError) throw new Error(updateError.message || 'Failed to update order');
  const names = await namesFor(supabase, [updated.customer_id, updated.courier_id]);
  return cashOrderRow(updated, names);
}

export function registerCashOrderRoutes(app, requireAdmin, getSupabase) {
  app.get('/admin/cash-orders', requireAdmin, async (req, res) => {
    try {
      const show = req.query.show === 'all' ? 'all' : 'open';
      return res.json(await listCashOrders(getSupabase(), { show }));
    } catch (error) {
      return res.status(error.status || 500).json({ error: error.message || 'Failed to load cash orders' });
    }
  });

  app.post('/admin/cash-orders/:id', requireAdmin, async (req, res) => {
    try {
      const { step, undo } = req.body || {};
      const order = await updateCashOrder(getSupabase(), req.params.id, {
        step,
        undo: !!undo,
        by: req.dashboardRole || 'admin',
      });
      return res.json({ order });
    } catch (error) {
      return res.status(error.status || 500).json({ error: error.message || 'Failed to update cash order' });
    }
  });
}
