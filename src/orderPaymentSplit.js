/**
 * Platform money model:
 *  - Every merchant price is automatically marked up 15% for customers
 *    (PLATFORM_MARKUP_RATE). The markup stays in DOT's account on every
 *    transaction; the merchant is credited their own base price.
 *  - DOT can also take a commission (WEEKLY_COMMISSION_RATE, default 0%: no
 *    commission) of the merchant's earnings on every order — applied right here in
 *    computeSubtotalSplit(), the moment the order is paid, not later at
 *    withdrawal/distribution time. This means merchants.wallet balance (via
 *    wallet_transactions) is already the true payable amount; nothing
 *    downstream (POST /wallet/withdraw, /admin/payout-details) deducts it
 *    again. Naming is a holdover from an earlier "at distribution time"
 *    design — the rate is unchanged, only where it's applied moved earlier.
 *
 * Courier delivery payout: credited when the customer confirms delivery.
 * The courier keeps the delivery fee minus DOT's 20% cut
 * (DELIVERY_PLATFORM_CUT_RATE) — the base $4.99 fee pays the courier
 * exactly $4.00, DOT $0.99.
 *
 * Tips are not handled here and deliberately do not exist in the system:
 * customers tip couriers in cash, directly. Nothing about a cash tip touches
 * the platform's books, which is the point — the courier keeps it whole with
 * no ledger line, no cut and no disbursement step.
 */

import { supabaseAdmin } from './supabaseAdminClient.js';
import { getWalletBalance } from './walletLedger.js';

const supabase = supabaseAdmin;

/** Markup added on top of every merchant price for customers (default 15%). */
export function getPlatformMarkupRate() {
  const raw = process.env.PLATFORM_MARKUP_RATE;
  const n = raw != null && raw !== '' ? parseFloat(String(raw), 10) : 0.15;
  if (!Number.isFinite(n) || n < 0 || n > 1) return 0.15;
  return n;
}

/** Customer-facing price for a merchant base price. */
export function applyPlatformMarkup(basePrice) {
  const base = Number(basePrice) || 0;
  return Math.round(base * (1 + getPlatformMarkupRate()) * 100) / 100;
}

/** Commission taken from the merchant's share of each order (default 0%: none). */
export function getWeeklyCommissionRate() {
  const raw = process.env.WEEKLY_COMMISSION_RATE;
  const n = raw != null && raw !== '' ? parseFloat(String(raw), 10) : 0;
  if (!Number.isFinite(n) || n < 0 || n > 0.5) return 0;
  return n;
}

/** Platform's cut of every delivery fee (default 20% — drivers keep 80%). */
export function getDeliveryPlatformCutRate() {
  const raw = process.env.DELIVERY_PLATFORM_CUT_RATE;
  const n = raw != null && raw !== '' ? parseFloat(String(raw), 10) : 0.2;
  if (!Number.isFinite(n) || n < 0 || n > 0.5) return 0.2;
  return n;
}

/** Customer-facing delivery platform fee labeled OTD (“On-Time Delivery”). */
export function getOtdPlatformServiceChargeUsd() {
  const raw = process.env.OTD_PLATFORM_SERVICE_CHARGE_USD;
  const n = raw != null && raw !== '' ? parseFloat(String(raw), 10) : 0.99;
  if (!Number.isFinite(n) || n < 0) return 0.99;
  return Math.round(n * 100) / 100;
}

/**
 * Courier wallet credit for completing a delivery: the fee minus DOT's
 * 20% cut (floored to the cent: the $4.99 base splits $0.99 to DOT and
 * $4.00 to the courier).
 */
export function computeCourierDeliveryPayoutUsd(deliveryFee) {
  const total = Number(deliveryFee) || 0;
  if (total <= 0) return 0;
  const platformCut = Math.floor(total * getDeliveryPlatformCutRate() * 100) / 100;
  return Math.round((total - platformCut) * 100) / 100;
}

/**
 * The customer-paid subtotal already contains the platform markup (menu
 * prices are served marked up). The merchant's base price is then further
 * reduced by the weekly commission rate (default 5%) — DOT's total take is
 * the markup plus that 5% of what's left. `platformCommission` is always the
 * remainder (subtotal - merchantEarnings), never computed independently, so
 * the two can never drift apart by a rounding cent.
 *
 * Also returns `markupAmount` and `weeklyCommissionAmount` — the same total
 * split into its two named pieces, so callers that want to show "platform
 * commission (5%)" as its own line (rather than folded into one combined
 * "DOT markup" figure) can. markupAmount + weeklyCommissionAmount ==
 * platformCommission (rounding-safe: weeklyCommissionAmount is the
 * remainder of platformCommission, not computed independently, same
 * technique as platformCommission itself).
 */
/**
 * What an order is worth to the store: its items at the store's own prices.
 * The customer's total less the delivery fee and DOT's markup. This is the
 * amount stores are shown (notifications, order lists), never total_amount.
 */
export function storeOrderAmount(subtotal) {
  return Math.round((Number(subtotal || 0) / (1 + getPlatformMarkupRate())) * 100) / 100;
}

export function computeSubtotalSplit(subtotal) {
  const sub = Number(subtotal || 0);
  const markup = getPlatformMarkupRate();
  const basePrice = sub / (1 + markup);
  const commissionRate = getWeeklyCommissionRate();
  const merchantEarnings = Math.round(basePrice * (1 - commissionRate) * 100) / 100;
  const platformCommission = Math.round((sub - merchantEarnings) * 100) / 100;
  const markupAmount = Math.round((sub - basePrice) * 100) / 100;
  const weeklyCommissionAmount = Math.round((platformCommission - markupAmount) * 100) / 100;
  return { platformCommission, merchantEarnings, markupAmount, weeklyCommissionAmount };
}

/**
 * Record merchant earnings in wallet ledger (idempotent per payment id).
 */
export async function recordMerchantEarningsForOrderPayment({
  merchantUserId,
  paymentId,
  amount,
  orderNumber,
}) {
  if (!supabase || !merchantUserId || !paymentId || !amount || amount <= 0) return null;

  const { data: existing } = await supabase
    .from('wallet_transactions')
    .select('id')
    .eq('user_id', merchantUserId)
    .eq('reference_id', paymentId)
    .eq('transaction_type', 'earnings')
    .maybeSingle();

  if (existing?.id) {
    return { skipped: true, reason: 'already_recorded' };
  }

  const prevBalance = await getWalletBalance(merchantUserId, 'merchant');
  const newBalance = Math.round((prevBalance + amount) * 100) / 100;

  const { data, error } = await supabase
    .from('wallet_transactions')
    .insert({
      user_id: merchantUserId,
      user_type: 'merchant',
      transaction_type: 'earnings',
      amount,
      balance_after: newBalance,
      description: `Order ${orderNumber || ''} (after platform fee)`,
      reference_id: paymentId,
      status: 'completed',
    })
    .select('*')
    .single();

  if (error) {
    console.error('[orderPaymentSplit] merchant earnings insert error:', error);
    return null;
  }

  return data;
}

/**
 * Take the store's share back out of the merchant's wallet when a paid order
 * is cancelled and the customer refunded, so the store isn't paid for an order
 * it never delivered. Not for late cancellations: DOT pays the store for those.
 * Safe to call more than once per order.
 */
export async function reverseMerchantEarningsForOrder({ orderId, orderNumber }) {
  if (!supabase || !orderId) return null;

  const { data: payments } = await supabase.from('payments').select('id').eq('order_id', orderId);
  const paymentIds = (payments || []).map((p) => p.id);
  if (!paymentIds.length) return null;

  const { data: credits } = await supabase
    .from('wallet_transactions')
    .select('user_id, amount')
    .eq('user_type', 'merchant')
    .eq('transaction_type', 'earnings')
    .in('reference_id', paymentIds);
  const credit = (credits || [])[0];
  const amount = Math.round((credits || []).reduce((sum, c) => sum + Number(c.amount || 0), 0) * 100) / 100;
  if (!credit || amount <= 0) return null;

  const { data: already } = await supabase
    .from('wallet_transactions')
    .select('id')
    .eq('user_id', credit.user_id)
    .eq('user_type', 'merchant')
    .eq('transaction_type', 'refund')
    .eq('reference_id', orderId)
    .limit(1);
  if (already?.length) return { skipped: true, reason: 'already_reversed' };

  const prevBalance = await getWalletBalance(credit.user_id, 'merchant');
  const { data, error } = await supabase
    .from('wallet_transactions')
    .insert({
      user_id: credit.user_id,
      user_type: 'merchant',
      transaction_type: 'refund',
      amount: -amount,
      balance_after: Math.round((prevBalance - amount) * 100) / 100,
      description: `Order ${orderNumber || ''} cancelled and refunded to the customer`,
      reference_id: orderId,
      status: 'completed',
    })
    .select('*')
    .single();
  if (error) {
    console.error('[orderPaymentSplit] merchant earnings reversal error:', error);
    return null;
  }
  return data;
}

/**
 * Whether this courier is paid per job.
 *
 * An empty result means the column is not on this database yet, and callers
 * must keep the existing per-job behavior. `false` means an internal DOT rider.
 */
export async function courierPayoutFlags(courierIds) {
  const ids = [...new Set((courierIds || []).filter(Boolean))];
  const flags = new Map();
  if (!supabase || ids.length === 0) return flags;

  const { data, error } = await supabase
    .from('couriers')
    .select('id, payouts_enabled')
    .in('id', ids);

  if (error) {
    if (!/payouts_enabled/i.test(error.message || '')) {
      console.error('[orderPaymentSplit] payouts_enabled lookup failed:', error.message);
    }
    return flags;
  }

  for (const row of data || []) flags.set(row.id, row.payouts_enabled !== false);
  return flags;
}

export async function courierPayoutsEnabled(courierId) {
  const flags = await courierPayoutFlags([courierId]);
  return flags.get(courierId) !== false;
}

/**
 * Credit courier when an order is marked delivered — amount is computed (see computeCourierDeliveryPayoutUsd).
 * Idempotent per order (reference_id = order id). Updates wallet_transactions + couriers.account_balance.
 * Internal DOT riders get a delivery count only; the fee stays with DOT.
 */
export async function recordCourierDeliveryEarnings({ courierId, orderId, amount, orderNumber }) {
  if (!supabase || !courierId || !orderId || amount == null) return null;
  const credit = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(credit) || credit <= 0) {
    console.warn('[orderPaymentSplit] courier delivery earnings skipped: invalid amount', amount);
    return null;
  }

  const { data: existing } = await supabase
    .from('wallet_transactions')
    .select('id')
    .eq('user_id', courierId)
    .eq('reference_id', orderId)
    .eq('transaction_type', 'earnings')
    .maybeSingle();

  if (existing?.id) {
    return { skipped: true, reason: 'already_recorded' };
  }

  if (!(await courierPayoutsEnabled(courierId))) {
    const { data: courierRow } = await supabase
      .from('couriers')
      .select('total_deliveries, account_balance')
      .eq('id', courierId)
      .maybeSingle();
    const balance = Math.round(Number(courierRow?.account_balance || 0) * 100) / 100;
    const { error: markerError } = await supabase.from('wallet_transactions').insert({
      user_id: courierId,
      user_type: 'courier',
      transaction_type: 'earnings',
      amount: 0,
      balance_after: balance,
      description: `DOT payroll — no job payout for order ${orderNumber || String(orderId).slice(0, 8)}`,
      reference_id: orderId,
      status: 'completed',
    });
    if (markerError) {
      console.error('[orderPaymentSplit] internal rider earnings marker error:', markerError);
      return null;
    }
    const { error: deliveryCountError } = await supabase
      .from('couriers')
      .update({ total_deliveries: (courierRow?.total_deliveries || 0) + 1 })
      .eq('id', courierId);
    if (deliveryCountError) {
      console.error('[orderPaymentSplit] internal rider delivery count error:', deliveryCountError);
    }
    return { skipped: true, reason: 'paid_by_dot' };
  }

  const prevBalance = await getWalletBalance(courierId, 'courier');
  const newBalance = Math.round((prevBalance + credit) * 100) / 100;

  const { data: tx, error: txError } = await supabase
    .from('wallet_transactions')
    .insert({
      user_id: courierId,
      user_type: 'courier',
      transaction_type: 'earnings',
      amount: credit,
      balance_after: newBalance,
      description: `Delivery payout — order ${orderNumber || String(orderId).slice(0, 8)}`,
      reference_id: orderId,
      status: 'completed',
    })
    .select('*')
    .single();

  if (txError) {
    console.error('[orderPaymentSplit] courier earnings insert error:', txError);
    return null;
  }

  const { data: courierRow } = await supabase
    .from('couriers')
    .select('total_earnings, total_deliveries')
    .eq('id', courierId)
    .maybeSingle();

  const nextTotal = Math.round((Number(courierRow?.total_earnings || 0) + credit) * 100) / 100;
  const nextDeliveries = (courierRow?.total_deliveries || 0) + 1;

  const { error: courierUpdErr } = await supabase
    .from('couriers')
    .update({
      account_balance: newBalance,
      total_earnings: nextTotal,
      total_deliveries: nextDeliveries,
    })
    .eq('id', courierId);

  if (courierUpdErr) {
    console.error('[orderPaymentSplit] courier row update error:', courierUpdErr);
  }

  return { walletTransaction: tx, balance_after: newBalance, amount: credit };
}


/**
 * Where a courier's money should actually be sent.
 *
 * A courier riding for an umbrella company is paid through the company: the
 * company settles with its own riders off-platform. The delivery record still
 * names the individual, so per-rider history and tracking are unaffected —
 * only the destination account changes.
 *
 * Returns null when there is nowhere to send money, which the caller must
 * treat as "cannot pay yet" rather than "pay the courier directly": silently
 * falling back to the individual would pay the wrong party.
 */
export async function resolveCourierPayoutDestination(courierId) {
  if (!supabase || !courierId) return null;

  if (!(await courierPayoutsEnabled(courierId))) {
    return { kind: 'internal', reason: 'paid_by_dot' };
  }

  const { data: courier } = await supabase
    .from('couriers')
    .select('id, company_id')
    .eq('id', courierId)
    .maybeSingle();

  if (courier?.company_id) {
    const { data: company } = await supabase
      .from('courier_companies')
      .select('id, name, is_active, payout_method_type, payout_provider, payout_provider_code, payout_account_number, payout_account_name')
      .eq('id', courier.company_id)
      .maybeSingle();

    // An inactive company is a deliberate stop on payments to it. Falling
    // through to the courier's own account here would route around that.
    if (company && company.is_active === false) {
      return { kind: 'blocked', reason: 'company_inactive', company };
    }
    if (company?.payout_account_number) {
      return {
        kind: 'company',
        companyId: company.id,
        companyName: company.name,
        methodType: company.payout_method_type,
        provider: company.payout_provider,
        providerCode: company.payout_provider_code,
        accountNumber: company.payout_account_number,
        accountName: company.payout_account_name || company.name,
      };
    }
    return { kind: 'blocked', reason: 'company_has_no_payout_method', company };
  }

  const { data: method } = await supabase
    .from('courier_payout_methods')
    .select('id, method_type, provider, provider_code, account_number, account_name')
    .eq('courier_id', courierId)
    .eq('is_default', true)
    .maybeSingle();

  if (!method?.account_number) return { kind: 'blocked', reason: 'no_payout_method' };

  return {
    kind: 'courier',
    payoutMethodId: method.id,
    methodType: method.method_type,
    provider: method.provider,
    providerCode: method.provider_code,
    accountNumber: method.account_number,
    accountName: method.account_name,
  };
}
