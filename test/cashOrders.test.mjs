import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cashStage, cashOrderRow, updateCashOrder } from '../src/cashOrders.js';
import { newOrderText } from '../src/teamOrderAlert.js';
import { storeOrderAmount } from '../src/orderPaymentSplit.js';

test('cash order stages: pay the store, deliver, collect, settled', () => {
  const o = { status: 'pending' };
  assert.equal(cashStage(o), 'pay_store');
  assert.equal(cashStage({ ...o, cash_store_paid_at: 'x', status: 'preparing' }), 'in_progress');
  assert.equal(cashStage({ ...o, cash_store_paid_at: 'x', status: 'delivered' }), 'collect_cash');
  assert.equal(cashStage({ ...o, cash_store_paid_at: 'x', status: 'delivered', cash_settled_at: 'y' }), 'settled');
  assert.equal(cashStage({ status: 'cancelled' }), 'cancelled');
  assert.equal(cashStage({ status: 'cancelled', cash_store_paid_at: 'x' }), 'cancelled_store_paid');
});

test('the store is paid its own prices; the rider collects the customer total', () => {
  const row = cashOrderRow({ id: '1', subtotal: 23, total_amount: 26.5, status: 'pending', stores: { store_name: 'Spar' } });
  assert.equal(row.store_amount, Math.round(storeOrderAmount(23) * 100) / 100);
  assert.equal(row.cash_to_collect, 26.5);
  assert.equal(row.store_name, 'Spar');
});

test('team alert for a cash order says to pay the store and what the rider collects', () => {
  const msg = newOrderText({ orderNumber: 'DOT-1', storeName: 'Spar', totalAmount: 20, cashToCollect: 26.5 });
  assert.match(msg.title, /CASH order #DOT-1/);
  assert.match(msg.body, /pay the store US\$20\.00/);
  assert.match(msg.body, /collects US\$26\.50 cash/);
  const paid = newOrderText({ orderNumber: 'DOT-2', storeName: 'Spar', totalAmount: 20 });
  assert.match(paid.body, /Paid, waiting/);
});

function fakeDb(order) {
  return {
    order,
    from() {
      const db = this;
      let patch = null;
      const q = {
        select() { return q; },
        eq() { return q; },
        in() { return q; },
        update(v) { patch = v; return q; },
        maybeSingle() { return q; },
        then(resolve) {
          if (patch) Object.assign(db.order, patch);
          return resolve({ data: db.order ? { ...db.order } : [], error: null });
        },
      };
      return q;
    },
  };
}

test('cash can only be marked received once the order is delivered', async () => {
  const db = fakeDb({ id: 'o', payment_method: 'cash', status: 'preparing', subtotal: 10, total_amount: 13 });
  await assert.rejects(updateCashOrder(db, 'o', { step: 'settled' }), /delivered/);
  const paid = await updateCashOrder(db, 'o', { step: 'store_paid', by: 'admin' });
  assert.ok(paid.store_paid_at);
  assert.equal(paid.store_paid_by, 'admin');
  db.order.status = 'delivered';
  const settled = await updateCashOrder(db, 'o', { step: 'settled', by: 'accountant' });
  assert.equal(settled.stage, 'settled');
  assert.equal(db.order.payment_status, 'paid');
  await assert.rejects(updateCashOrder(db, 'o', { step: 'store_paid', undo: true }), /Undo "settled" first/);
  const undone = await updateCashOrder(db, 'o', { step: 'settled', undo: true });
  assert.equal(undone.stage, 'collect_cash');
  assert.equal(db.order.payment_status, 'pending');
});

test('only cash orders can be updated here', async () => {
  const db = fakeDb({ id: 'o', payment_method: 'wallet', status: 'delivered' });
  await assert.rejects(updateCashOrder(db, 'o', { step: 'store_paid' }), /not found/);
});
