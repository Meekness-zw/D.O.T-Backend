/**
 * Order groups: one checkout across a store and a partner store (see
 * storePartners.js). Each store gets its own order; both share orders.group_id.
 * The customer pays once, on the group's first order, for the whole group.
 */

const money = (n) => Math.round((Number(n) || 0) * 100 + 1e-6) / 100;

/** Every order in the order's group (just [order] when it has none). */
export async function groupOrders(supabase, order, fields = 'id, order_number, store_id, status, total_amount, group_id, created_at') {
  if (!order?.group_id) return order ? [order] : [];
  const { data, error } = await supabase
    .from('orders')
    .select(fields)
    .eq('group_id', order.group_id)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message || 'Failed to load order group');
  return data?.length ? data : [order];
}

const STOP_FIELDS =
  'id, order_number, group_id, status, courier_id, courier_match_expired_at, delivery_fee, total_amount, pickup_code, pickup_address, pickup_latitude, pickup_longitude, created_at, stores ( store_name, logo, city )';

const OFFERABLE = ['preparing', 'ready'];

const toStop = (o) => ({
  order_id: o.id,
  order_number: o.order_number,
  status: o.status,
  store_name: o.stores?.store_name || null,
  pickup_address: o.pickup_address,
  pickup_latitude: o.pickup_latitude,
  pickup_longitude: o.pickup_longitude,
  delivery_fee: Number(o.delivery_fee) || 0,
});

/**
 * Couriers see a grouped checkout as ONE job: the group's first order, with
 * every store to collect from in group_stops. It is offered only once every
 * store in the group has accepted (a store that rejected its part drops out).
 * Until then none of the group's orders are listed.
 */
export async function collapseGroupJobs(supabase, jobs) {
  const groupIds = [...new Set((jobs || []).filter((j) => j.group_id).map((j) => j.group_id))];
  if (!groupIds.length) return jobs || [];
  const { data: members, error } = await supabase
    .from('orders')
    .select(STOP_FIELDS)
    .in('group_id', groupIds)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message || 'Failed to load grouped orders');

  const byGroup = new Map();
  for (const m of members || []) {
    if (m.status === 'cancelled') continue;
    if (!byGroup.has(m.group_id)) byGroup.set(m.group_id, []);
    byGroup.get(m.group_id).push(m);
  }

  const out = [];
  for (const job of jobs) {
    if (!job.group_id) {
      out.push(job);
      continue;
    }
    const group = byGroup.get(job.group_id) || [];
    const offerable = group.length > 0 && group.every((m) => OFFERABLE.includes(m.status) && !m.courier_id && !m.courier_match_expired_at);
    if (!offerable || group[0].id !== job.id) continue;
    out.push({
      ...job,
      group_stops: group.map(toStop),
      delivery_fee: Math.round(group.reduce((t, m) => t + (Number(m.delivery_fee) || 0), 0) * 100) / 100,
      total_amount: Math.round(group.reduce((t, m) => t + (Number(m.total_amount) || 0), 0) * 100) / 100,
    });
  }
  return out;
}

/** The stores a courier collects from for a grouped job they have accepted. */
export async function courierGroupStops(supabase, order, courierId) {
  if (!order?.group_id) return null;
  const { data, error } = await supabase
    .from('orders')
    .select(STOP_FIELDS)
    .eq('group_id', order.group_id)
    .eq('courier_id', courierId)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message || 'Failed to load grouped orders');
  return (data || []).map((o) => ({ ...toStop(o), pickup_code: o.pickup_code || null }));
}

/** True when every non-cancelled order in the group has been accepted by its store. */
export async function groupReadyForCouriers(supabase, groupId) {
  if (!groupId) return true;
  const { data, error } = await supabase.from('orders').select('status').eq('group_id', groupId);
  if (error) return true;
  const live = (data || []).filter((o) => o.status !== 'cancelled');
  return live.length > 0 && live.every((o) => OFFERABLE.includes(o.status));
}

/**
 * What the customer pays for this order: its own total, or for a grouped
 * order the whole group's (cancelled orders excluded).
 */
export async function groupPayableTotal(supabase, order) {
  if (!order?.group_id) return money(order?.total_amount);
  const orders = await groupOrders(supabase, order, 'id, status, total_amount, group_id, created_at');
  return money(
    orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
  );
}
