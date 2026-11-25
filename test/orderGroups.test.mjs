import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { collapseGroupJobs, courierGroupStops, groupPayableTotal, groupReadyForCouriers } from '../src/orderGroups.js';

let orders;

const fakeSupabase = {
  from() {
    const filters = [];
    const q = {
      select() { return q; },
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      neq(c, v) { filters.push((r) => r[c] !== v); return q; },
      in(c, vs) { filters.push((r) => vs.includes(r[c])); return q; },
      order() { return q; },
      then(resolve) {
        const rows = orders.filter((r) => filters.every((f) => f(r))).sort((a, b) => a.created_at.localeCompare(b.created_at));
        return resolve({ data: rows, error: null });
      },
    };
    return q;
  },
};

const order = (id, over = {}) => ({
  id,
  order_number: id.toUpperCase(),
  group_id: null,
  status: 'preparing',
  courier_id: null,
  courier_match_expired_at: null,
  delivery_fee: 4.99,
  total_amount: 10,
  pickup_code: '12',
  pickup_address: `${id} street`,
  pickup_latitude: -17.76,
  pickup_longitude: 31.08,
  created_at: `2026-11-25T10:00:0${id.length}`,
  stores: { store_name: `Store ${id}` },
  ...over,
});

beforeEach(() => {
  orders = [
    order('solo'),
    order('a', { group_id: 'g1', created_at: '2026-11-25T10:00:01', total_amount: 15.49 }),
    order('b', { group_id: 'g1', created_at: '2026-11-25T10:00:02', delivery_fee: 0.5, total_amount: 8.5 }),
  ];
});

test('a grouped checkout is one job, with both pickups', async () => {
  const jobs = await collapseGroupJobs(fakeSupabase, orders.map((o) => ({ ...o })));
  assert.deepEqual(jobs.map((j) => j.id), ['solo', 'a']);
  const g = jobs[1];
  assert.deepEqual(g.group_stops.map((s) => s.order_id), ['a', 'b']);
  assert.deepEqual(g.group_stops.map((s) => s.store_name), ['Store a', 'Store b']);
  assert.equal(g.delivery_fee, 5.49);
  assert.equal(g.total_amount, 23.99);
});

test('not offered until every store has accepted', async () => {
  orders[2].status = 'pending'; // store B hasn't accepted yet
  const jobs = await collapseGroupJobs(fakeSupabase, orders.filter((o) => o.status !== 'pending'));
  assert.deepEqual(jobs.map((j) => j.id), ['solo']);
  assert.equal(await groupReadyForCouriers(fakeSupabase, 'g1'), false);
});

test('a store that rejected its part drops out; the rest is offered', async () => {
  orders[1].status = 'cancelled'; // store A rejected
  const jobs = await collapseGroupJobs(fakeSupabase, orders.filter((o) => o.status !== 'cancelled'));
  assert.deepEqual(jobs.map((j) => j.id), ['solo', 'b']);
  assert.deepEqual(jobs[1].group_stops.map((s) => s.order_id), ['b']);
  assert.equal(await groupReadyForCouriers(fakeSupabase, 'g1'), true);
});

test('the customer pays the group total, minus cancelled parts', async () => {
  assert.equal(await groupPayableTotal(fakeSupabase, orders[1]), 23.99);
  assert.equal(await groupPayableTotal(fakeSupabase, orders[0]), 10);
  orders[2].status = 'cancelled';
  assert.equal(await groupPayableTotal(fakeSupabase, orders[1]), 15.49);
});

test('an accepted group lists both stops for its courier, with pickup codes', async () => {
  orders[1].courier_id = 'c1';
  orders[2].courier_id = 'c1';
  orders[2].pickup_code = '77';
  const stops = await courierGroupStops(fakeSupabase, orders[2], 'c1');
  assert.deepEqual(stops.map((s) => [s.order_id, s.pickup_code]), [['a', '12'], ['b', '77']]);
  assert.equal(await courierGroupStops(fakeSupabase, orders[0], 'c1'), null);
});
