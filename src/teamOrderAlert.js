/**
 * Alerts the DOT team about orders with a push notification (a popup on the
 * phone, with sound) instead of an SMS, which was not always arriving.
 *
 * Who gets it: every DOT app account whose phone number or email is listed in
 *   DOT_ORDER_ALERT_PHONES   e.g. "+263771234567" (comma-separate several)
 *   DOT_ORDER_ALERT_EMAILS   e.g. "ops@deliveryontime.org" (optional)
 * on the server (Render → Environment), on every phone that account is signed
 * in to the DOT app on with notifications allowed. The alert pops up whichever
 * role the account is signed in as.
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

/** Where tapping a team alert goes: the management site (stores DOT manages). */
export function teamDashboardUrl() {
  return String(process.env.DOT_TEAM_DASHBOARD_URL || '').trim() || 'https://management.deliveryontime.co.zw/team';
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

export function teamAlertEmails() {
  return String(process.env.DOT_ORDER_ALERT_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));
}

/** The last 9 digits identify a Zimbabwe number whichever way it was typed. */
const phoneKey = (raw) => String(raw || '').replace(/\D/g, '').slice(-9);

const isExpoToken = (t) => typeof t === 'string' && /^Expo(nent)?PushToken\[/.test(t);

function isMissingTable(error) {
  return /42P01|PGRST205/.test(`${error?.code || ''} ${error?.message || ''}`);
}

/**
 * The team accounts and every phone they are signed in on.
 * Accounts are found by phone (any format: "+263 77 123 4567", "0771234567",
 * "263771234567") or by email (DOT_ORDER_ALERT_EMAILS).
 */
export async function teamRecipients(supabase) {
  const phones = teamAlertPhones();
  const emails = teamAlertEmails();
  const accounts = new Map();
  if (!supabase || (!phones.length && !emails.length)) return { phones, emails, accounts: [], tokens: [] };

  if (phones.length) {
    const keys = new Set(phones.map(phoneKey));
    // Exact formats first, then a loose match that allows spaces/dashes in the
    // stored number; both are checked again on the last 9 digits below.
    const loose = [...keys].map((k) => `phone.ilike.*${k.split('').join('*')}`).join(',');
    const [exact, fuzzy] = await Promise.all([
      supabase.from('user_profiles').select('id, phone, email, push_token').in('phone', phones.flatMap(phoneVariants)),
      supabase.from('user_profiles').select('id, phone, email, push_token').or(loose),
    ]);
    if (exact.error && fuzzy.error) console.warn('[TeamOrderAlert] account lookup failed:', exact.error.message);
    for (const p of [...(exact.data || []), ...(fuzzy.data || [])]) {
      if (keys.has(phoneKey(p.phone))) accounts.set(p.id, p);
    }
  }
  if (emails.length) {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, phone, email, push_token')
      .in('email', emails);
    if (error) console.warn('[TeamOrderAlert] email lookup failed:', error.message);
    for (const p of data || []) accounts.set(p.id, p);
  }

  const list = [...accounts.values()].map((a) => ({ ...a, devices: new Set(isExpoToken(a.push_token) ? [a.push_token] : []) }));
  if (list.length) {
    // Every phone each account is signed in on (not just the last one).
    const { data, error } = await supabase
      .from('user_push_tokens')
      .select('token, user_id')
      .in('user_id', list.map((a) => a.id));
    if (error && !isMissingTable(error)) console.warn('[TeamOrderAlert] device lookup failed:', error.message);
    for (const row of data || []) {
      const acc = list.find((a) => a.id === row.user_id);
      if (acc && isExpoToken(row.token)) acc.devices.add(row.token);
    }
  }

  const accountsOut = list.map((a) => ({ id: a.id, phone: a.phone, email: a.email, devices: [...a.devices] }));
  const tokens = [...new Set(accountsOut.flatMap((a) => a.devices))];
  if (!accountsOut.length) {
    console.warn('[TeamOrderAlert] no DOT app account has the number(s)/email(s) in DOT_ORDER_ALERT_PHONES / DOT_ORDER_ALERT_EMAILS');
  }
  for (const a of accountsOut) {
    if (!a.devices.length) {
      console.warn(`[TeamOrderAlert] team account ${a.phone || a.email} has no phone signed in with notifications allowed`);
    }
  }
  return { phones, emails, accounts: accountsOut, tokens };
}

async function teamPushTokens(supabase) {
  try {
    return (await teamRecipients(supabase)).tokens;
  } catch (err) {
    console.warn('[TeamOrderAlert] recipient lookup failed:', err?.message);
    return [];
  }
}

/** A phone that uninstalled the app or signed out elsewhere: stop sending to it. */
async function forgetDeadTokens(supabase, tokens) {
  if (!tokens.length) return;
  await supabase.from('user_push_tokens').delete().in('token', tokens).then(() => {}, () => {});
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
  if (!supabase || (!teamAlertPhones().length && !teamAlertEmails().length)) return result;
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
    const dead = [];
    (res.data?.data || []).forEach((ticket, i) => {
      if (ticket?.status === 'ok') {
        result.sent += 1;
      } else {
        result.failed += 1;
        if (ticket?.details?.error === 'DeviceNotRegistered' && tokens[i]) dead.push(tokens[i]);
        console.warn('[TeamOrderAlert] push rejected:', ticket?.message, ticket?.details?.error || '');
      }
    });
    await forgetDeadTokens(supabase, dead);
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

/** Admin: who would get an order alert right now, and a test alert. */
export function registerTeamAlertRoutes(app, requireAdmin) {
  app.get('/admin/team-alerts/status', requireAdmin, async (req, res) => {
    try {
      const r = await teamRecipients(globalSupabase());
      const accounts = r.accounts;
      const byKey = (p) => accounts.filter((a) => phoneKey(a.phone) === phoneKey(p));
      return res.json({
        phones: r.phones.map((p) => ({ phone: p, accounts: byKey(p).length, devices: byKey(p).reduce((n, a) => n + a.devices.length, 0) })),
        emails: r.emails.map((e) => {
          const hit = accounts.filter((a) => String(a.email || '').toLowerCase() === e);
          return { email: e, accounts: hit.length, devices: hit.reduce((n, a) => n + a.devices.length, 0) };
        }),
        devices: r.tokens.length,
      });
    } catch (error) {
      return res.status(500).json({ error: 'Could not check order alerts', details: error.message });
    }
  });

  app.post('/admin/team-alerts/test', requireAdmin, async (req, res) => {
    const result = await pushToTeam(globalSupabase(), {
      title: 'Test order alert',
      body: 'If you can see this, new order alerts will reach this phone.',
      data: { type: 'team_test_alert' },
    });
    return res.json(result);
  });
}

let supabaseRef = null;
/** server.js hands over its Supabase client for the admin routes. */
export function setTeamAlertSupabase(client) { supabaseRef = client; }
function globalSupabase() { return supabaseRef; }
