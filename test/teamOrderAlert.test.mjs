import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const pushes = [];
let profiles = [];
let onlineCouriers = 2;
let tickets = null;

const fakeSupabase = {
  from(table) {
    const q = {
      _in: null,
      select() { return q; },
      eq() { return q; },
      in(_col, values) { q._in = values; return q; },
      then(resolve) {
        if (table === 'couriers') return resolve({ count: onlineCouriers, error: null });
        if (table === 'user_profiles') {
          return resolve({ data: profiles.filter((p) => q._in.includes(p.phone)), error: null });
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
