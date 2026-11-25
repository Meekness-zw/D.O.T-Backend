import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  adminPartnerView,
  arePartnerStores,
  customerPartnerStores,
  distanceMeters,
  extraStopFeeUsd,
  pairOf,
  PartnerError,
  setStorePartners,
} from '../src/storePartners.js';

// Sam Levy's Village area, Harare. ~0.0009° latitude ≈ 100 m.
const STORES = [
  { id: 'a', store_name: 'Bakers Inn', latitude: -17.7600, longitude: 31.0800, is_active: true, is_open: true },
  { id: 'b', store_name: 'Spar', latitude: -17.7609, longitude: 31.0800, is_active: true, is_open: true }, // ~100 m
  { id: 'c', store_name: 'Pharmacy', latitude: -17.7627, longitude: 31.0800, is_active: true, is_open: false }, // ~300 m
  { id: 'd', store_name: 'Far Away', latitude: -17.8000, longitude: 31.0800, is_active: true, is_open: true }, // ~4.4 km
  { id: 'e', store_name: 'Closed Down', latitude: -17.7605, longitude: 31.0800, is_active: false, is_open: false }, // ~55 m
];

let db;

function fakeSupabase() {
  const query = (table) => {
    const filters = [];
    let op = 'select';
    let payload = null;
    const rows = () => db[table].filter((r) => filters.every((f) => f(r)));
    const q = {
      select() { return q; },
      eq(col, v) { filters.push((r) => r[col] === v); return q; },
      neq(col, v) { filters.push((r) => r[col] !== v); return q; },
      in(col, vs) { filters.push((r) => vs.includes(r[col])); return q; },
      or(expr) {
        const parts = expr.split(',').map((p) => p.split('.eq.'));
        filters.push((r) => parts.some(([col, v]) => r[col] === v));
        return q;
      },
      upsert(list) { op = 'upsert'; payload = list; return q; },
      delete() { op = 'delete'; return q; },
      maybeSingle() { return Promise.resolve({ data: rows()[0] || null, error: null }); },
      then(resolve) {
        if (op === 'upsert') {
          for (const row of payload) {
            if (!db[table].some((r) => r.store_a_id === row.store_a_id && r.store_b_id === row.store_b_id)) db[table].push(row);
          }
          return resolve({ error: null });
        }
        if (op === 'delete') {
          const keep = db[table].filter((r) => !filters.every((f) => f(r)));
          db[table] = keep;
          return resolve({ error: null });
        }
        return resolve({ data: rows(), error: null });
      },
    };
    return q;
  };
  return { from: query };
}

const supabase = fakeSupabase();

beforeEach(() => {
  delete process.env.PARTNER_STORE_MAX_METERS;
  delete process.env.PARTNER_EXTRA_STOP_FEE_USD;
  db = { stores: STORES.map((s) => ({ ...s })), store_partner_links: [] };
});

test('distance and pair helpers', () => {
  const d = distanceMeters(STORES[0], STORES[1]);
  assert.ok(d > 90 && d < 110, `expected ~100 m, got ${d}`);
  assert.deepEqual(pairOf('b', 'a'), { store_a_id: 'a', store_b_id: 'b' });
  assert.deepEqual(pairOf('a', 'b'), { store_a_id: 'a', store_b_id: 'b' });
});

test('extra stop fee defaults to 0.50 and can be configured', () => {
  assert.equal(extraStopFeeUsd(), 0.5);
  process.env.PARTNER_EXTRA_STOP_FEE_USD = '0.75';
  assert.equal(extraStopFeeUsd(), 0.75);
  process.env.PARTNER_EXTRA_STOP_FEE_USD = '0';
  assert.equal(extraStopFeeUsd(), 0);
});

test('admin sees only nearby stores, nearest first', async () => {
  const view = await adminPartnerView(supabase, 'a');
  assert.equal(view.max_meters, 500);
  assert.deepEqual(view.stores.map((s) => s.id), ['e', 'b', 'c']);
  assert.ok(view.stores.every((s) => s.within_limit && !s.linked));
});

test('ticking a store links both ways', async () => {
  await setStorePartners(supabase, 'a', ['b']);
  assert.deepEqual(db.store_partner_links.map(({ store_a_id, store_b_id }) => [store_a_id, store_b_id]), [['a', 'b']]);
  assert.equal((await adminPartnerView(supabase, 'b')).stores.find((s) => s.id === 'a').linked, true);
  assert.equal(await arePartnerStores(supabase, 'b', 'a'), true);
});

test('a store beyond the limit cannot be ticked', async () => {
  await assert.rejects(
    setStorePartners(supabase, 'a', ['d']),
    (err) => err instanceof PartnerError && err.status === 400 && /within 500 m/.test(err.message),
  );
  assert.equal(db.store_partner_links.length, 0);
});

test('the limit is configurable', async () => {
  process.env.PARTNER_STORE_MAX_METERS = '50';
  await assert.rejects(setStorePartners(supabase, 'a', ['b']), PartnerError);
});

test('saving the list unticks stores no longer on it', async () => {
  await setStorePartners(supabase, 'a', ['b', 'c']);
  const result = await setStorePartners(supabase, 'a', ['c']);
  assert.deepEqual(result, { added: [], removed: ['b'] });
  assert.equal(await arePartnerStores(supabase, 'a', 'b'), false);
  assert.equal(await arePartnerStores(supabase, 'a', 'c'), true);
});

test('customers only see active partners still within the limit', async () => {
  await setStorePartners(supabase, 'a', ['b', 'e']);
  // A partner that has since moved away (e.g. its address was corrected).
  db.store_partner_links.push(pairOf('a', 'd'));
  const stores = await customerPartnerStores(supabase, 'a');
  assert.deepEqual(stores.map((s) => s.id), ['b']);
  assert.equal(stores[0].latitude, undefined);
});

test('bad input and unknown stores are rejected', async () => {
  await assert.rejects(setStorePartners(supabase, 'a', 'b'), (e) => e.status === 400);
  await assert.rejects(setStorePartners(supabase, 'zzz', []), (e) => e.status === 404);
  await assert.rejects(setStorePartners(supabase, 'a', ['nope']), (e) => e.status === 400);
});
