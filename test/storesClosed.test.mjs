import test from 'node:test';
import assert from 'node:assert/strict';
import { getStoreOrderEligibility, setPlatformClosure, enrichStoreForCustomerListing } from '../src/storeHours.js';
import { branchLocations } from '../src/storeBranches.js';
import { storeOpenFields } from '../src/onboardingService.js';

const store = { id: 's1', is_active: true, is_open: true, operating_hours: null, latitude: -17.8, longitude: 31.0 };

test('"close all stores" stops every store, and turning it off restores them', () => {
  setPlatformClosure({ closed: true, message: 'Closed for the holiday' });
  try {
    const r = getStoreOrderEligibility(store);
    assert.equal(r.accepting, false);
    assert.equal(r.reason, 'platform_closed');
    assert.equal(r.message, 'Closed for the holiday');
    const listed = enrichStoreForCustomerListing(store);
    assert.equal(listed.is_open_now, false);
    assert.equal(listed.is_open, false);
  } finally {
    setPlatformClosure({ closed: false });
  }
  assert.equal(getStoreOrderEligibility(store).accepting, true);
});

test('a store closed on its own stays closed after "open all"', () => {
  setPlatformClosure({ closed: false });
  assert.equal(getStoreOrderEligibility({ ...store, is_open: false }).accepting, false);
});

test('closing the store closes every branch', () => {
  const branches = [{ id: 'b1', name: 'Westgate', is_open: true, latitude: -17.77, longitude: 30.98 }];
  const open = branchLocations(store, branches);
  assert.ok(open.every((b) => b.is_open !== false));
  const closed = branchLocations({ ...store, is_open: false }, branches);
  assert.ok(closed.every((b) => b.is_open === false));
});

test('saving a profile does not reopen or reactivate an existing store', () => {
  assert.deepEqual(storeOpenFields({ is_open: undefined, isNewStore: false }), {});
  assert.deepEqual(storeOpenFields({ is_open: false, isNewStore: false }), { is_open: false });
  assert.deepEqual(storeOpenFields({ is_open: true, isNewStore: false }), { is_open: true });
  assert.deepEqual(storeOpenFields({ is_open: undefined, isNewStore: true }), { is_open: true, is_active: true });
});
