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
 * New-order alerts are recorded per order in team_order_alerts and retried
 * (every 30 seconds, for 2 hours) until every team phone has been sent it. The same
 * sweep picks up paid orders whose alert never started (restart, crash).
 *
 * Never throws: an order must not fail because an alert did.
 */
import axios from 'axios';
import { storeOrderAmount } from './orderPaymentSplit.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const EXPO_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };
const EXPO_BATCH = 100; // Expo refuses more per request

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
  // False when a lookup failed: some phones may be missing, so try again later.
  let complete = true;
  if (!supabase || (!phones.length && !emails.length)) return { phones, emails, accounts: [], tokens: [], complete: true };

  if (phones.length) {
    const keys = new Set(phones.map(phoneKey));
    // Exact formats first, then a loose match that allows spaces/dashes in the
    // stored number; both are checked again on the last 9 digits below.
    const loose = [...keys].map((k) => `phone.ilike.*${k.split('').join('*')}`).join(',');
    const [exact, fuzzy] = await Promise.all([
      supabase.from('user_profiles').select('id, phone, email, push_token').in('phone', phones.flatMap(phoneVariants)),
      supabase.from('user_profiles').select('id, phone, email, push_token').or(loose),
    ]);
    const lookupError = exact.error || fuzzy.error;
    if (lookupError) {
      complete = false;
      console.warn('[TeamOrderAlert] account lookup failed:', lookupError.message);
    }
    for (const p of [...(exact.data || []), ...(fuzzy.data || [])]) {
      if (keys.has(phoneKey(p.phone))) accounts.set(p.id, p);
    }
  }
  if (emails.length) {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, phone, email, push_token')
      .in('email', emails);
    if (error) {
      complete = false;
      console.warn('[TeamOrderAlert] email lookup failed:', error.message);
    }
    for (const p of data || []) accounts.set(p.id, p);
  }

  const list = [...accounts.values()].map((a) => ({ ...a, devices: new Set(isExpoToken(a.push_token) ? [a.push_token] : []) }));
  if (list.length) {
    // Every phone each account is signed in on (not just the last one).
    const { data, error } = await supabase
      .from('user_push_tokens')
      .select('token, user_id')
      .in('user_id', list.map((a) => a.id));
    if (error && !isMissingTable(error)) {
      complete = false;
      console.warn('[TeamOrderAlert] device lookup failed:', error.message);
    }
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
  return { phones, emails, accounts: accountsOut, tokens, complete };
}

async function safeRecipients(supabase) {
  try {
    return await teamRecipients(supabase);
  } catch (err) {
    console.warn('[TeamOrderAlert] recipient lookup failed:', err?.message);
    return { accounts: [], tokens: [], complete: false };
  }
}

/** The app was removed from that phone: stop sending to it. */
async function forgetDeadTokens(supabase, tokens) {
  if (!tokens.length) return;
  try {
    await supabase.from('user_push_tokens').delete().in('token', tokens);
    await supabase.from('user_profiles').update({ push_token: null, push_role: null }).in('push_token', tokens);
  } catch (err) {
    console.warn('[TeamOrderAlert] could not forget old phones:', err?.message);
  }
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

const usd = (v) => {
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) ? `US$${n.toFixed(2)}` : null;
};

/**
 * cashToCollect set: a cash order. DOT pays the store (totalAmount) now; the
 * rider collects cashToCollect from the customer.
 */
export function newOrderText({ orderNumber, storeName, totalAmount = null, onlineRiders = null, cashToCollect = null }) {
  if (cashToCollect != null) {
    const pay = usd(totalAmount);
    const collect = usd(cashToCollect);
    return {
      title: orderNumber ? `CASH order #${orderNumber}: pay the store` : 'CASH order: pay the store',
      body: `${storeName || 'A store'}: pay the store ${pay || 'its amount'} now so it can start. `
        + `The rider collects ${collect || 'the total'} cash from the customer.${ridersLine(onlineRiders)}`,
    };
  }
  const amountNum = totalAmount == null ? NaN : Number(totalAmount);
  const amount = Number.isFinite(amountNum) ? ` · US$${amountNum.toFixed(2)}` : '';
  return {
    title: orderNumber ? `New order #${orderNumber}` : 'New order',
    body: `${storeName || 'A store'}${amount}. Paid, waiting for the store to accept.${ridersLine(onlineRiders)}`,
  };
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Network trouble, rate limits and Expo outages are worth another try. */
async function expoPost(url, payload) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await axios.post(url, payload, { headers: EXPO_HEADERS, timeout: 10000 });
    } catch (err) {
      const status = err?.response?.status;
      if (attempt >= 3 || (status && status !== 429 && status < 500)) throw err;
      await wait(500 * attempt);
    }
  }
}

/** Send one message to each phone; says exactly which phones took it. */
async function sendToPhones(supabase, tokens, { title, body, data }) {
  const out = { ok: [], dead: [], failed: [], tickets: [], error: null };
  const message = (to) => ({
    to,
    title,
    body,
    sound: 'default',
    priority: 'high',
    channelId: 'default',
    // 'all' so the app shows it whichever role the team account is signed in as.
    data: { ...data, audience: 'all', url: teamDashboardUrl() },
  });
  const send = async (batch) => {
    let tickets;
    try {
      tickets = (await expoPost(EXPO_PUSH_URL, batch.map(message))).data?.data || [];
    } catch (err) {
      const status = err?.response?.status;
      // Expo refuses a whole batch over one bad token: send to each phone alone.
      if (batch.length > 1 && status >= 400 && status < 500 && status !== 429) {
        for (const token of batch) await send([token]);
        return;
      }
      out.error = err?.response?.data?.errors?.[0]?.message || err?.message || 'push failed';
      out.failed.push(...batch);
      console.warn('[TeamOrderAlert] push failed:', out.error);
      return;
    }
    batch.forEach((token, i) => {
      const ticket = tickets[i];
      if (ticket?.status === 'ok') {
        out.ok.push(token);
        if (ticket.id) out.tickets.push({ id: ticket.id, token });
        return;
      }
      if (ticket?.details?.error === 'DeviceNotRegistered') out.dead.push(token);
      else out.failed.push(token);
      out.error = ticket?.message || 'No answer from Expo for this phone';
      console.warn('[TeamOrderAlert] push rejected:', out.error, ticket?.details?.error || '');
    });
  };
  for (let i = 0; i < tokens.length; i += EXPO_BATCH) await send(tokens.slice(i, i + EXPO_BATCH));
  await forgetDeadTokens(supabase, out.dead);
  return out;
}

/**
 * Receipts say whether Apple/Google took the message ("ok" from Expo only
 * means Expo did). Returns the tickets with no receipt yet as `waiting`.
 */
async function checkReceipts(supabase, tickets) {
  const out = { delivered: [], dead: [], failed: [], waiting: [], error: null };
  for (let i = 0; i < tickets.length; i += EXPO_BATCH) {
    const batch = tickets.slice(i, i + EXPO_BATCH);
    let receipts = {};
    try {
      receipts = (await expoPost(EXPO_RECEIPTS_URL, { ids: batch.map((t) => t.id) })).data?.data || {};
    } catch (err) {
      console.warn('[TeamOrderAlert] receipt check failed:', err?.message);
    }
    for (const t of batch) {
      const receipt = receipts[t.id];
      if (!receipt) out.waiting.push(t);
      else if (receipt.status === 'ok') out.delivered.push(t.token);
      else {
        out.error = receipt.message || receipt.details?.error || 'not delivered';
        console.warn('[TeamOrderAlert] not delivered:', out.error, receipt.details?.error || '');
        (receipt.details?.error === 'DeviceNotRegistered' ? out.dead : out.failed).push(t.token);
      }
    }
  }
  await forgetDeadTokens(supabase, out.dead);
  return out;
}

const RECEIPT_CHECKS_MS = [60 * 1000, 15 * 60 * 1000];

/** Look at receipts after a minute, then 15; onFailed gets phones it missed. */
function followReceipts(supabase, tickets, onFailed, step = 0) {
  if (!tickets.length || step >= RECEIPT_CHECKS_MS.length) return;
  setTimeout(async () => {
    try {
      const r = await checkReceipts(supabase, tickets);
      if (r.failed.length) await onFailed?.(r.failed, r.error);
      followReceipts(supabase, r.waiting, onFailed, step + 1);
    } catch (err) {
      console.warn('[TeamOrderAlert] receipt follow-up failed:', err?.message);
    }
  }, RECEIPT_CHECKS_MS[step]).unref?.();
}

const teamConfigured = () => teamAlertPhones().length > 0 || teamAlertEmails().length > 0;

async function pushToTeam(supabase, message) {
  if (!supabase || !teamConfigured()) return { sent: 0, failed: 0 };
  const { tokens } = await safeRecipients(supabase);
  if (!tokens.length) return { sent: 0, failed: 0 };
  const r = await sendToPhones(supabase, tokens, message);
  followReceipts(supabase, r.tickets);
  const result = { sent: r.ok.length, failed: r.failed.length + r.dead.length };
  console.log('[TeamOrderAlert]', message.title, result);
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

// ---- New orders: recorded, and retried until every phone has been sent it ----

const LEDGER = 'team_order_alerts';
const CLAIM_MS = 2 * 60 * 1000; // a send that died midway is retried after this
const RETRY_MS = 30 * 1000;
const GIVE_UP_MS = 2 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 240;
const MISSED_WINDOW_MS = 6 * 60 * 60 * 1000;
const inFuture = (ms) => new Date(Date.now() + ms).toISOString();

/** Cash orders: what the rider collects (the whole checkout), else null. */
async function cashToCollect(supabase, orderId) {
  if (!orderId) return null;
  try {
    const { data: order } = await supabase
      .from('orders')
      .select('id, payment_method, total_amount, group_id')
      .eq('id', orderId)
      .maybeSingle();
    if (order?.payment_method !== 'cash') return null;
    let rows = [order];
    if (order.group_id) {
      const { data } = await supabase.from('orders').select('total_amount').eq('group_id', order.group_id);
      if (data?.length) rows = data;
    }
    return Math.round(rows.reduce((t, o) => t + (Number(o.total_amount) || 0), 0) * 100) / 100;
  } catch {
    return null;
  }
}

async function newOrderMessage(supabase, row) {
  const [onlineRiders, cash] = await Promise.all([
    onlineRiderCount(supabase),
    cashToCollect(supabase, row.order_id),
  ]);
  const { title, body } = newOrderText({
    orderNumber: row.order_number,
    storeName: row.store_name,
    totalAmount: row.amount,
    onlineRiders,
    cashToCollect: cash,
  });
  return {
    title,
    body,
    data: { type: 'team_new_order', orderNumber: row.order_number || null, cash: cash != null },
  };
}

async function saveAlert(supabase, orderId, fields) {
  const { error } = await supabase.from(LEDGER).update(fields).eq('order_id', orderId);
  if (error) console.warn('[TeamOrderAlert] could not record alert:', error.message);
}

/** Send a claimed alert to the phones that have not had it yet. */
async function deliverNewOrder(supabase, row) {
  const already = row.sent_tokens || [];
  const { tokens, complete } = await safeRecipients(supabase);
  const todo = tokens.filter((t) => !already.includes(t));
  const r = todo.length
    ? await sendToPhones(supabase, todo, await newOrderMessage(supabase, row))
    : { ok: [], dead: [], failed: [], tickets: [], error: null };
  const sentTokens = [...already, ...r.ok];
  const done = complete && !r.failed.length && sentTokens.length > 0;
  const lastError = done ? null : r.error || (complete ? 'No team phone is signed in with notifications allowed' : 'Could not look up the team phones');
  await saveAlert(supabase, row.order_id, {
    sent_tokens: sentTokens,
    last_error: lastError,
    ...(done
      ? { status: 'sent', sent_at: new Date().toISOString() }
      : { status: 'pending', next_attempt_at: inFuture(RETRY_MS) }),
  });
  // Apple/Google turned it down after Expo accepted it: send to those again.
  followReceipts(supabase, r.tickets, async (missed, error) => {
    const { data } = await supabase.from(LEDGER).select('sent_tokens').eq('order_id', row.order_id).maybeSingle();
    if (!data) return;
    await saveAlert(supabase, row.order_id, {
      status: 'pending',
      sent_tokens: (data.sent_tokens || []).filter((t) => !missed.includes(t)),
      last_error: error,
      next_attempt_at: new Date().toISOString(),
    });
  });
  const result = { sent: r.ok.length, failed: r.failed.length + r.dead.length };
  console.log('[TeamOrderAlert] new order', row.order_number || row.order_id, result, lastError || '');
  return result;
}

// Only used while the team_order_alerts table is not there yet.
const alertedNewOrders = new Map();

/** A customer's order has just been placed and paid. */
export async function alertDotTeamNewOrder(
  supabase,
  { orderId, orderNumber, storeName, totalAmount = null, coveredOrderIds = [] } = {},
) {
  if (!supabase || !teamConfigured()) return { sent: 0, failed: 0 };
  const row = {
    order_id: orderId,
    order_number: orderNumber == null ? null : String(orderNumber),
    store_name: storeName || null,
    amount: totalAmount,
    status: 'pending',
    attempts: 1,
    next_attempt_at: inFuture(CLAIM_MS),
  };
  // The insert is the claim: payment callbacks can repeat, and the sweep or
  // another server may be looking at the same order.
  const { error } = await supabase.from(LEDGER).insert(row);
  if (error?.code === '23505') return { sent: 0, failed: 0, duplicate: true };
  if (coveredOrderIds.length) {
    await supabase
      .from(LEDGER)
      .upsert(coveredOrderIds.map((id) => ({ order_id: id, status: 'covered' })), { onConflict: 'order_id', ignoreDuplicates: true });
  }
  if (!error) return deliverNewOrder(supabase, row);

  if (!isMissingTable(error)) console.warn('[TeamOrderAlert] could not record alert:', error.message);
  const key = orderId || orderNumber;
  for (const [k, at] of alertedNewOrders) if (Date.now() - at > 24 * 60 * 60 * 1000) alertedNewOrders.delete(k);
  if (key && alertedNewOrders.has(key)) return { sent: 0, failed: 0, duplicate: true };
  if (key) alertedNewOrders.set(key, Date.now());
  const result = await pushToTeam(supabase, await newOrderMessage(supabase, row));
  if (!result.sent && key) alertedNewOrders.delete(key); // let a repeat callback try again
  return result;
}

async function retryPending(supabase) {
  const { data, error } = await supabase
    .from(LEDGER)
    .select('order_id, order_number, store_name, amount, attempts, sent_tokens, created_at')
    .eq('status', 'pending')
    .lte('next_attempt_at', new Date().toISOString())
    .limit(50);
  if (error) {
    if (!isMissingTable(error)) console.warn('[TeamOrderAlert] retry lookup failed:', error.message);
    return false;
  }
  for (const row of data || []) {
    if (Date.now() - new Date(row.created_at).getTime() > GIVE_UP_MS || row.attempts >= MAX_ATTEMPTS) {
      console.error('[TeamOrderAlert] gave up on order', row.order_number || row.order_id);
      await saveAlert(supabase, row.order_id, { status: 'expired' });
      continue;
    }
    // Only one server wins this update, so nobody gets the retry twice.
    const { data: claimed } = await supabase
      .from(LEDGER)
      .update({ attempts: row.attempts + 1, next_attempt_at: inFuture(CLAIM_MS) })
      .eq('order_id', row.order_id)
      .eq('status', 'pending')
      .eq('attempts', row.attempts)
      .select('order_id')
      .maybeSingle();
    if (claimed) await deliverNewOrder(supabase, row);
  }
  return true;
}

// Paid orders seen without an alert on the last sweep. The normal alert gets
// one sweep's grace, since it starts a moment after the order turns paid.
let unalerted = new Set();

async function alertMissedOrders(supabase) {
  // Paid orders, and cash orders (sent to the store before any money moves).
  const recent = (column, value) => supabase
    .from('orders')
    .select('id, order_number, store_id, subtotal, group_id')
    .eq(column, value)
    .not('status', 'in', '(cancelled,awaiting_payment)')
    .gte('created_at', inFuture(-MISSED_WINDOW_MS))
    .order('created_at', { ascending: false })
    .limit(200);
  const [paid, cash] = await Promise.all([recent('payment_status', 'paid'), recent('payment_method', 'cash')]);
  const error = paid.error || cash.error;
  if (error) {
    console.warn('[TeamOrderAlert] missed-order check failed:', error.message);
    return;
  }
  const seen = new Set();
  const orders = [...(paid.data || []), ...(cash.data || [])].filter((o) => !seen.has(o.id) && seen.add(o.id));
  const ids = (orders || []).map((o) => o.id);
  if (!ids.length) { unalerted = new Set(); return; }
  const { data: rows, error: ledgerError } = await supabase.from(LEDGER).select('order_id').in('order_id', ids);
  if (ledgerError) return;
  const known = new Set((rows || []).map((r) => r.order_id));
  const missing = orders.filter((o) => !known.has(o.id));
  const due = missing.filter((o) => unalerted.has(o.id));
  unalerted = new Set(missing.map((o) => o.id));
  if (!due.length) return;

  const { data: stores } = await supabase.from('stores').select('id, store_name').in('id', [...new Set(due.map((o) => o.store_id))]);
  const nameOf = new Map((stores || []).map((x) => [x.id, x.store_name]));
  // Orders paid together (store + partner store) are one alert.
  const groups = new Map();
  for (const o of due) {
    const key = o.group_id || o.id;
    groups.set(key, [...(groups.get(key) || []), o]);
  }
  for (const group of groups.values()) {
    const [first, ...rest] = group;
    console.warn('[TeamOrderAlert] sending missed alert for order', first.order_number || first.id);
    await alertDotTeamNewOrder(supabase, {
      orderId: first.id,
      orderNumber: first.order_number,
      storeName: group.map((o) => nameOf.get(o.store_id)).filter(Boolean).join(' + '),
      totalAmount: Math.round(group.reduce((t, o) => t + storeOrderAmount(o.subtotal), 0) * 100) / 100,
      coveredOrderIds: rest.map((o) => o.id),
    });
  }
}

let sweeping = false;
/** Retry unfinished alerts, and start any that never began. */
export async function sweepTeamAlerts(supabase) {
  if (sweeping || !supabase || !teamConfigured()) return;
  sweeping = true;
  try {
    if (await retryPending(supabase)) await alertMissedOrders(supabase);
  } catch (err) {
    console.warn('[TeamOrderAlert] sweep failed:', err?.message);
  } finally {
    sweeping = false;
  }
}

let sweepTimer = null;
export function startTeamAlertSweep() {
  if (sweepTimer || process.env.NODE_ENV === 'test') return;
  sweepTimer = setInterval(() => sweepTeamAlerts(supabaseRef), RETRY_MS);
  sweepTimer.unref?.();
}

/** The latest orders and how many phones each alert went to. */
async function recentAlerts(supabase) {
  const { data, error } = await supabase
    .from(LEDGER)
    .select('order_id, order_number, store_name, status, sent_tokens, last_error, created_at')
    .neq('status', 'covered')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return { recent: [], setup_required: isMissingTable(error) };
  return {
    recent: (data || []).map(({ sent_tokens: sent, ...row }) => ({ ...row, phones: (sent || []).length })),
    setup_required: false,
  };
}

/** Test popup, waiting a few seconds to hear whether Apple/Google took it. */
async function sendTestAlert(supabase) {
  const { tokens } = await safeRecipients(supabase);
  const r = await sendToPhones(supabase, tokens, {
    title: 'Test order alert',
    body: 'If you can see this, new order alerts will reach this phone.',
    data: { type: 'team_test_alert' },
  });
  const result = { sent: r.ok.length, failed: r.failed.length + r.dead.length, confirmed: 0, error: r.error };
  let waiting = r.tickets;
  for (let i = 0; i < 4 && waiting.length; i += 1) {
    await wait(2500);
    const c = await checkReceipts(supabase, waiting);
    result.confirmed += c.delivered.length;
    result.failed += c.failed.length + c.dead.length;
    result.sent -= c.failed.length + c.dead.length;
    result.error = c.error || result.error;
    waiting = c.waiting;
  }
  return result;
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
        ...(await recentAlerts(globalSupabase())),
      });
    } catch (error) {
      return res.status(500).json({ error: 'Could not check order alerts', details: error.message });
    }
  });

  app.post('/admin/team-alerts/test', requireAdmin, async (req, res) => {
    let result;
    try {
      result = await sendTestAlert(globalSupabase());
    } catch (error) {
      return res.status(500).json({ error: 'Could not send the test', details: error.message });
    }
    return res.json(result);
  });
}

let supabaseRef = null;
/** server.js hands over its Supabase client for the admin routes. */
export function setTeamAlertSupabase(client) { supabaseRef = client; }
function globalSupabase() { return supabaseRef; }
