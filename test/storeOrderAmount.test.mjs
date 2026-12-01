import test from 'node:test';
import assert from 'node:assert/strict';
import { storeOrderAmount, getPlatformMarkupRate } from '../src/orderPaymentSplit.js';

test('stores are shown their own price: subtotal less DOT markup, no delivery fee', () => {
  const rate = getPlatformMarkupRate();
  assert.equal(storeOrderAmount(10 * (1 + rate)), 10);
  assert.equal(storeOrderAmount(0), 0);
  assert.equal(storeOrderAmount(null), 0);
});
