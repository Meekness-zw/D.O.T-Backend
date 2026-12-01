import test from 'node:test';
import assert from 'node:assert/strict';
import { branchLocations, chooseBranch, normalizeBranchInput, BranchError } from '../src/storeBranches.js';

// Three By Jo style: main at Chisi Walk, a branch at Westgate (Harare).
const store = {
  id: 's1',
  is_active: true,
  is_open: true,
  operating_hours: null,
  delivery_radius_km: 10,
  main_branch_name: 'Chisi Walk',
  address_line1: 'Chisi Walk',
  city: 'Harare',
  latitude: -17.78641,
  longitude: 31.0937,
};
const westgate = {
  id: 'b1',
  name: 'Westgate',
  address_line1: 'Westgate Mall',
  city: 'Harare',
  latitude: -17.7645637,
  longitude: 30.9831,
  is_open: true,
  is_active: true,
  operating_hours: null,
  delivery_radius_km: null,
};
const nearWestgate = [-17.766, 30.985];
const nearChisi = [-17.787, 31.095];

test('the main location comes first and branches inherit hours and range', () => {
  const locs = branchLocations({ ...store, operating_hours: { monday: { closed: true } } }, [westgate]);
  assert.equal(locs.length, 2);
  assert.equal(locs[0].branch_id, null);
  assert.equal(locs[0].name, 'Chisi Walk');
  assert.equal(locs[1].branch_id, 'b1');
  assert.deepEqual(locs[1].operating_hours, { monday: { closed: true } });
  assert.equal(locs[1].delivery_radius_km, 10);
});

test('inactive branches and branches without a location are left out', () => {
  const locs = branchLocations(store, [{ ...westgate, is_active: false }, { ...westgate, id: 'b2', latitude: null }]);
  assert.equal(locs.length, 1);
});

test('an order goes to the nearest branch', () => {
  assert.equal(chooseBranch(store, [westgate], ...nearWestgate).location.branch_id, 'b1');
  assert.equal(chooseBranch(store, [westgate], ...nearChisi).location.branch_id, null);
});

test('a closed nearest branch passes the order to the next nearest open one', () => {
  // Chisi Walk is about 11.5 km away: in range once it delivers 15 km.
  const pick = chooseBranch({ ...store, delivery_radius_km: 15 }, [{ ...westgate, is_open: false }], ...nearWestgate);
  assert.equal(pick.location.branch_id, null);
  assert.equal(pick.accepting, true);
});

test('a branch too far for the customer is skipped', () => {
  const pick = chooseBranch({ ...store, delivery_radius_km: 1 }, [{ ...westgate, delivery_radius_km: 15 }], ...nearChisi);
  // Chisi Walk only delivers 1 km; the customer is next door, so it still wins.
  assert.equal(pick.location.branch_id, null);
  const far = chooseBranch({ ...store, delivery_radius_km: 1 }, [{ ...westgate, delivery_radius_km: 15 }], -17.80, 31.05);
  assert.equal(far.location.branch_id, 'b1');
});

test('every branch closed: the nearest one is chosen and reported closed', () => {
  const pick = chooseBranch({ ...store, is_open: false }, [{ ...westgate, is_open: false }], ...nearWestgate);
  assert.equal(pick.location.branch_id, 'b1');
  assert.equal(pick.accepting, false);
});

test('without a customer position, the first open location is used', () => {
  assert.equal(chooseBranch({ ...store, is_open: false }, [westgate], null, null).location.branch_id, 'b1');
  assert.equal(chooseBranch(store, [westgate], null, null).location.branch_id, null);
});

test('a branch needs a name, an address and a map location', () => {
  assert.throws(() => normalizeBranchInput({ address_line1: 'x', latitude: 1, longitude: 2 }), BranchError);
  assert.throws(() => normalizeBranchInput({ name: 'x', latitude: 1, longitude: 2 }), BranchError);
  assert.throws(() => normalizeBranchInput({ name: 'x', address_line1: 'y', latitude: '', longitude: '' }), BranchError);
  const ok = normalizeBranchInput({ name: ' Westgate ', address_line1: 'Mall', latitude: '-17.7', longitude: '30.9', delivery_radius_km: '' });
  assert.equal(ok.name, 'Westgate');
  assert.equal(ok.latitude, -17.7);
  assert.equal(ok.delivery_radius_km, null);
});

test('an edit only touches the fields sent', () => {
  assert.deepEqual(normalizeBranchInput({ is_open: false }, { partial: true }), { is_open: false });
});
