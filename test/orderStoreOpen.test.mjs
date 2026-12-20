import test from 'node:test';
import assert from 'node:assert/strict';
import { getStoreOrderEligibility } from '../src/storeHours.js';
import { checkOrderStoresOpen, paidWhileStoreClosed, CLOSING_GRACE_MS } from '../src/orderStoreOpen.js';

// Harare time. 17 Dec 2026 is a Thursday.
const at = (day, time) => new Date(`2026-12-${day}T${time}:00+02:00`);
const every = (open, close) => Object.fromEntries(
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, { open, close }]),
);
const open = (oh, when) => getStoreOrderEligibility({ is_open: true, operating_hours: oh }, when).accepting;

test('a closing time typed as morning does not keep the store open overnight', () => {
  const oh = every('11:00', '09:00'); // meant 9 pm
  assert.equal(open(oh, at(17, '07:30')), false);
  assert.equal(open(oh, at(17, '10:59')), false);
  assert.equal(open(oh, at(17, '11:00')), true);
  assert.equal(open(oh, at(17, '20:59')), true);
  assert.equal(open(oh, at(17, '21:00')), false);
});

test('an opening time typed as just after midnight opens at lunchtime', () => {
  const oh = every('00:30', '17:00'); // meant 12:30
  assert.equal(open(oh, at(17, '00:45')), false);
  assert.equal(open(oh, at(17, '08:00')), false);
  assert.equal(open(oh, at(17, '12:30')), true);
  assert.equal(open(oh, at(17, '17:00')), false);
});

test('real late nights and all-day hours are untouched', () => {
  assert.equal(open(every('18:00', '02:00'), at(17, '01:30')), true);
  assert.equal(open(every('00:00', '23:59'), at(17, '03:00')), true);
  assert.equal(open(every('08:00', '20:00'), at(17, '07:59')), false);
});

// Tiny stand-in for the database: orders and stores by id / group.
function fakeDb({ orders, stores }) {
  return {
    from(table) {
      const filters = [];
      const q = {
        select() { return q; },
        eq(c, v) { filters.push((r) => r[c] === v); return q; },
        neq(c, v) { filters.push((r) => r[c] !== v); return q; },
        in(c, v) { filters.push((r) => v.includes(r[c])); return q; },
        order() { return q; },
        maybeSingle() { q.single = true; return q; },
        then(resolve) {
          if (table === 'store_branches') return resolve({ data: [], error: null });
          const rows = (table === 'orders' ? orders : stores).filter((r) => filters.every((f) => f(r)));
          return resolve({ data: q.single ? rows[0] || null : rows, error: null });
        },
      };
      return q;
    },
  };
}

const store = (id, oh, extra = {}) => ({ id, store_name: id, is_active: true, is_open: true, operating_hours: oh, ...extra });

test('an order made last night is refused when paid before the store opens', async () => {
  const db = fakeDb({
    orders: [{ id: 'o1', store_id: 's', status: 'awaiting_payment' }],
    stores: [store('s', every('10:00', '21:00'))],
  });
  const now = at(18, '07:40');
  const { closed } = await checkOrderStoresOpen(db, 'o1', now);
  assert.equal(closed.reason, 'outside_hours');
  assert.equal(closed.storeName, 's');
  assert.equal((await checkOrderStoresOpen(db, 'o1', at(18, '10:05'))).closed, null);
});

test('the store switch and the partner store count too', async () => {
  const db = fakeDb({
    orders: [
      { id: 'a', store_id: 's1', group_id: 'g', status: 'awaiting_payment' },
      { id: 'b', store_id: 's2', group_id: 'g', status: 'awaiting_payment' },
    ],
    stores: [store('s1', every('08:00', '22:00')), store('s2', every('08:00', '22:00'), { is_open: false })],
  });
  const { closed, orders } = await checkOrderStoresOpen(db, 'a', at(17, '12:00'));
  assert.equal(closed.storeName, 's2');
  assert.equal(closed.reason, 'manual_closed');
  assert.equal(orders.length, 2);
});

test('a payment started before closing may finish just after; a stale one may not', async () => {
  const db = fakeDb({
    orders: [{ id: 'o1', store_id: 's', status: 'awaiting_payment' }],
    stores: [store('s', every('10:00', '21:00'))],
  });
  const now = at(17, '21:05');
  assert.equal((await paidWhileStoreClosed(db, 'o1', at(17, '20:58'), now)).closed, null);
  const stale = await paidWhileStoreClosed(db, 'o1', new Date(now - CLOSING_GRACE_MS - 60000), now);
  assert.equal(stale.closed.reason, 'outside_hours');
  // Started yesterday evening, paid this morning: refused.
  assert.ok((await paidWhileStoreClosed(db, 'o1', at(16, '20:30'), at(17, '07:30'))).closed);
});
