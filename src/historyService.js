/**
 * Order history, payments, and wallet transactions for the current user.
 * Uses supabaseAdmin; all queries are scoped by userId and role.
 */

import { supabaseAdmin } from './supabaseAdminClient.js';
import { getProfile, getRoles } from './userService.js';
import { getWalletBalances } from './walletLedger.js';
import { computeSubtotalSplit, getPlatformMarkupRate } from './orderPaymentSplit.js';
import { attachLateCancel } from './lateCancel.js';
import { attachBranchNames } from './storeBranches.js';

const supabase = supabaseAdmin;

/**
 * When the client passes ?role=merchant|courier|customer, honor it if the user can act in that role
 * (DB capability), not only if user_roles array includes it — avoids empty merchant orders when
 * profile.primaryRole is courier but the same user owns stores.
 */
async function resolveEffectiveRole(userId, requestedRole, userRoles, profile) {
  if (!requestedRole || !['customer', 'merchant', 'courier'].includes(requestedRole)) {
    return profile?.role ?? (userRoles?.length ? userRoles[0] : null);
  }
  if (userRoles.includes(requestedRole)) {
    return requestedRole;
  }
  if (requestedRole === 'merchant') {
    const [{ data: storeRows }, { data: merchantRow }] = await Promise.all([
      supabase.from('stores').select('id').eq('merchant_id', userId).limit(1),
      supabase.from('merchants').select('id').eq('id', userId).maybeSingle(),
    ]);
    if ((storeRows && storeRows.length > 0) || merchantRow) {
      return 'merchant';
    }
  }
  if (requestedRole === 'courier') {
    const { data: courierRow } = await supabase
      .from('couriers')
      .select('id')
      .eq('id', userId)
      .maybeSingle();
    if (courierRow) return 'courier';
  }
  if (requestedRole === 'customer') {
    const { data: customerRow } = await supabase
      .from('customers')
      .select('id')
      .eq('id', userId)
      .maybeSingle();
    if (customerRow) return 'customer';
  }
  return profile?.role ?? (userRoles?.length ? userRoles[0] : null);
}

/**
 * Get orders for the current user based on their role.
 * Supports multi-role: pass options.role to fetch orders for that role; merchant is allowed if the
 * user owns stores / has a merchants row even when JWT profile primary role is another role.
 */
export async function getOrdersForUser(userId, options = {}) {
  if (!userId || !supabase) throw new Error('userId required and server must be configured');

  const profile = await getProfile(userId);
  const userRoles = await getRoles(userId);
  const effectiveRole = await resolveEffectiveRole(userId, options.role, userRoles, profile);
  if (!effectiveRole) return { orders: [], role: null };

  const { limit = 50, offset = 0, status } = options;
  let query;

  if (effectiveRole === 'customer') {
    query = supabase
      .from('orders')
      .select(`
        id,
        order_number,
        delivery_code,
        status,
        payment_status,
        subtotal,
        delivery_fee,
        tax,
        total_amount,
        payment_method,
        delivery_address,
        estimated_delivery_time,
        created_at,
        updated_at,
        store_id,
        stores ( store_name ),
        order_items (
          product_name,
          quantity,
          selected_options,
          products (
            image_url
          )
        )
      `)
      .eq('customer_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
  } else if (effectiveRole === 'merchant') {
    const { data: storeIds } = await supabase
      .from('stores')
      .select('id')
      .eq('merchant_id', userId);
    const ids = (storeIds || []).map((s) => s.id);
    if (ids.length === 0) return { orders: [], role: 'merchant' };
    query = supabase
      .from('orders')
      .select(`
        id,
        order_number,
        status,
        payment_status,
        subtotal,
        delivery_fee,
        tax,
        total_amount,
        payment_method,
        delivery_address,
        delivery_notes,
        created_at,
        updated_at,
        store_id,
        customer_id,
        courier_id,
        courier_match_expired_at,
        pickup_code,
        stores ( store_name ),
        order_items (
          product_id,
          product_name,
          product_price,
          quantity,
          selected_options
        )
      `)
      .in('store_id', ids)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
  } else if (effectiveRole === 'courier') {
    query = supabase
      .from('orders')
      .select(`
        id,
        order_number,
        status,
        payment_status,
        subtotal,
        delivery_fee,
        tax,
        total_amount,
        payment_method,
        delivery_address,
        created_at,
        updated_at,
        store_id,
        stores ( store_name ),
        order_items (
          product_name,
          quantity
        )
      `)
      .eq('courier_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
  } else {
    return { orders: [], role: effectiveRole };
  }

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) throw new Error(error.message || 'Failed to fetch orders');
  // So the customer app knows when a late order becomes cancellable.
  if (effectiveRole === 'customer') await attachLateCancel(supabase, data || []);
  // Stores see their own money: items at their own prices (DOT's markup off,
  // no delivery fee), and what they earn from the order.
  if (effectiveRole === 'merchant') {
    await attachBranchNames(supabase, data || []);
    (data || []).forEach((o) => {
      o.store_amount = storePriceTotal(o.subtotal);
      o.merchant_earnings = computeSubtotalSplit(o.subtotal).merchantEarnings;
    });
  }
  return { orders: data || [], role: effectiveRole };
}

/**
 * Get wallet transactions for the current user (any role).
 */
export async function getWalletTransactionsForUser(userId, options = {}) {
  if (!userId || !supabase) throw new Error('userId required and server must be configured');

  const { limit = 50, offset = 0, userType = null } = options;
  let query = supabase
    .from('wallet_transactions')
    .select('id, user_type, transaction_type, amount, balance_after, description, reference_id, status, created_at')
    .eq('user_id', userId);

  // A single account can hold multiple roles (e.g. merchant + courier); without
  // this, a courier's delivery payout row would also show up on that same
  // person's Merchant Wallet screen (and vice versa) since both share one
  // user_id. Callers pass their own role so each wallet only shows its own money.
  if (userType) {
    query = query.eq('user_type', userType);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch wallet transactions');
  return data || [];
}

/**
 * Get payments for the current user. Payments table is customer_id; merchants/couriers
 * see earnings via wallet_transactions or order totals.
 */
export async function getPaymentsForUser(userId, options = {}) {
  if (!userId || !supabase) throw new Error('userId required and server must be configured');

  const profile = await getProfile(userId);
  if (!profile) return [];

  // Payments are always keyed by customer_id — a multi-role account (e.g.
  // primary role 'merchant' who has also placed customer orders) still has
  // real rows here even though profile.role isn't 'customer'. Matches the
  // resolveEffectiveRole() capability check used by getOrdersForUser above,
  // instead of hard-gating on the account's primary role.
  if (profile.role !== 'customer') {
    const { data: customerRow } = await supabase
      .from('customers')
      .select('id')
      .eq('id', userId)
      .maybeSingle();
    if (!customerRow) return [];
  }

  const { limit = 50, offset = 0 } = options;
  const { data, error } = await supabase
    .from('payments')
    .select(`
      id,
      order_id,
      amount,
      currency,
      payment_method,
      payment_provider,
      transaction_id,
      status,
      created_at,
      orders (
        order_number,
        stores (
          store_name
        )
      )
    `)
    .eq('customer_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw new Error(error.message || 'Failed to fetch payments');
  return data || [];
}

/**
 * Resolve a courier's dedicated profile photo, uploaded during courier
 * onboarding/verification (courier_documents, document_type='profile_photo').
 * This is distinct from — and preferred over — user_profiles.profile_photo,
 * which is the generic account photo shared across whatever roles a user has
 * (e.g. a courier who is also a customer on the same account). Falls back to
 * null (never throws) so callers can fall back to the generic profile photo.
 */
export async function resolveCourierProfilePhotoUrl(courierId) {
  if (!courierId || !supabase) return null;
  const { data: courierDocs } = await supabase
    .from('courier_documents')
    .select('document_type, document_url, created_at')
    .eq('courier_id', courierId)
    .eq('document_type', 'profile_photo')
    .order('created_at', { ascending: false })
    .limit(1);
  const courierProfileDoc =
    Array.isArray(courierDocs) && courierDocs.length > 0 ? courierDocs[0] : null;
  if (!courierProfileDoc?.document_url) return null;

  try {
    const rawUrl = courierProfileDoc.document_url;
    const u = new URL(rawUrl);
    const parts = u.pathname.split('/').filter(Boolean);
    const objectIdx = parts.findIndex((p) => p === 'object');
    if (objectIdx === -1) return rawUrl;

    const afterObject = parts.slice(objectIdx + 1);
    // getPublicUrl() always produces /object/public/{bucket}/… even for private buckets.
    // We must always attempt a signed URL — a private bucket URL is inaccessible without one.
    const knownAccessTypes = ['public', 'sign', 'authenticated'];
    const hasAccessType = knownAccessTypes.includes(afterObject[0]);
    const bucket = hasAccessType ? afterObject[1] : afterObject[0];
    const pathParts = hasAccessType ? afterObject.slice(2) : afterObject.slice(1);
    const path = decodeURIComponent(pathParts.join('/'));
    if (!bucket || !path) return rawUrl;

    // 7-day expiry — long enough to survive app restarts; refreshed on every fetch
    const { data: signed, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 604800);
    if (signed?.signedUrl) return signed.signedUrl;

    // Fallback: if bucket is genuinely public the raw URL works; private buckets will be blank
    console.warn('[resolveCourierProfilePhotoUrl] createSignedUrl failed:', signErr?.message, '— bucket:', bucket, 'path:', path);
    return rawUrl;
  } catch (e) {
    console.warn('[resolveCourierProfilePhotoUrl] URL parse error:', e?.message);
    return courierProfileDoc.document_url;
  }
}

/**
 * Get full "me" payload: profile + roles list + role-specific rows for every role the user has.
 * Multi-role: one user can have customer, merchant, courier; all data returned so app can switch without re-fetching.
 */
export async function getFullUserMe(userId) {
  if (!userId || !supabase) throw new Error('userId required and server must be configured');

  const profile = await getProfile(userId);
  if (!profile) return null;

  const roles = await getRoles(userId);
  const result = { profile, roles: roles.length > 0 ? roles : (profile.role ? [profile.role] : []) };

  // Use user_profiles.email as canonical email. Merchant onboarding no longer writes to this
  // column, so it reflects the user's own email (or null for phone-only accounts).
  result.auth_email = profile.email ?? null;

  // Wallet balance is kept fully separate per role — a dual-role account
  // (e.g. merchant + courier) never has those two balances added together.
  // Returned as { customer, merchant, courier }, one key per role the user
  // actually holds, so screens read the specific role's balance rather than
  // a single ambiguous number.
  result.wallet_balance = await getWalletBalances(userId, result.roles);

  if (result.roles.includes('customer')) {
    const { data } = await supabase.from('customers').select('*').eq('id', userId).single();
    result.customer = data || null;
  }
  if (result.roles.includes('merchant')) {
    const { data: merchant } = await supabase
      .from('merchants')
      .select('*')
      .eq('id', userId)
      .single();
    result.merchant = merchant || null;
    const storeSelect =
      'id, store_name, logo, banner_url, description, phone, email, address_line1, address_line2, city, state_province, postal_code, country, latitude, longitude, is_open, is_active, operating_hours, delivery_radius_km';
    let storeResult = await supabase
      .from('stores')
      .select(storeSelect)
      .eq('merchant_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (storeResult.error) {
      storeResult = await supabase
        .from('stores')
        .select('id, store_name, logo, is_open, is_active, operating_hours, city, address_line1')
        .eq('merchant_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    }
    result.store = storeResult.data || null;
  }
  if (result.roles.includes('courier')) {
    const { data: courierRow } = await supabase.from('couriers').select('*').eq('id', userId).single();
    result.courier = courierRow || null;
    result.courier_profile_photo_url = await resolveCourierProfilePhotoUrl(userId);
  }

  return result;
}

const TERMINAL_ORDER_STATUSES = new Set(['delivered', 'cancelled', 'refunded']);

/** Sum total_amount across all orders for stores (paginated; accurate for KPIs). */
/** Orders that count towards a store's earnings: paid, and not cancelled or refunded. */
const NOT_EARNED_STATUSES = new Set(['cancelled', 'refunded']);
function orderEarns(o) {
  return o?.payment_status === 'paid' && !NOT_EARNED_STATUSES.has(String(o?.status || '').toLowerCase());
}

/** The order's items at the store's own prices: the customer subtotal without DOT's markup. */
function storePriceTotal(subtotal) {
  return money((Number(subtotal) || 0) / (1 + getPlatformMarkupRate()));
}

/**
 * What the stores earned: paid, not-cancelled orders, at the store's own
 * prices less any commission. Never the customer's total (that includes the
 * delivery fee and DOT's markup).
 */
async function sumStoreEarnings(storeIds) {
  if (!storeIds.length || !supabase) return { earnings: 0, earningOrders: 0 };
  let earnings = 0;
  let earningOrders = 0;
  let from = 0;
  const pageSize = 2000;
  for (;;) {
    const { data, error } = await supabase
      .from('orders')
      .select('subtotal, payment_status, status')
      .in('store_id', storeIds)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message || 'Failed to sum store earnings');
    const rows = data || [];
    for (const row of rows) {
      if (!orderEarns(row)) continue;
      earnings += computeSubtotalSplit(row.subtotal).merchantEarnings;
      earningOrders += 1;
    }
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return { earnings: money(earnings), earningOrders };
}

/** Count non-terminal orders for stores (paginated). */
async function countOpenOrdersForStores(storeIds) {
  if (!storeIds.length || !supabase) return 0;
  let open = 0;
  let from = 0;
  const pageSize = 2000;
  for (;;) {
    const { data, error } = await supabase
      .from('orders')
      .select('status')
      .in('store_id', storeIds)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message || 'Failed to count open orders');
    const rows = data || [];
    for (const row of rows) {
      const s = String(row.status ?? '').toLowerCase();
      if (s && !TERMINAL_ORDER_STATUSES.has(s)) open += 1;
    }
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return open;
}

/**
 * Dashboard stats for merchant: KPIs, revenue by day, best-selling products, category counts.
 * All data from DB for the merchant's stores.
 */
export async function getMerchantDashboardStats(userId) {
  if (!userId || !supabase) throw new Error('userId required and server must be configured');

  // Match /users/me/orders?role=merchant: capability is store ownership, not user_profiles.role.
  // Multi-role users (e.g. primary role courier) still own stores and must see real KPIs.
  const { data: storeRows } = await supabase
    .from('stores')
    .select('id')
    .eq('merchant_id', userId);
  const storeIds = (storeRows || []).map((s) => s.id);
  if (storeIds.length === 0) {
    return {
      totalSales: 0,
      totalOrders: 0,
      avgOrderValue: 0,
      openOrders: 0,
      netEarnings: 0,
      platformFees: 0,
      revenueByDay: buildEmptyRevenueByDay(),
      bestProducts: [],
      categoryCounts: [],
    };
  }

  const [{ count: orderCountExact, error: countError }, { earnings: totalSales, earningOrders }, openOrders] = await Promise.all([
    supabase.from('orders').select('id', { count: 'exact', head: true }).in('store_id', storeIds),
    sumStoreEarnings(storeIds),
    countOpenOrdersForStores(storeIds),
  ]);

  if (countError) throw new Error(countError.message || 'Failed to count orders for dashboard');

  const totalOrders = typeof orderCountExact === 'number' ? orderCountExact : 0;
  // totalSales is the store's earnings (see sumStoreEarnings); the average is
  // per paid order, so unpaid and cancelled orders don't drag it down.
  const avgOrderValue = earningOrders > 0 ? money(totalSales / earningOrders) : 0;

  // Recent orders for charts & best sellers (no 90-day cutoff — that hid real totals vs order queue).
  const { data: orders, error: ordersError } = await supabase
    .from('orders')
    .select(
      `
      id,
      status,
      total_amount,
      subtotal,
      payment_status,
      created_at,
      order_items (
        product_id,
        quantity
      )
    `
    )
    .in('store_id', storeIds)
    .order('created_at', { ascending: false })
    .limit(8000);

  if (ordersError) throw new Error(ordersError.message || 'Failed to fetch orders for dashboard');
  const orderList = orders || [];

  const revenueByDay = buildRevenueByDay(orderList);

  // Real net earnings vs. what DOT kept (15% markup + any commission), for
  // paid orders only — matches exactly what's actually in the merchant's wallet.
  let netEarnings = 0;
  let platformFees = 0;
  orderList.forEach((o) => {
    if (!orderEarns(o)) return;
    const { merchantEarnings, platformCommission } = computeSubtotalSplit(o.subtotal);
    netEarnings += merchantEarnings;
    platformFees += platformCommission;
  });
  netEarnings = money(netEarnings);
  platformFees = money(platformFees);

  const soldByProductId = {};
  orderList.forEach((o) => {
    const items = o.order_items || [];
    items.forEach((item) => {
      const pid = item.product_id;
      if (pid) {
        soldByProductId[pid] = (soldByProductId[pid] || 0) + (Number(item.quantity) || 0);
      }
    });
  });

  const { data: productsData, error: productsError } = await supabase
    .from('products')
    .select(
      `
      id,
      name,
      price,
      is_available,
      image_url,
      product_categories ( name )
    `
    )
    .in('store_id', storeIds);

  if (productsError) throw new Error(productsError.message || 'Failed to fetch products for dashboard');
  const productsList = productsData || [];

  const categoryName = (p) =>
    (Array.isArray(p.product_categories)
      ? p.product_categories[0]?.name
      : p.product_categories?.name) || 'Uncategorized';

  const categoryCountsMap = {};
  productsList.forEach((p) => {
    const c = categoryName(p).trim() || 'Uncategorized';
    categoryCountsMap[c] = (categoryCountsMap[c] || 0) + 1;
  });
  const categoryCounts = Object.entries(categoryCountsMap).map(([name, value]) => ({
    name,
    value,
  }));

  const bestProducts = productsList
    .map((p) => ({
      id: p.id,
      name: p.name || '—',
      price: p.price,
      sold: soldByProductId[p.id] ?? 0,
      is_available: p.is_available,
      image_url: p.image_url,
    }))
    .sort((a, b) => b.sold - a.sold)
    .slice(0, 8)
    .map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      sold: p.sold,
      soldLabel: p.sold > 0 ? `${p.sold} pcs` : '—',
      status: p.is_available === false ? 'Out of Stock' : 'In Stock',
      statusClass: p.is_available === false ? 'status-out' : 'status-in',
      image: p.image_url,
    }));

  return {
    totalSales,
    totalOrders,
    avgOrderValue,
    openOrders,
    // Net of the 15% platform markup and any commission — what actually
    // landed (or will land) in the wallet, vs. what DOT kept, for paid orders.
    netEarnings,
    platformFees,
    revenueByDay,
    bestProducts,
    categoryCounts: categoryCounts.length
      ? categoryCounts
      : [{ name: 'No categories', value: 1 }],
  };
}

function buildEmptyRevenueByDay() {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      revenue: 0,
      netIncome: 0,
    });
  }
  return days;
}

function buildRevenueByDay(orders) {
  const now = new Date();
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      revenue: 0,
      netIncome: 0,
    });
  }
  orders.forEach((o) => {
    const created = (o.created_at || '').toString().slice(0, 10);
    const row = days.find((d) => d.date === created);
    if (!row) return;
    if (NOT_EARNED_STATUSES.has(String(o.status || '').toLowerCase())) return;
    // Revenue: the day's orders at the store's own prices (no markup, no
    // delivery fee). Net income: what was actually paid into the wallet,
    // after any commission.
    row.revenue += storePriceTotal(o.subtotal);
    if (orderEarns(o)) {
      row.netIncome += computeSubtotalSplit(o.subtotal).merchantEarnings;
    }
  });
  days.forEach((d) => { d.revenue = money(d.revenue); d.netIncome = money(d.netIncome); });
  return days;
}

function money(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
