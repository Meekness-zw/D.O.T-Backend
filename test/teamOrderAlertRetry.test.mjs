import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

// A small in-memory database with just the query calls teamOrderAlert uses.
let db;
let failTables;
const toRe = (f) => new RegExp(`${f.replace('phone.ilike.', '').replace(/\*/g, '.*')}$`);
const supabase = {
  from(table) {
    const filters = [];
    let op = 'select'; let payload; let single = false;
    const q = {
      select() { return q; },
      insert(v) { op = 'insert'; payload = [v]; return q; },
      upsert(v) { op = 'upsert'; payload = [v].flat(); return q; },
      update(v) { op = 'update'; payload = v; return q; },
      delete() { op = 'delete'; return q; },
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      neq(c, v) { filters.push((r) => r[c] !== v); return q; },
      in(c, v) { filters.push((r) => v.includes(r[c])); return q; },
      gte(c, v) { filters.push((r) => r[c] >= v); return q; },
      lte(c, v) { filters.push((r) => r[c] <= v); return q; },
      not(c, _o, v) { filters.push((r) => !v.slice(1, -1).split(',').includes(r[c])); return q; },
      or(f) { const res = f.split(',').map(toRe); filters.push((r) => res.some((x) => x.test(r.phone || ''))); return q; },
      order() { return q; },
      limit() { return q; },
      maybeSingle() { single = true; return q; },
      then(resolve) {
        if (failTables.has(table)) return resolve({ data: null, error: { code: '500', message: 'db down' } });
        const rows = db[table] || (db[table] = []);
        if (op === 'insert' || op === 'upsert') {
          for (const v of payload) {
            if (rows.some((r) => r.order_id === v.order_id)) {
              if (op === 'insert') return resolve({ error: { code: '23505', message: 'duplicate' } });
            } else rows.push({ sent_tokens: [], created_at: new Date().toISOString(), ...v });
          }
          return resolve({ error: null });
        }
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'update') hit.forEach((r) => Object.assign(r, payload));
        if (op === 'delete') db[table] = rows.filter((r) => !hit.includes(r));
        const data = hit.map((r) => ({ ...r }));
        return resolve({ data: single ? data[0] || null : data, count: 0, error: null });
      },
    };
    return q;
  },
};

let sends; let respond; let receipts;
mock.module('axios', {
  defaultExport: {
    async post(url, payload) {
      if (url.endsWith('getReceipts')) return { data: { data: receipts } };
      const tokens = payload.map((m) => m.to);
      sends.push(tokens);
      return { data: { data: respond(tokens) } };
    },
  },
});
const { alertDotTeamNewOrder, sweepTeamAlerts } = await import('../src/teamOrderAlert.js');

const T = (n) => `ExponentPushToken[${n}]`;
const ok = (tokens) => tokens.map((t) => ({ status: 'ok', id: `ticket-${t}` }));
const ledger = (id) => db.team_order_alerts.find((r) => r.order_id === id);
const makeDue = (id) => { ledger(id).next_attempt_at = new Date(0).toISOString(); };
const order = { orderId: 'o1', orderNumber: '1', storeName: 'Spar', totalAmount: 5 };

beforeEach(() => {
  process.env.DOT_ORDER_ALERT_PHONES = '0771234567';
  process.env.DOT_ORDER_ALERT_EMAILS = '';
  sends = []; respond = ok; receipts = {}; failTables = new Set();
  db = {
    user_profiles: [{ id: 'team', phone: '+263771234567', push_token: T('a') }],
    user_push_tokens: ['a', 'b', 'c'].map((n) => ({ token: T(n), user_id: 'team' })),
    team_order_alerts: [], orders: [], stores: [{ id: 's', store_name: 'Spar' }], couriers: [],
  };
});

test('every phone on the account gets it, once, however often payment is confirmed', async () => {
  const [x, y] = await Promise.all([alertDotTeamNewOrder(supabase, order), alertDotTeamNewOrder(supabase, order)]);
  assert.equal([x, y].filter((r) => r.duplicate).length, 1);
  assert.deepEqual(sends, [[T('a'), T('b'), T('c')]]);
  assert.equal(ledger('o1').status, 'sent');
});

test('more than 100 phones are all sent to', async () => {
  db.user_push_tokens = Array.from({ length: 230 }, (_, i) => ({ token: T(i), user_id: 'team' }));
  await alertDotTeamNewOrder(supabase, order);
  assert.ok(sends.every((b) => b.length <= 100));
  assert.equal(new Set(sends.flat()).size, 231);
});

test('a phone that failed is retried alone; the others are not sent it twice', async () => {
  respond = (tokens) => tokens.map((t) => (t === T('b') ? { status: 'error', message: 'rate' } : { status: 'ok' }));
  await alertDotTeamNewOrder(supabase, order);
  assert.equal(ledger('o1').status, 'pending');
  respond = ok; sends = []; makeDue('o1');
  await sweepTeamAlerts(supabase);
  assert.deepEqual(sends, [[T('b')]]);
  assert.equal(ledger('o1').status, 'sent');
});

test('Expo unreachable: the alert goes out once it is back', async () => {
  respond = () => { throw new Error('ECONNRESET'); };
  await alertDotTeamNewOrder(supabase, order);
  respond = ok; sends = []; makeDue('o1');
  await sweepTeamAlerts(supabase);
  assert.equal(sends.flat().length, 3);
});

test('one token Expo refuses does not stop the other phones', async () => {
  respond = (tokens) => {
    if (tokens.length > 1) throw Object.assign(new Error('400'), { response: { status: 400 } });
    return ok(tokens);
  };
  assert.equal((await alertDotTeamNewOrder(supabase, order)).sent, 3);
});

test('device list unavailable: the phones it could not see get it on the retry', async () => {
  failTables.add('user_push_tokens');
  await alertDotTeamNewOrder(supabase, order);
  assert.deepEqual(sends, [[T('a')]]);
  assert.equal(ledger('o1').status, 'pending');
  failTables.clear(); sends = []; makeDue('o1');
  await sweepTeamAlerts(supabase);
  assert.deepEqual(sends, [[T('b'), T('c')]]);
});

test('a paid order whose alert never started is found and sent, as one alert per group', async () => {
  const base = { store_id: 's', subtotal: 10, payment_status: 'paid', status: 'pending', created_at: new Date().toISOString() };
  db.orders = [
    { ...base, id: 'm1', order_number: '8', group_id: 'g' },
    { ...base, id: 'm2', order_number: '9', group_id: 'g' },
    { ...base, id: 'unpaid', payment_status: 'pending', status: 'awaiting_payment' },
  ];
  await sweepTeamAlerts(supabase);
  assert.equal(sends.length, 0); // grace for the normal alert
  await sweepTeamAlerts(supabase);
  await sweepTeamAlerts(supabase);
  assert.equal(sends.length, 1);
  assert.deepEqual(db.team_order_alerts.map((r) => r.status).sort(), ['covered', 'sent']);
});

test('Apple/Google refusing it later puts that phone back in line', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await alertDotTeamNewOrder(supabase, order);
  receipts = {
    [`ticket-${T('a')}`]: { status: 'ok' },
    [`ticket-${T('b')}`]: { status: 'error', message: 'too fast', details: { error: 'MessageRateExceeded' } },
    [`ticket-${T('c')}`]: { status: 'error', details: { error: 'DeviceNotRegistered' } },
  };
  t.mock.timers.tick(60 * 1000);
  for (let i = 0; i < 5; i += 1) await new Promise((r) => { setImmediate(r); });
  assert.equal(ledger('o1').status, 'pending');
  sends = []; makeDue('o1');
  await sweepTeamAlerts(supabase);
  assert.deepEqual(sends, [[T('b')]]); // c no longer has the app
});
