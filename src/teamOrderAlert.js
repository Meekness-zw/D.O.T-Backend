/**
 * Alerts the DOT team about orders with a push notification (a popup on the
 * phone, with sound) instead of an SMS, which was not always arriving.
 *
 * Who gets it: every DOT app account whose phone number is listed in
 *   DOT_ORDER_ALERT_PHONES   e.g. "+263771234567" (comma-separate several)
 * on the server (Render → Environment). That account must be signed in to the
 * DOT app on its phone with notifications allowed, so the app has saved a push
 * token. The alert pops up whichever role the account is signed in as.
 *
 * When:
 *  - a customer's order is placed and paid          (alertDotTeamNewOrder)
 *  - a store accepts an order and it opens to riders (alertDotTeam)
 *  - a rider drops an order back into the pool       (alertDotTeam, reopened)
 *
 * Never throws: an order must not fail because an alert did.
 */
import axios from 'axios';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Where tapping a team alert goes: the merchant dashboard's team area (stores DOT manages). */
export function teamDashboardUrl() {
  return String(process.env.DOT_TEAM_DASHBOARD_URL || '').trim() || 'https://merchant.deliveryontime.org/team';
}

/** "+263 77 123 4567" or "0771234567" → "+263771234567". */
export function alertPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0') && digits.length === 10) return `+263${digits.slice(1)}`;
  return digits.length >= 10 ? `+${digits}` : null;
}

export function teamAlertPhones() {
  return String(process.env.DOT_ORDER_ALERT_PHONES || '')
    .split(',')
    .map(alertPhone)
    .filter(Boolean);
}

/** The ways one number may be stored on a profile: +263…, 263…, 0… */
export function phoneVariants(e164) {
  const digits = String(e164 || '').replace(/\D/g, '');
  if (!digits) return [];
  const variants = new Set([`+${digits}`, digits]);
  if (digits.startsWith('263') && digits.length === 12) variants.add(`0${digits.slice(3)}`);
  return [...variants];
}

async function teamPushTokens(supabase) {
  const phones = teamAlertPhones();
  if (!phones.length) return [];
  const { data, error } = await supabase
    .from('user_profiles')
    .select('id, phone, push_token')
    .in('phone', phones.flatMap(phoneVariants));
  if (error) {
    console.warn('[TeamOrderAlert] account lookup failed:', error.message);
    return [];
  }
  const found = data || [];
  if (!found.length) {
    console.warn('[TeamOrderAlert] no DOT app account has the number(s) in DOT_ORDER_ALERT_PHONES');
  }
  const tokens = found
    .map((p) => p.push_token)
    .filter((t) => typeof t === 'string' && t.startsWith('ExponentPushToken'));
  if (found.length && !tokens.length) {
    console.warn('[TeamOrderAlert] the team account has no push token: sign in to the DOT app on that phone and allow notifications');
  }
  return [...new Set(tokens)];
}

async function onlineRiderCount(supabase) {
  try {
    const { count } = await supabase
      .from('couriers')
      .select('id', { count: 'exact', head: true })
      .eq('is_verified', true)
      .eq('verification_status', 'approved')
      .eq('is_online', true);
    return Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
}

const ridersLine = (n) => (n == null ? '' : ` Riders online: ${n}.`);

export function teamAlertText({ orderNumber, storeName, reopened = false, onlineRiders = null }) {
  const order = orderNumber ? `#${orderNumber}` : '';
  const store = storeName || 'a store';
  const head = reopened
    ? `Order ${order} at ${store} is back open - its rider dropped it.`
    : `Order ${order} at ${store} needs a rider.`;
  return `${head.replace('  ', ' ')}${ridersLine(onlineRiders)}`;
}

export function newOrderText({ orderNumber, storeName, totalAmount = null, onlineRiders = null }) {
  const amountNum = totalAmount == null ? NaN : Number(totalAmount);
  const amount = Number.isFinite(amountNum) ? ` · US$${amountNum.toFixed(2)}` : '';
  return {
    title: orderNumber ? `New order #${orderNumber}` : 'New order',
    body: `${storeName || 'A store'}${amount}. Paid, waiting for the store to accept.${ridersLine(onlineRiders)}`,
  };
}

async function pushToTeam(supabase, { title, body, data }) {
  const result = { sent: 0, failed: 0 };
  if (!supabase || !teamAlertPhones().length) return result;
  try {
    const tokens = await teamPushTokens(supabase);
    if (!tokens.length) return result;
    const messages = tokens.map((to) => ({
      to,
      title,
      body,
      sound: 'default',
      priority: 'high',
      channelId: 'default',
      // 'all' so the app shows it whichever role the team account is signed in as.
      data: { ...data, audience: 'all', url: teamDashboardUrl() },
    }));
    const res = await axios.post(EXPO_PUSH_URL, messages, {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      timeout: 10000,
    });
    for (const ticket of res.data?.data || []) {
      if (ticket?.status === 'ok') {
        result.sent += 1;
      } else {
        result.failed += 1;
        console.warn('[TeamOrderAlert] push rejected:', ticket?.message, ticket?.details?.error || '');
      }
    }
  } catch (err) {
    console.warn('[TeamOrderAlert] push failed:', err?.message);
  }
  console.log('[TeamOrderAlert]', title, result);
  return result;
}

/** Store accepted an order (it is now open to riders), or a rider dropped it. */
export async function alertDotTeam(supabase, { orderNumber, storeName, reopened = false } = {}) {
  const onlineRiders = supabase ? await onlineRiderCount(supabase) : null;
  return pushToTeam(supabase, {
    title: reopened ? 'Order back open' : 'Order needs a rider',
    body: teamAlertText({ orderNumber, storeName, reopened, onlineRiders }),
    data: { type: 'team_order_alert', orderNumber: orderNumber || null, reopened },
  });
}

// Payment callbacks can arrive more than once for the same order; alert once.
const alertedNewOrders = new Map();
const NEW_ORDER_DEDUPE_MS = 24 * 60 * 60 * 1000;

/** A customer's order has just been placed and paid. */
export async function alertDotTeamNewOrder(supabase, { orderId, orderNumber, storeName, totalAmount = null } = {}) {
  const key = orderId || orderNumber;
  const now = Date.now();
  for (const [k, at] of alertedNewOrders) if (now - at > NEW_ORDER_DEDUPE_MS) alertedNewOrders.delete(k);
  if (key && alertedNewOrders.has(key)) return { sent: 0, failed: 0, duplicate: true };
  if (key) alertedNewOrders.set(key, now);

  const onlineRiders = supabase ? await onlineRiderCount(supabase) : null;
  const { title, body } = newOrderText({ orderNumber, storeName, totalAmount, onlineRiders });
  return pushToTeam(supabase, {
    title,
    body,
    data: { type: 'team_new_order', orderNumber: orderNumber || null },
  });
}
