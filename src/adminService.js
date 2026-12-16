/**
 * Admin dashboard: stats, users, orders, deliveries, payments.
 * Uses supabaseAdmin; call only from admin-protected routes.
 */

import { getStoreOrderEligibility, hoursToday, operatingHoursProblem } from './storeHours.js';
import { reopenTimes } from './storeReopen.js';
import axios from 'axios';
import { supabaseAdmin } from './supabaseAdminClient.js';
import { courierPayoutFlags } from './orderPaymentSplit.js';
import { attachBranchNames } from './storeBranches.js';

/** Send a push notification via Expo Push API. Silently ignores missing or invalid tokens. */
async function sendExpoPush(
  userId,
  { title, body, data = {} },
  { ignoreActiveRole = false, ignoreCourierOnline = false } = {},
) {
  if (!supabaseAdmin) return;
  try {
    const { data: profile } = await supabaseAdmin
      .from('user_profiles')
      .select('push_token, push_role')
      .eq('id', userId)
      .maybeSingle();
    const token = profile?.push_token;
    if (!token || !token.startsWith('ExponentPushToken')) return;
    if (!ignoreActiveRole && data?.audience && data.audience !== 'all' && profile?.push_role !== data.audience) return;
    if (!ignoreCourierOnline && data?.audience === 'courier') {
      const { data: courier } = await supabaseAdmin
        .from('couriers')
        .select('is_online')
        .eq('id', userId)
        .maybeSingle();
      if (!courier?.is_online) return;
    }
    await axios.post(
      'https://exp.host/--/api/v2/push/send',
      { to: token, title, body, data, sound: 'default' },
      { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 10000 },
    );
  } catch (err) {
    console.warn('[Push] Failed to send notification to', userId, err?.message);
  }
}

const supabase = supabaseAdmin;

export async function getAdminStats() {
  if (!supabase) throw new Error('Server not configured');

  const [
    { count: totalUsers },
    { count: totalOrders },
    { count: deliveredOrders },
    { count: totalStores },
    { count: totalCouriers },
  ] = await Promise.all([
    supabase.from('user_profiles').select('*', { count: 'exact', head: true }),
    supabase.from('orders').select('*', { count: 'exact', head: true }),
    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'delivered'),
    supabase.from('stores').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('couriers').select('*', { count: 'exact', head: true }),
  ]);

  // Revenue: sum of total_amount for delivered/paid orders
  const { data: revenueRows } = await supabase
    .from('orders')
    .select('total_amount')
    .in('status', ['delivered', 'in_transit', 'picked_up', 'ready', 'preparing', 'confirmed', 'assigned', 'pending'])
    .eq('payment_status', 'paid');
  const totalRevenue = (revenueRows || []).reduce((sum, r) => sum + Number(r.total_amount || 0), 0);

  // Signups in last 7 days
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const { count: signupsLast7Days } = await supabase
    .from('user_profiles')
    .select('*', { count: 'exact', head: true })
    .gte('created_at', weekAgo.toISOString());

  // Orders last 7 days
  const { count: ordersLast7Days } = await supabase
    .from('orders')
    .select('*', { count: 'exact', head: true })
    .gte('created_at', weekAgo.toISOString());

  return {
    totalUsers: totalUsers ?? 0,
    totalOrders: totalOrders ?? 0,
    deliveredOrders: deliveredOrders ?? 0,
    totalStores: totalStores ?? 0,
    totalCouriers: totalCouriers ?? 0,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    signupsLast7Days: signupsLast7Days ?? 0,
    ordersLast7Days: ordersLast7Days ?? 0,
  };
}

/** Last 7 days: orders and signups per day for charts */
export async function getAdminStatsCharts() {
  if (!supabase) throw new Error('Server not configured');

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const start = new Date(d);
    start.setUTCHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setUTCHours(23, 59, 59, 999);
    days.push({
      date: start.toISOString().slice(0, 10),
      label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      start: start.toISOString(),
      end: end.toISOString(),
    });
  }

  const ordersByDay = await Promise.all(
    days.map(async (day) => {
      const { count } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', day.start)
        .lte('created_at', day.end);
      return { ...day, orders: count ?? 0 };
    }),
  );

  const signupsByDay = await Promise.all(
    days.map(async (day) => {
      const { count } = await supabase
        .from('user_profiles')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', day.start)
        .lte('created_at', day.end);
      return { ...day, signups: count ?? 0 };
    }),
  );

  return {
    ordersByDay: ordersByDay.map(({ date, label, orders }) => ({ date, label, orders })),
    signupsByDay: signupsByDay.map(({ date, label, signups }) => ({ date, label, signups })),
  };
}

const USER_ROLE_TABLES = { customer: 'customers', merchant: 'merchants', courier: 'couriers' };

export async function getAdminUsers(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0, role, search } = options;

  // A role filter matches membership in that role's table, not
  // user_profiles.role: that column holds the role someone signed up with, so
  // a customer who later registered as a courier was missing from "Courier".
  const roleTable = USER_ROLE_TABLES[role];
  const columns = 'id, email, phone, full_name, role, is_suspended, created_at';
  let query = supabase
    .from('user_profiles')
    .select(roleTable ? `${columns}, ${roleTable}!inner ( id )` : columns, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (search && search.trim()) {
    const term = `%${search.trim()}%`;
    query = query.or(`full_name.ilike.${term},email.ilike.${term},phone.ilike.${term}`);
  }

  const { data, error, count } = await query;
  if (error) throw new Error(error.message || 'Failed to fetch users');
  const users = (data || []).map(({ [roleTable]: _membership, ...u }) => u);

  // Roles: same source of truth as app `getRoles` — membership in customers / merchants / couriers,
  // plus optional `user_roles` rows, then fallback to `user_profiles.role`.
  if (users.length > 0) {
    const ids = users.map((u) => u.id);
    const ROLE_ORDER = ['customer', 'merchant', 'courier'];

    const [
      { data: customerRows },
      { data: merchantRows },
      { data: courierRows },
      { data: roleRows },
    ] = await Promise.all([
      supabase.from('customers').select('id').in('id', ids),
      supabase.from('merchants').select('id').in('id', ids),
      supabase.from('couriers').select('id').in('id', ids),
      supabase.from('user_roles').select('user_id, role').in('user_id', ids),
    ]);

    const rolesByUserId = new Map(); // id -> Set
    const add = (userId, r) => {
      if (!userId || !r) return;
      if (!rolesByUserId.has(userId)) rolesByUserId.set(userId, new Set());
      rolesByUserId.get(userId).add(String(r).toLowerCase());
    };

    (customerRows || []).forEach((row) => add(row.id, 'customer'));
    (merchantRows || []).forEach((row) => add(row.id, 'merchant'));
    (courierRows || []).forEach((row) => add(row.id, 'courier'));
    (roleRows || []).forEach((row) => add(row.user_id, row.role));

    users.forEach((u) => {
      const set = rolesByUserId.get(u.id);
      let list = set ? [...set] : [];
      if (list.length === 0 && u.role) list = [String(u.role).toLowerCase()];
      list.sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b));
      u.roles = list;
    });

    await attachWalletBalances(users);
  }

  return { users, total: count ?? 0 };
}

const WALLET_TYPES = ['customer', 'merchant', 'courier'];

/** Latest balance for each wallet role on this page. Missing function leaves
 *  wallets null so the dashboard does not show a fake $0.00. */
async function attachWalletBalances(users) {
  const ids = users.map((u) => u.id);
  const { data, error } = await supabase.rpc('admin_wallet_balances', { p_user_ids: ids });
  if (error) {
    console.error('wallet balances unavailable:', error.message || error);
    users.forEach((u) => { u.wallets = null; });
    return;
  }
  const byUser = new Map();
  for (const row of data || []) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, {});
    byUser.get(row.user_id)[row.user_type] = Number(row.balance_after) || 0;
  }
  users.forEach((u) => {
    const found = byUser.get(u.id) || {};
    const wallets = {};
    for (const role of u.roles || []) {
      if (WALLET_TYPES.includes(role)) wallets[role] = Number(found[role]) || 0;
    }
    u.wallets = wallets;
  });
}

/**
 * Sortable columns, as a whitelist mapping the API's name to the PostgREST
 * expression. Never interpolate a caller's string into an order clause.
 *
 * "store" orders the ORDER rows by the store's name through the to-one join.
 * The dotted form is load-bearing: supabase-js's { referencedTable: 'stores' }
 * option emits `stores.order=...`, which sorts rows *within* each embedded
 * store object and leaves the orders themselves in their original sequence —
 * silently doing nothing while still returning a full, plausible-looking page.
 */
const ORDER_SORTS = {
  date: 'created_at',
  store: 'stores(store_name)',
  total: 'total_amount',
  status: 'status',
  order_number: 'order_number',
};

export const ORDER_SORT_KEYS = Object.keys(ORDER_SORTS);

export async function getAdminOrders(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0, status, from, to, storeId, sort, dir } = options;

  const column = ORDER_SORTS[sort] || ORDER_SORTS.date;
  const ascending = dir === 'asc';

  let query = supabase
    .from('orders')
    .select(`
      id,
      order_number,
      status,
      payment_status,
      total_amount,
      payment_method,
      delivery_address,
      created_at,
      actual_delivery_time,
      store_id,
      customer_id,
      courier_id,
      stores ( store_name ),
      order_items ( product_name, quantity, unit, weight_kg )
    `, { count: 'exact' })
    .order(column, { ascending })
    // Rows sharing a sort value (same store, same status) would otherwise come
    // back in an arbitrary order that can differ between pages, so a row can
    // appear twice or not at all while paging. created_at is the tiebreak.
    .order('created_at', { ascending: false });

  if (limit != null) query = query.range(offset, offset + limit - 1);

  if (status) query = query.eq('status', status);
  if (storeId) query = query.eq('store_id', storeId);
  if (from) query = query.gte('created_at', from);
  if (to) query = query.lte('created_at', to);

  const { data, error, count } = await query;
  if (error) throw new Error(error.message || 'Failed to fetch orders');

  const orders = (data || []).map(({ order_items: lines, ...o }) => ({
    ...o,
    store_name: o.stores?.store_name ?? (Array.isArray(o.stores) ? o.stores[0]?.store_name : null),
    items: (lines || []).map((i) => ({
      name: i.product_name || 'Item',
      quantity: Number(i.quantity) || 0,
      weight_kg: i.unit === 'kg' && i.weight_kg != null ? Number(i.weight_kg) : null,
    })),
  }));

  if (orders.length > 0) {
    const customerIds = [...new Set(orders.map((o) => o.customer_id).filter(Boolean))];
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, full_name, phone')
      .in('id', customerIds);
    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
    orders.forEach((o) => {
      const p = profileMap.get(o.customer_id);
      o.customer_name = p?.full_name ?? null;
      o.customer_phone = p?.phone ?? null;
    });
  }
  await attachBranchNames(supabase, orders);
  return { orders, total: count ?? 0 };
}

/** Hard ceiling on an export, so one click cannot try to serialise the table. */
export const ORDER_EXPORT_MAX = 10000;

/**
 * Every order matching the filters, for CSV export.
 *
 * Pages internally rather than asking for everything at once: PostgREST caps a
 * single response, so a naive high limit silently returns only the first slice
 * and the operator gets a short file that looks complete.
 */
export async function getAdminOrdersForExport(options = {}) {
  const CHUNK = 1000;
  const all = [];
  let offset = 0;
  let total = 0;

  for (;;) {
    const page = await getAdminOrders({ ...options, limit: CHUNK, offset });
    total = page.total;
    all.push(...page.orders);
    offset += CHUNK;
    if (page.orders.length < CHUNK || all.length >= Math.min(total, ORDER_EXPORT_MAX)) break;
  }

  return { orders: all.slice(0, ORDER_EXPORT_MAX), total, truncated: total > ORDER_EXPORT_MAX };
}

/**
 * One CSV field.
 *
 * Beyond the usual quoting, a leading =, +, - or @ is neutralised with a
 * leading apostrophe: spreadsheets treat such a cell as a formula, and these
 * rows carry customer-entered names and delivery addresses. An address that
 * begins "=" would otherwise execute on open.
 */
function csvCell(value) {
  if (value === null || value === undefined) return '';
  let out = String(value);
  if (/^[=+\-@\t\r]/.test(out)) out = `'${out}`;
  if (/[",\n\r]/.test(out)) out = `"${out.replace(/"/g, '""')}"`;
  return out;
}

export function ordersToCsv(orders) {
  const columns = [
    ['Order number', (o) => o.order_number],
    ['Date', (o) => (o.created_at ? new Date(o.created_at).toISOString() : '')],
    ['Store', (o) => o.store_name],
    ['Customer', (o) => o.customer_name],
    ['Phone', (o) => o.customer_phone],
    ['Items', (o) => (o.items || []).map((i) => (i.weight_kg != null ? `${i.weight_kg} kg ${i.name}` : `${i.quantity} x ${i.name}`)).join('; ')],
    ['Status', (o) => o.status],
    ['Payment status', (o) => o.payment_status],
    ['Payment method', (o) => o.payment_method],
    ['Total', (o) => (o.total_amount == null ? '' : Number(o.total_amount).toFixed(2))],
    ['Delivery address', (o) => o.delivery_address],
    ['Delivered at', (o) => (o.actual_delivery_time ? new Date(o.actual_delivery_time).toISOString() : '')],
  ];

  const lines = [columns.map(([h]) => csvCell(h)).join(',')];
  for (const o of orders) lines.push(columns.map(([, get]) => csvCell(get(o))).join(','));
  // CRLF is what the CSV spec asks for and what Excel on Windows expects.
  return lines.join('\r\n');
}

/** Ceiling on a single promotional credit. Overridable per environment. */
export const PROMO_CREDIT_MAX = Number(process.env.PROMO_CREDIT_MAX || 500);

/**
 * Puts promotional balance into a customer's wallet.
 *
 * Thrown errors carry a `status` so the route can map them to a response
 * without re-deriving what went wrong.
 *
 * The write goes through the credit_customer_wallet function rather than
 * reading the balance here and adding to it. The wallet keeps a running
 * balance in each row, so read-then-write loses money whenever anything else
 * touches the same wallet in between — and checkout writes to this same table,
 * so "admin credits an account while the customer is paying" is an ordinary
 * sequence rather than a rare race.
 */
export async function creditCustomerWallet({ userId, amount, reason, max = PROMO_CREDIT_MAX }) {
  if (!supabase) throw new Error('Server not configured');

  const fail = (status, message, details) => {
    const err = new Error(message);
    err.status = status;
    err.details = details;
    throw err;
  };

  const value = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) {
    fail(400, 'Invalid amount', 'Enter an amount greater than zero.');
  }
  // A ceiling per credit: the difference between 50 and 5000 is one mistyped
  // key, and the money is spendable the moment it lands.
  if (value > max) {
    fail(400, 'Amount too large', `The most that can be credited at once is $${max.toFixed(2)}.`);
  }

  const { data: user, error: userError } = await supabase
    .from('user_profiles')
    .select('id, full_name, phone, role')
    .eq('id', userId)
    .maybeSingle();
  if (userError) throw new Error(userError.message || 'Failed to load user');
  if (!user) fail(404, 'User not found', 'That account no longer exists.');

  // The wallet is keyed by user_type and this credits the customer one, so the
  // target has to actually be a customer — otherwise the credit creates a
  // balance with nothing to spend it on.
  //
  // There is no user_profiles.roles column; the roles the dashboard shows are
  // assembled from three places, and this uses the same three so a person the
  // list calls a customer is one here too:
  //   • a row in `customers`
  //   • a row in `user_roles`
  //   • user_profiles.role, the original single-role field, as the fallback
  const [{ data: customerRow }, { data: roleRows }] = await Promise.all([
    supabase.from('customers').select('id').eq('id', userId).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', userId),
  ]);

  const isCustomer = !!customerRow
    || (roleRows || []).some((r) => String(r.role).toLowerCase() === 'customer')
    || String(user.role || '').toLowerCase() === 'customer';

  if (!isCustomer) {
    fail(400, 'Not a customer', 'Only accounts with a customer role have a wallet to credit.');
  }

  const note = String(reason || '').trim().slice(0, 200);
  const description = note ? `Promo credit: ${note}` : 'Promo credit from Delivery On Time';

  const { data, error } = await supabase.rpc('credit_customer_wallet', {
    p_user_id: userId,
    p_amount: value,
    p_description: description,
    p_reference_id: null,
    p_transaction_type: 'promo_credit',
  });
  if (error) {
    // A missing function means the migration has not been run. Say that,
    // rather than reporting a generic failure that reads like a bad request.
    if (/could not find|does not exist/i.test(error.message || '')) {
      throw new Error('Wallet credit is not set up on this database yet — run supabase_migration_wallet_promo_credit.sql');
    }
    throw new Error(error.message || 'Failed to credit wallet');
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    transaction: row,
    amount: value,
    note,
    newBalance: Number(row?.balance_after) || 0,
    customer: { id: user.id, name: user.full_name, phone: user.phone },
  };
}

/**
 * Removes balance from one wallet. Cannot take the wallet below zero.
 * wallet is customer, merchant, or courier.
 */
export async function debitUserWallet({ userId, amount, reason, wallet }) {
  if (!supabase) throw new Error('Server not configured');

  const fail = (status, message, details) => {
    const err = new Error(message);
    err.status = status;
    err.details = details;
    throw err;
  };

  const walletType = String(wallet || '').toLowerCase();
  if (!WALLET_TYPES.includes(walletType)) {
    fail(400, 'Invalid wallet', 'Choose a customer, merchant, or courier wallet.');
  }

  const value = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) {
    fail(400, 'Invalid amount', 'Enter an amount greater than zero.');
  }

  const { data: user, error: userError } = await supabase
    .from('user_profiles')
    .select('id, full_name, phone, role')
    .eq('id', userId)
    .maybeSingle();
  if (userError) throw new Error(userError.message || 'Failed to load user');
  if (!user) fail(404, 'User not found', 'That account no longer exists.');

  const [{ data: customerRow }, { data: merchantRow }, { data: courierRow }, { data: roleRows }] = await Promise.all([
    supabase.from('customers').select('id').eq('id', userId).maybeSingle(),
    supabase.from('merchants').select('id').eq('id', userId).maybeSingle(),
    supabase.from('couriers').select('id').eq('id', userId).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', userId),
  ]);
  const roles = new Set(
    (roleRows || []).map((r) => String(r.role).toLowerCase()),
  );
  if (customerRow) roles.add('customer');
  if (merchantRow) roles.add('merchant');
  if (courierRow) roles.add('courier');
  if (roles.size === 0 && user.role) roles.add(String(user.role).toLowerCase());
  if (!roles.has(walletType)) {
    fail(400, 'No wallet', `This account does not have a ${walletType} wallet.`);
  }

  const note = String(reason || '').trim().slice(0, 200);
  const description = note ? `Deducted by DOT: ${note}` : 'Deducted by Delivery On Time';

  const { data, error } = await supabase.rpc('debit_wallet', {
    p_user_id: userId,
    p_user_type: walletType,
    p_amount: value,
    p_description: description,
    p_reference_id: null,
  });
  if (error) {
    if (/could not find|does not exist/i.test(error.message || '')) {
      throw new Error('Wallet deduct is not set up on this database yet — run migrations/2026-10-13-wallet-admin-debit.sql');
    }
    const short = /insufficient balance:\s*([0-9.]+)/i.exec(error.message || '');
    if (short) {
      fail(400, 'Not enough balance', `This ${walletType} wallet only has $${Number(short[1]).toFixed(2)}.`);
    }
    throw new Error(error.message || 'Failed to deduct from wallet');
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    transaction: row,
    amount: value,
    wallet: walletType,
    note,
    newBalance: Number(row?.balance_after) || 0,
    customer: { id: user.id, name: user.full_name, phone: user.phone },
  };
}

export async function getAdminDeliveries(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data: orders, error: ordersError, count } = await supabase
    .from('orders')
    .select(`
      id,
      order_number,
      status,
      total_amount,
      delivery_address,
      created_at,
      actual_delivery_time,
      courier_id,
      store_id,
      customer_id,
      stores ( store_name )
    `, { count: 'exact' })
    .in('status', ['assigned', 'picked_up', 'in_transit', 'delivered'])
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (ordersError) throw new Error(ordersError.message || 'Failed to fetch deliveries');

  const deliveries = (orders || []).map((o) => ({
    ...o,
    store_name: o.stores?.store_name ?? (Array.isArray(o.stores) ? o.stores[0]?.store_name : null),
  }));

  if (deliveries.length > 0) {
    const customerIds = [...new Set(deliveries.map((o) => o.customer_id).filter(Boolean))];
    const courierIds = [...new Set(deliveries.map((o) => o.courier_id).filter(Boolean))];
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, full_name, phone')
      .in('id', [...new Set([...customerIds, ...courierIds])]);
    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
    deliveries.forEach((o) => {
      const customerProfile = profileMap.get(o.customer_id);
      const courierProfile = profileMap.get(o.courier_id);
      o.customer_name = customerProfile?.full_name ?? null;
      o.customer_phone = customerProfile?.phone ?? null;
      o.courier_name = courierProfile?.full_name ?? null;
      o.courier_phone = courierProfile?.phone ?? null;
    });
  }
  return { deliveries, total: count ?? 0 };
}

export async function getAdminPayments(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data, error, count } = await supabase
    .from('payments')
    .select('id, order_id, customer_id, amount, currency, payment_method, payment_provider, status, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch payments');
  return { payments: data || [], total: count ?? 0 };
}

export async function getAdminStores(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data, error, count } = await supabase
    .from('stores')
    .select('id, store_name, merchant_id, city, is_active, is_open, operating_hours, rating, total_reviews, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch stores');
  // Whether each store takes orders right now: its open/closed switch and its
  // opening hours together, the same check checkout uses.
  const now = new Date();
  const reopens = await reopenTimes((data || []).map((s) => s.id));
  const stores = (data || []).map(({ operating_hours, ...store }) => {
    const eligibility = getStoreOrderEligibility({ ...store, operating_hours }, now);
    return {
      ...store,
      accepting_now: eligibility.accepting,
      closed_reason: eligibility.reason || null,
      hours_today: hoursToday(operating_hours, now),
      hours_problem: operatingHoursProblem(operating_hours),
      reopens_at: store.is_open === false ? reopens.get(store.id) || null : null,
    };
  });
  return { stores, total: count ?? 0 };
}

export async function getAdminMerchants(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data, error, count } = await supabase
    .from('merchants')
    .select(`
      id,
      business_name,
      business_type,
      is_verified,
      is_active,
      created_at,
      store_setup_requested_at,
      store_setup_note,
      managed_by_dot,
      user_profiles ( full_name, email, phone )
    `, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch merchants');

  const merchants = data || [];
  const ids = merchants.map((m) => m.id);
  let withStore = new Set();
  if (ids.length > 0) {
    const { data: storeRows, error: storesError } = await supabase
      .from('stores')
      .select('merchant_id')
      .in('merchant_id', ids);
    if (storesError) throw new Error(storesError.message || 'Failed to check store ownership');
    withStore = new Set((storeRows || []).map((s) => s.merchant_id));
  }

  return {
    merchants: merchants.map((m) => ({ ...m, has_store: withStore.has(m.id) })),
    total: count ?? 0,
  };
}

const REQUIRED_COURIER_DOCS = [
  'profile_photo',
  'national_id',
  'vehicle_photo',
  'vehicle_registration',
  'id_drivers_license',
];

/** What the courier sees on the Documents screen, not the account flag.
 *  A verified flag can stay true after a document is sent back to pending. */
function documentReview(docs) {
  const byType = new Map();
  for (const doc of docs || []) {
    const type = String(doc.document_type || '').trim().toLowerCase();
    if (type) byType.set(type, String(doc.status || 'pending').trim().toLowerCase());
  }
  const statuses = REQUIRED_COURIER_DOCS.map((type) => byType.get(type) || 'missing');
  if (statuses.some((status) => status === 'rejected')) return 'rejected';
  if (statuses.some((status) => status === 'pending' || status === 'missing')) return 'pending';
  return 'approved';
}

async function documentReviewsFor(courierIds) {
  const reviews = new Map();
  if (!courierIds.length) return reviews;
  const { data, error } = await supabase
    .from('courier_documents')
    .select('courier_id, document_type, status')
    .in('courier_id', courierIds);
  if (error) throw new Error(error.message || 'Failed to load courier documents');
  const grouped = new Map();
  for (const doc of data || []) {
    if (!grouped.has(doc.courier_id)) grouped.set(doc.courier_id, []);
    grouped.get(doc.courier_id).push(doc);
  }
  for (const id of courierIds) reviews.set(id, documentReview(grouped.get(id)));
  return reviews;
}

export async function getAdminCouriers(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data, error, count } = await supabase
    .from('couriers')
    .select(`
      id,
      is_online,
      is_verified,
      verification_status,
      rating,
      total_deliveries,
      total_earnings,
      account_balance,
      created_at,
      user_profiles ( full_name, email, phone )
    `, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch couriers');
  const rows = data || [];
  const flags = await courierPayoutFlags(rows.map((courier) => courier.id));
  const reviews = await documentReviewsFor(rows.map((courier) => courier.id));
  const couriers = rows.map((courier) => ({
    ...courier,
    payouts_enabled: flags.has(courier.id) ? flags.get(courier.id) : true,
    document_review: reviews.get(courier.id) || 'pending',
  }));
  return { couriers, total: count ?? 0 };
}

export async function getAdminPendingDocuments(options = {}) {
  if (!supabase) throw new Error('Server not configured');
  const { limit = 50, offset = 0 } = options;

  const { data, error, count } = await supabase
    .from('courier_documents')
    .select(
      `
      id,
      courier_id,
      document_type,
      document_url,
      status,
      created_at,
      couriers (
        id,
        verification_status,
        is_verified,
        user_profiles ( full_name, email, phone )
      )
    `,
      { count: 'exact' },
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch pending documents');
  return { documents: data || [], total: count ?? 0 };
}

function extractBucketAndPathFromSupabaseUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    // Expected patterns:
    // /storage/v1/object/public/<bucket>/<path>
    // /storage/v1/object/<bucket>/<path>
    const parts = u.pathname.split('/').filter(Boolean);
    const objectIdx = parts.findIndex((p) => p === 'object');
    if (objectIdx === -1) return null;
    const afterObject = parts.slice(objectIdx + 1);
    if (afterObject.length < 2) return null;

    const bucket = afterObject[0] === 'public' ? afterObject[1] : afterObject[0];
    const pathParts = afterObject[0] === 'public' ? afterObject.slice(2) : afterObject.slice(1);
    const path = decodeURIComponent(pathParts.join('/'));
    if (!bucket || !path) return null;
    return { bucket, path };
  } catch {
    return null;
  }
}

async function addSignedUrlToItem(item, urlKey, signedKey = 'signed_url', expiresInSeconds = 60 * 30) {
  if (!item) return item;
  const originalUrl = item[urlKey];
  const extracted = extractBucketAndPathFromSupabaseUrl(originalUrl);
  if (!extracted) return item;

  const { data, error } = await supabase.storage
    .from(extracted.bucket)
    .createSignedUrl(extracted.path, expiresInSeconds);

  if (error || !data?.signedUrl) return item;
  return { ...item, [signedKey]: data.signedUrl };
}

// Pending users (for "Approve Users" tab)
export async function getAdminPendingUsers() {
  if (!supabase) throw new Error('Server not configured');

  const [couriersRes, merchantsRes] = await Promise.all([
    supabase
      .from('couriers')
      .select(
        `
        id,
        is_verified,
        verification_status,
        created_at,
        user_profiles ( full_name, email, phone )
      `,
      )
      // neq does not match NULL — also include rows where verification_status is null
      .or('verification_status.is.null,verification_status.neq.approved'),
    supabase
      .from('merchants')
      .select(
        `
        id,
        business_name,
        business_type,
        is_verified,
        is_active,
        approval_status,
        created_at,
        user_profiles ( full_name, email, phone )
      `,
      )
      // neq does not match NULL — explicitly include null approval_status rows too
      .or('approval_status.is.null,approval_status.neq.approved'),
  ]);

  if (couriersRes.error) {
    throw new Error(couriersRes.error.message || 'Failed to fetch pending couriers');
  }
  if (merchantsRes.error) {
    throw new Error(merchantsRes.error.message || 'Failed to fetch pending merchants');
  }

  const couriers = couriersRes.data || [];
  const alreadyListed = new Set(couriers.map((courier) => courier.id));
  const { data: openDocs, error: openDocsError } = await supabase
    .from('courier_documents')
    .select('courier_id')
    .in('status', ['pending', 'rejected']);
  if (openDocsError) throw new Error(openDocsError.message || 'Failed to load courier documents');
  const stillOpen = [...new Set((openDocs || []).map((doc) => doc.courier_id))]
    .filter((id) => id && !alreadyListed.has(id));
  if (stillOpen.length) {
    const { data: flagged, error: flaggedError } = await supabase
      .from('couriers')
      .select(`
        id,
        is_verified,
        verification_status,
        created_at,
        user_profiles ( full_name, email, phone )
      `)
      .in('id', stillOpen);
    if (flaggedError) throw new Error(flaggedError.message || 'Failed to fetch couriers awaiting document review');
    couriers.push(...(flagged || []));
  }
  const merchants = merchantsRes.data || [];

  // Group by user ID so a user who registered for multiple roles appears as one entry
  const userMap = new Map();

  for (const c of couriers) {
    if (!userMap.has(c.id)) {
      userMap.set(c.id, {
        userId: c.id,
        profile: c.user_profiles,
        roles: [],
        courier: null,
        merchant: null,
        created_at: c.created_at,
      });
    }
    const entry = userMap.get(c.id);
    entry.roles.push('courier');
    entry.courier = c;
    if (c.created_at && (!entry.created_at || c.created_at < entry.created_at)) {
      entry.created_at = c.created_at;
    }
  }

  for (const m of merchants) {
    if (!userMap.has(m.id)) {
      userMap.set(m.id, {
        userId: m.id,
        profile: m.user_profiles,
        roles: [],
        courier: null,
        merchant: null,
        created_at: m.created_at,
      });
    }
    const entry = userMap.get(m.id);
    entry.roles.push('merchant');
    entry.merchant = m;
    if (m.created_at && (!entry.created_at || m.created_at < entry.created_at)) {
      entry.created_at = m.created_at;
    }
  }

  return {
    users: Array.from(userMap.values()),
    couriers,
    merchants,
  };
}

// Approve a courier: mark verified and approve all their pending documents
export async function approveCourier(courierId) {
  if (!supabase) throw new Error('Server not configured');

  const { data: courier, error } = await supabase
    .from('couriers')
    .update({ is_verified: true, verification_status: 'approved' })
    .eq('id', courierId)
    .select(
      `
      id,
      is_verified,
      verification_status,
      user_profiles ( full_name, email, phone )
    `,
    )
    .maybeSingle();

  if (error) throw new Error(error.message || 'Failed to approve courier');
  if (!courier) throw new Error('Courier not found');

  // Mark all their pending documents as approved. The app reads these rows,
  // so leaving them pending makes Documents disagree with this flag.
  const { error: docsError } = await supabase
    .from('courier_documents')
    .update({ status: 'approved', verified_at: new Date().toISOString() })
    .eq('courier_id', courierId)
    .eq('status', 'pending');
  if (docsError) throw new Error(docsError.message || 'Failed to approve courier documents');

  // Notify the courier
  await sendExpoPush(courierId, {
    title: 'Account Approved!',
    body: 'Your courier account has been verified. You can now start accepting deliveries.',
    data: { type: 'courier_approved', audience: 'courier' },
  });

  return courier;
}

// Approve a merchant: mark verified & active & approved
export async function approveMerchant(merchantId) {
  if (!supabase) throw new Error('Server not configured');

  const { data: merchant, error } = await supabase
    .from('merchants')
    .update({ is_verified: true, is_active: true, approval_status: 'approved', approved_at: new Date().toISOString() })
    .eq('id', merchantId)
    .select(
      `
      id,
      business_name,
      business_type,
      is_verified,
      is_active,
      approval_status,
      user_profiles ( full_name, email, phone )
    `,
    )
    .maybeSingle();

  if (error) throw new Error(error.message || 'Failed to approve merchant');
  if (!merchant) throw new Error('Merchant not found');

  // Notify the merchant
  await sendExpoPush(merchantId, {
    title: 'Account Approved!',
    body: `Your merchant account "${merchant.business_name}" has been approved. You can now start receiving orders.`,
    data: { type: 'merchant_approved', audience: 'merchant' },
  });

  return merchant;
}

const APPLICATION_ROLE_TABLES = {
  customer: 'customers',
  merchant: 'merchants',
  courier: 'couriers',
};

const SURVIVING_ROLE_ORDER = ['customer', 'merchant', 'courier'];

function applicationError(message, status = 500) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function relationOne(value) {
  return Array.isArray(value) ? (value[0] || null) : (value || null);
}

/**
 * Role membership is determined by the role tables, just like getRoles().
 * user_roles is maintained as an index/back-compatibility aid, but must not
 * keep a rejected role alive when its actual application row has gone.
 */
async function getApplicationAccountState(userId) {
  const roleResults = await Promise.all(
    SURVIVING_ROLE_ORDER.map((role) => (
      supabase.from(APPLICATION_ROLE_TABLES[role]).select('id').eq('id', userId).maybeSingle()
    )),
  );

  for (let index = 0; index < roleResults.length; index += 1) {
    const result = roleResults[index];
    if (result.error) {
      throw new Error(result.error.message || `Failed to check ${SURVIVING_ROLE_ORDER[index]} role`);
    }
  }

  const [{ data: profile, error: profileError }, { data: indexedRoles, error: indexedRolesError }] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('id, role, push_role')
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId),
  ]);

  if (profileError) throw new Error(profileError.message || 'Failed to load applicant profile');
  if (!profile) throw applicationError('Applicant account not found', 404);
  if (indexedRolesError) throw new Error(indexedRolesError.message || 'Failed to load applicant roles');

  return {
    profile,
    roles: SURVIVING_ROLE_ORDER.filter((_, index) => !!roleResults[index].data),
    indexedRoles: (indexedRoles || []).map((row) => String(row.role || '').toLowerCase()),
  };
}

async function restoreRoleMetadata({ userId, rejectedRole, profile, profileChanged, indexedRoleRemoved }) {
  // This is compensation for the rare case where the final cascading role
  // delete fails after its lightweight metadata was prepared. Never mask the
  // original database error with a rollback error.
  try {
    if (indexedRoleRemoved) {
      await supabase
        .from('user_roles')
        .upsert({ user_id: userId, role: rejectedRole }, { onConflict: 'user_id,role' });
    }
    if (profileChanged) {
      await supabase
        .from('user_profiles')
        .update({ role: profile.role, push_role: profile.push_role })
        .eq('id', userId);
    }
  } catch (error) {
    console.error(`[Admin] Failed to restore ${rejectedRole} role metadata for ${userId}:`, error);
  }
}

/**
 * Delete a rejected application without destroying a user's other roles.
 *
 * The actual role row is deleted last because it owns all role-specific data
 * through ON DELETE CASCADE (stores, products, documents, vehicles, payout
 * methods, and so on). If that atomic database statement fails, the small
 * profile/index changes are restored so the account remains usable.
 */
async function deleteRejectedRoleOnly({ userId, rejectedRole, accountState }) {
  const remainingRoles = accountState.roles.filter((role) => role !== rejectedRole);
  const survivingRole = SURVIVING_ROLE_ORDER.find((role) => remainingRoles.includes(role));
  if (!survivingRole) throw new Error('Cannot remove the only account role with the role-only deletion path');

  const profileUpdates = {};
  if (!remainingRoles.includes(String(accountState.profile.role || '').toLowerCase())) {
    profileUpdates.role = survivingRole;
  }
  if (String(accountState.profile.push_role || '').toLowerCase() === rejectedRole) {
    profileUpdates.push_role = survivingRole;
  }

  let profileChanged = false;
  let indexedRoleRemoved = false;

  if (Object.keys(profileUpdates).length > 0) {
    const { error } = await supabase
      .from('user_profiles')
      .update(profileUpdates)
      .eq('id', userId);
    if (error) throw new Error(error.message || 'Failed to update the surviving account role');
    profileChanged = true;
  }

  if (accountState.indexedRoles.includes(rejectedRole)) {
    const { error } = await supabase
      .from('user_roles')
      .delete()
      .eq('user_id', userId)
      .eq('role', rejectedRole);
    if (error) {
      await restoreRoleMetadata({
        userId,
        rejectedRole,
        profile: accountState.profile,
        profileChanged,
        indexedRoleRemoved: false,
      });
      throw new Error(error.message || `Failed to remove ${rejectedRole} role index`);
    }
    indexedRoleRemoved = true;
  }

  const { data: deletedRole, error: deleteError } = await supabase
    .from(APPLICATION_ROLE_TABLES[rejectedRole])
    .delete()
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (deleteError || !deletedRole) {
    await restoreRoleMetadata({
      userId,
      rejectedRole,
      profile: accountState.profile,
      profileChanged,
      indexedRoleRemoved,
    });
    throw new Error(deleteError?.message || `${rejectedRole} application no longer exists`);
  }

  return remainingRoles;
}

async function deleteRejectedApplicationAccount({ userId, rejectedRole, accountState }) {
  const remainingRoles = accountState.roles.filter((role) => role !== rejectedRole);
  if (remainingRoles.length > 0) {
    const roles = await deleteRejectedRoleOnly({ userId, rejectedRole, accountState });
    return { deletionScope: 'role', remainingRoles: roles };
  }

  // deleteUser performs a hard auth deletion by default. user_profiles points
  // to auth.users ON DELETE CASCADE, and every application-owned database row
  // cascades from user_profiles / merchants / couriers. One database cascade
  // therefore removes both the login and the pending request without leaving
  // a half-deleted account that cannot re-register its phone number.
  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message || `Failed to delete rejected ${rejectedRole} account`);
  return { deletionScope: 'account', remainingRoles: [] };
}

// Reject a merchant by removing their pending application. A merchant-only
// signup is removed completely so the phone number can register from scratch;
// a multi-role user keeps their other roles and history.
export async function rejectMerchant(merchantId, reason) {
  if (!supabase) throw new Error('Server not configured');

  const { data: merchant, error } = await supabase
    .from('merchants')
    .select(
      `
      id,
      business_name,
      business_type,
      approval_status,
      user_profiles ( full_name, email, phone, role, push_role )
    `,
    )
    .eq('id', merchantId)
    .maybeSingle();

  if (error) throw new Error(error.message || 'Failed to load merchant application');
  if (!merchant) throw applicationError('Merchant application not found', 404);
  if (merchant.approval_status === 'approved') {
    throw applicationError('An approved merchant cannot be rejected from the pending applications queue', 409);
  }

  const accountState = await getApplicationAccountState(merchantId);
  const rejectionReason = String(reason || '').trim() || null;

  await sendExpoPush(merchantId, {
    title: 'Application Update',
    body: rejectionReason ? `Your merchant application was not approved: ${rejectionReason}` : 'Your merchant application was not approved. You can review the requirements and apply again.',
    data: { type: 'merchant_rejected', reason: rejectionReason, audience: 'merchant' },
  }, { ignoreActiveRole: true });

  const deletion = await deleteRejectedApplicationAccount({
    userId: merchantId,
    rejectedRole: 'merchant',
    accountState,
  });

  return {
    id: merchant.id,
    business_name: merchant.business_name,
    business_type: merchant.business_type,
    user_profiles: relationOne(merchant.user_profiles),
    deleted: true,
    deletion_scope: deletion.deletionScope,
    remaining_roles: deletion.remainingRoles,
    rejection_reason: rejectionReason,
  };
}

// Reject a courier with the same account-vs-role semantics as merchants.
export async function rejectCourier(courierId, reason) {
  if (!supabase) throw new Error('Server not configured');

  const { data: courier, error } = await supabase
    .from('couriers')
    .select('id, verification_status, user_profiles ( full_name, email, phone, role, push_role )')
    .eq('id', courierId)
    .maybeSingle();

  if (error) throw new Error(error.message || 'Failed to load courier application');
  if (!courier) throw applicationError('Courier application not found', 404);
  if (courier.verification_status === 'approved') {
    throw applicationError('An approved courier cannot be rejected from the pending applications queue', 409);
  }

  const accountState = await getApplicationAccountState(courierId);
  const rejectionReason = String(reason || '').trim() || null;

  await sendExpoPush(courierId, {
    title: 'Application Declined',
    body: rejectionReason
      ? `Your courier application was declined: ${rejectionReason}. Please review the requirements and try again.`
      : 'Your courier application was declined. Please review the requirements and try again.',
    data: { type: 'courier_rejected', reason: rejectionReason, audience: 'courier' },
  }, { ignoreActiveRole: true, ignoreCourierOnline: true });

  const deletion = await deleteRejectedApplicationAccount({
    userId: courierId,
    rejectedRole: 'courier',
    accountState,
  });

  return {
    id: courier.id,
    user_profiles: relationOne(courier.user_profiles),
    deleted: true,
    deletion_scope: deletion.deletionScope,
    remaining_roles: deletion.remainingRoles,
    rejection_reason: rejectionReason,
  };
}

// Detailed view for a specific courier (for admin "Approve Users" modal)
export async function getAdminCourierDetail(courierId) {
  if (!supabase) throw new Error('Server not configured');

  const [
    { data: courier, error: courierError },
    { data: vehicles, error: vehicleError },
    { data: documents, error: docsError },
    { data: payoutMethods, error: payoutError },
  ] = await Promise.all([
    supabase
      .from('couriers')
      .select(
        `
        id,
        national_id,
        city,
        date_of_birth,
        drivers_license_number,
        is_verified,
        verification_status,
        rating,
        total_deliveries,
        total_earnings,
        account_balance,
        created_at,
        user_profiles ( full_name, email, phone, profile_photo )
      `,
      )
      .eq('id', courierId)
      .maybeSingle(),
    supabase
      .from('courier_vehicles')
      .select('id, vehicle_type, brand, model, year, color, license_plate, vehicle_photo_url, registration_certificate_url, is_active')
      .eq('courier_id', courierId)
      .order('created_at', { ascending: false }),
    supabase
      .from('courier_documents')
      .select('id, document_type, document_url, status, created_at')
      .eq('courier_id', courierId)
      .order('created_at', { ascending: true }),
    supabase
      .from('courier_payout_methods')
      .select('id, method_type, provider, account_number, account_name, is_default, created_at')
      .eq('courier_id', courierId)
      .order('is_default', { ascending: false }),
  ]);

  if (courierError) throw new Error(courierError.message || 'Failed to load courier');
  if (!courier) throw new Error('Courier not found');
  if (vehicleError) throw new Error(vehicleError.message || 'Failed to load courier vehicles');
  if (docsError) throw new Error(docsError.message || 'Failed to load courier documents');
  if (payoutError) console.warn('Failed to load payout methods:', payoutError.message);

  const signedVehicles = await Promise.all(
    (vehicles || []).map(async (v) => {
      let out = v;
      out = await addSignedUrlToItem(out, 'vehicle_photo_url', 'vehicle_photo_signed_url');
      out = await addSignedUrlToItem(out, 'registration_certificate_url', 'registration_certificate_signed_url');
      return out;
    }),
  );

  const signedDocuments = await Promise.all(
    (documents || []).map(async (d) => addSignedUrlToItem(d, 'document_url', 'document_signed_url')),
  );

  const courierWithSignedProfile = await addSignedUrlToItem(
    { ...courier, profile_photo_url: courier.user_profiles?.profile_photo || null },
    'profile_photo_url',
    'profile_photo_signed_url',
  );

  return {
    courier: {
      ...courier,
      profile_photo_signed_url: courierWithSignedProfile?.profile_photo_signed_url || null,
    },
    vehicles: signedVehicles,
    documents: signedDocuments,
    payoutMethods: payoutMethods || [],
  };
}

// Detailed view for a specific merchant (for admin "Approve Users" modal)
export async function getAdminMerchantDetail(merchantId) {
  if (!supabase) throw new Error('Server not configured');

  const [
    { data: merchant, error: merchantError },
    { data: stores, error: storesError },
    { data: documents, error: docsError },
  ] = await Promise.all([
    supabase
      .from('merchants')
      .select(
        `
        id,
        business_name,
        business_type,
        business_registration_number,
        tax_id,
        is_verified,
        is_active,
        approval_status,
        created_at,
        user_profiles ( full_name, email, phone )
      `,
      )
      .eq('id', merchantId)
      .maybeSingle(),
    supabase
      .from('stores')
      .select('id, store_name, logo, banner_url, phone, email, address_line1, address_line2, city, state_province, postal_code, country, operating_hours, is_open, is_active, rating, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false }),
    supabase
      .from('merchant_documents')
      .select('id, document_type, document_url, status, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: true }),
  ]);

  if (merchantError) throw new Error(merchantError.message || 'Failed to load merchant');
  if (!merchant) throw new Error('Merchant not found');
  if (storesError) throw new Error(storesError.message || 'Failed to load stores');
  if (docsError) throw new Error(docsError.message || 'Failed to load merchant documents');

  const signedStores = await Promise.all(
    (stores || []).map(async (s) => {
      let out = s;
      out = await addSignedUrlToItem(out, 'logo', 'logo_signed_url');
      out = await addSignedUrlToItem(out, 'banner_url', 'banner_signed_url');
      return out;
    }),
  );

  const signedDocuments = await Promise.all(
    (documents || []).map(async (d) => addSignedUrlToItem(d, 'document_url', 'document_signed_url')),
  );

  return {
    merchant,
    stores: signedStores,
    documents: signedDocuments,
  };
}


/** Suspend or unsuspend a user by setting is_suspended on their profile row. */
export async function adminSuspendUser(userId, suspend) {
  if (!supabase) throw new Error('Server not configured');
  if (!userId) throw new Error('User id is required');
  const { error } = await supabase
    .from('user_profiles')
    .update({ is_suspended: !!suspend })
    .eq('id', userId);
  if (error) throw new Error(error.message || 'Failed to update user suspension status');
}
