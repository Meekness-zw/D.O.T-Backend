import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const pushes = [];
let profiles = [];
let devices = [];
let onlineCouriers = 2;
let tickets = null;

const fakeSupabase = {
  from(table) {
    const q = {
      _in: null,
      _col: null,
      _or: null,
      _delete: false,
      select() { return q; },
      update() { q._update = true; return q; },
      // This file runs without the team_order_alerts table (see teamOrderAlertRetry.test.mjs).
      insert() { return Promise.resolve({ error: { code: 'PGRST205', message: 'no table' } }); },
      delete() { q._delete = true; return q; },
      eq() { return q; },
      in(col, values) { q._col = col; q._in = values; return q; },
      or(filter) { q._or = filter; return q; },
      then(resolve, reject) {
        if (table === 'couriers') return resolve({ count: onlineCouriers, error: null });
        if (table === 'user_profiles') {
          if (q._or) {
            // phone.ilike.*7*7*1… → a regex over the stored number
            const res = q._or.split(',').map((f) => new RegExp(f.replace('phone.ilike.', '').replace(/\*/g, '.*') + '$'));
            return resolve({ data: profiles.filter((p) => res.some((r) => r.test(p.phone || ''))), error: null });
          }
          return resolve({ data: profiles.filter((p) => q._in.includes(p[q._col])), error: null });
        }
        if (table === 'user_push_tokens') {
          if (q._delete) { devices = devices.filter((d) => !q._in.includes(d.token)); return resolve({ error: null }); }
          return resolve({ data: devices.filter((d) => q._in.includes(d.user_id)), error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return q;
  },
};

mock.module('axios', {
  defaultExport: {
    async post(url, payload) {
      pushes.push({ url, payload });
      return { data: { data: tickets ?? payload.map(() => ({ status: 'ok' })) } };
    },
  },
});

const { alertDotTeam, alertDotTeamNewOrder, phoneVariants, newOrderText } = await import('../src/teamOrderAlert.js');

beforeEach(() => {
  pushes.length = 0;
  tickets = null;
  onlineCouriers = 2;
  process.env.DOT_ORDER_ALERT_PHONES = '0771 234 567';
  process.env.DOT_ORDER_ALERT_EMAILS = '';
  devices = [];
  profiles = [
    { id: 'team', phone: '+263771234567', push_token: 'ExponentPushToken[team]' },
    { id: 'someone-else', phone: '+263779999999', push_token: 'ExponentPushToken[other]' },
  ];
});

test('phone variants cover +263, 263 and 0 formats', () => {
  assert.deepEqual(phoneVariants('+263771234567').sort(), ['+263771234567', '0771234567', '263771234567'].sort());
});

test('a paid order pops up on the team account only, as audience "all"', async () => {
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'o1', orderNumber: '1042', storeName: 'Bakers Inn', totalAmount: 12.5 });
  assert.deepEqual(r, { sent: 1, failed: 0 });
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].url, 'https://exp.host/--/api/v2/push/send');
  const [msg] = pushes[0].payload;
  assert.equal(msg.to, 'ExponentPushToken[team]');
  assert.equal(msg.title, 'New order #1042');
  assert.equal(msg.body, 'Bakers Inn · US$12.50. Paid, waiting for the store to accept. Riders online: 2.');
  assert.equal(msg.priority, 'high');
  assert.equal(msg.sound, 'default');
  assert.equal(msg.data.audience, 'all');
  assert.equal(msg.data.type, 'team_new_order');
});

test('the same order only alerts once (repeat payment callbacks)', async () => {
  await alertDotTeamNewOrder(fakeSupabase, { orderId: 'dup', orderNumber: '7' });
  const again = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'dup', orderNumber: '7' });
  assert.equal(again.duplicate, true);
  assert.equal(pushes.length, 1);
});

test('store-accepted and rider-dropped alerts are popups too', async () => {
  await alertDotTeam(fakeSupabase, { orderNumber: '55', storeName: 'Spar' });
  await alertDotTeam(fakeSupabase, { orderNumber: '55', storeName: 'Spar', reopened: true });
  assert.equal(pushes[0].payload[0].title, 'Order needs a rider');
  assert.equal(pushes[0].payload[0].body, 'Order #55 at Spar needs a rider. Riders online: 2.');
  assert.equal(pushes[1].payload[0].title, 'Order back open');
});

test('nothing is sent when DOT_ORDER_ALERT_PHONES is unset', async () => {
  process.env.DOT_ORDER_ALERT_PHONES = '';
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'o2', orderNumber: '2' });
  assert.deepEqual(r, { sent: 0, failed: 0 });
  assert.equal(pushes.length, 0);
});

test('no push when the team account has never saved a push token', async () => {
  profiles[0].push_token = null;
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'o3', orderNumber: '3' });
  assert.deepEqual(r, { sent: 0, failed: 0 });
  assert.equal(pushes.length, 0);
});

test('a rejected Expo ticket is counted as failed, and never throws', async () => {
  tickets = [{ status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }];
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'o4', orderNumber: '4' });
  assert.deepEqual(r, { sent: 0, failed: 1 });
});

test('amount is left out when unknown', () => {
  assert.equal(newOrderText({ orderNumber: '9', storeName: 'Spar' }).body, 'Spar. Paid, waiting for the store to accept.');
});

test('every phone the team account is signed in on gets the alert', async () => {
  devices = [
    { user_id: 'team', token: 'ExponentPushToken[team]' },
    { user_id: 'team', token: 'ExponentPushToken[team-second-phone]' },
    { user_id: 'someone-else', token: 'ExponentPushToken[not-team]' },
  ];
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'multi', orderNumber: '11' });
  assert.deepEqual(r, { sent: 2, failed: 0 });
  assert.deepEqual(pushes[0].payload.map((m) => m.to).sort(), ['ExponentPushToken[team-second-phone]', 'ExponentPushToken[team]']);
});

test('a team number saved with spaces on the account is still found', async () => {
  profiles[0].phone = '+263 77 123 4567';
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'spaced', orderNumber: '12' });
  assert.deepEqual(r, { sent: 1, failed: 0 });
  assert.equal(pushes[0].payload[0].to, 'ExponentPushToken[team]');
});

test('team accounts can be listed by email too', async () => {
  process.env.DOT_ORDER_ALERT_PHONES = '';
  process.env.DOT_ORDER_ALERT_EMAILS = 'Ops@DOT.test';
  profiles.push({ id: 'ops', phone: null, email: 'ops@dot.test', push_token: 'ExponentPushToken[ops]' });
  const r = await alertDotTeamNewOrder(fakeSupabase, { orderId: 'email', orderNumber: '13' });
  assert.deepEqual(r, { sent: 1, failed: 0 });
  assert.equal(pushes[0].payload[0].to, 'ExponentPushToken[ops]');
});

test('a phone that no longer has the app is forgotten', async () => {
  devices = [{ user_id: 'team', token: 'ExponentPushToken[gone]' }];
  profiles[0].push_token = null;
  tickets = [{ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }];
  await alertDotTeamNewOrder(fakeSupabase, { orderId: 'gone', orderNumber: '14' });
  assert.equal(devices.length, 0);
});
