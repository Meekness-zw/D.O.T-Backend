import 'dotenv/config.js';
import express from 'express';
import cors from 'cors';
import {
  loginWithPassword,
  checkPhoneRegistered,
  deleteUserById,
  findProfileByPhone,
  findProfileById,
  sessionForProfile,
} from './authService.js';
import {
  pinProblem,
  hashPin,
  isPinLocked,
  checkAccountPin,
  setAccountPin,
  issueDeviceToken,
  userForDeviceToken,
  revokeDeviceToken,
  revokeAllDeviceTokens,
  createEmailCode,
  checkEmailCode,
  consumeEmailCode,
  maskEmail,
} from './pinAuth.js';
import { registerAdminAuthRoutes, staffForSessionToken, logAdminAction } from './adminAuth.js';
import {
  isMerchantController,
  controllerEmails,
  blockedWhileActing,
  ACTING_TOKEN_TTL_SECONDS,
  NEW_ORDER_STATUSES,
} from './merchantControl.js';
import { merchantOnboardingState, STORE_SETUP_NOTE_MAX } from './merchantOnboarding.js';
import { saveCourierPosition, getCourierMap } from './courierPositions.js';
import {
  ecocashConfigured,
  ecocashEndUserId,
  newClientCorrelator,
  mapEcocashStatus,
  chargeEcocash,
  lookupEcocash,
  ecocashErrorMessage,
} from './ecocashService.js';
import { verifyFirebaseToken } from './firebaseAdmin.js';
import {
  ensureUserProfile,
  getProfile,
  getRoles,
  updateProfile,
  uploadProfilePhoto,
  recordCourierProfilePhotoDocument,
} from './userService.js';
import { calculateDeliveryFee, deliveryFeeQuote, haversineKm, storeDeliveryRadiusKm } from './deliveryFee.js';
import { getOrdersForUser, getWalletTransactionsForUser, getPaymentsForUser, getFullUserMe, getMerchantDashboardStats, resolveCourierProfilePhotoUrl } from './historyService.js';
import {
  createPesepayTransaction,
  makeDirectPesepayPayment,
  handlePesepayCallback,
  checkPesepayStatus,
  sandboxFinalizePaymentFromReturn,
  listPesepayActiveCurrencies,
  listPesepayPaymentMethods,
  finalizeOrderPaymentFromPesepay,
} from './paymentService.js';
import { getPesepayConfig } from './pesepayConfig.js';
import {
  describeCheckoutGateway,
  isOnlineCheckoutMethod,
  resolveCheckoutGateway,
  setActiveCheckoutGateway,
} from './checkoutGateway.js';
import { orderRequiresIdCheck, saveCustomerIdPhoto } from './alcoholCheck.js';
import {
  applySmilePayStatus,
  createSmilePayCheckout,
  getSmilePayConfig,
  reconcileSmilePayOrder,
} from './smilePayService.js';
import { createSupabaseAccessToken, verifyAccessToken } from './sessionToken.js';
import { supabaseAdmin } from './supabaseAdminClient.js';
import {
  upsertCourierProfile,
  saveCourierVehicle,
  saveCourierDocument,
  saveCourierDriverLicense,
  saveCourierPayoutMethod,
  saveMerchantPayoutMethod,
  upsertMerchantOnboarding,
} from './onboardingService.js';
import { zimbabweNumberProblem } from './internalCourierService.js';
import { registerStoreWhatsappRoutes } from './storeWhatsapp.js';
import { registerAdminDeleteRoutes } from './adminDelete.js';
import { settleStoreCategory, ensureBusinessType, CATEGORY_CHECK_VERSION } from './storeCategory.js';
import { detectProviderFromPhone, normalizeZwPhone } from './walletProvider.js';
import { getSuggestedProductCategoryNames } from './storeCategorySuggestions.js';
import {
  getAdminStats,
  getAdminStatsCharts,
  getAdminUsers,
  creditCustomerWallet,
  debitUserWallet,
  getAdminOrders,
  getAdminOrdersForExport,
  ordersToCsv,
  ORDER_EXPORT_MAX,
  getAdminDeliveries,
  getAdminPayments,
  getAdminStores,
  getAdminMerchants,
  getAdminCouriers,
  getAdminPendingDocuments,
  getAdminPendingUsers,
  approveCourier,
  approveMerchant,
  rejectCourier,
  rejectMerchant,
  getAdminCourierDetail,
  getAdminMerchantDetail,
} from './adminService.js';
import { supabaseAdmin as publicSupabase } from './supabaseAdminClient.js';
import { enrichStoreForCustomerListing, assertStoreAcceptingOrders, operatingHoursProblem } from './storeHours.js';
import { scheduleReopen, cancelReopen, reopenTimes, startStoreReopens, ReopenError } from './storeReopen.js';
import { getMerchantHelpPayload } from './merchantHelpContent.js';
import { registerSupportChatRoutes } from './supportChatRoutes.js';
import {
  insertUserNotification,
  notifyCustomerMerchantOrderStatus,
  notifyCustomerCourierAssigned,
  notifyCustomerOrderPlaced,
  notifyCustomerOrderSelfCancelled,
  notifyMerchantStockLevel,
} from './orderNotifications.js';
import {
  recordCourierDeliveryEarnings,
  computeCourierDeliveryPayoutUsd,
  getOtdPlatformServiceChargeUsd,
  applyPlatformMarkup,
  courierPayoutsEnabled,
  reverseMerchantEarningsForOrder,
  storeOrderAmount,
  computeSubtotalSplit,
} from './orderPaymentSplit.js';
import { createInternalCourier } from './internalCourierService.js';
import { registerCashOrderRoutes } from './cashOrders.js';
import { checkOrderStoresOpen, storeClosedMessage } from './orderStoreOpen.js';
import {
  LATE_CANCEL_STATUSES,
  LATE_CANCEL_NOTE,
  handoverTimes,
  lateCancelAvailableAt,
  attachLateCancel,
} from './lateCancel.js';
import {
  MIN_WITHDRAWAL_USD,
  NO_DESTINATION_DETAILS,
  payoutDestinationFor,
} from './withdrawals.js';
import {
  listSettlements,
  settlementDetail,
  recordDisbursement,
} from './settlementService.js';
import {
  getMerchantOversight,
  getCourierOversight,
  getOrderDetail,
  getFleet,
} from './oversightService.js';
import {
  categorizeStoreWithAI,
  isAiCategorizationConfigured,
  pickCategoryImage,
  fallbackCategoryImage,
  isCartoonIcon,
  inferStrongStoreCategory,
  anthropicCreditsPaused,
} from './storeCategorizationAI.js';
import crypto from 'crypto';
import { isIP } from 'node:net';
import axios from 'axios';
import { hashPassword } from './passwordHash.js';
import { assertStrongPassword } from './passwordPolicy.js';
import { sendOtpEmail } from './resendClient.js';
import { guardSms, recordSmsSent, recordSmsFailure } from './smsGuard.js';
import { twilioSmsConfigured, twilioConfigStatus, sendTwilioSms } from './twilioSms.js';
import { getWalletBalance } from './walletLedger.js';
import { createRequireApprovedCourier } from './courierApproval.js';
import { createRequireApprovedMerchant } from './merchantApproval.js';
import * as quickbooksService from './quickbooksService.js';
import { getUserLanguage, getUserLanguages, render, saveUserLanguage } from './i18n.js';
import { alertDotTeam, alertDotTeamNewOrder, registerTeamAlertRoutes, setTeamAlertSupabase, startTeamAlertSweep } from './teamOrderAlert.js';
import { PartnerError, adminPartnerView, setStorePartners, customerPartnerStores, arePartnerStores, extraStopFeeUsd } from './storePartners.js';
import { collapseGroupJobs, courierGroupStops, groupPayableTotal, groupReadyForCouriers } from './orderGroups.js';
import { registerBroadcastRoutes } from './broadcastRoutes.js';
import { registerScheduledNotificationRoutes, startScheduledNotifications } from './scheduledNotifications.js';
import { registerPlatformSettingsRoutes, startPlatformSettings, refreshPlatformClosure } from './platformSettings.js';
import { registerDeliveryCodeRoutes } from './deliveryCodeRoutes.js';
import { registerVariantLibraryRoutes, resolveLinkedGroups } from './variantLibrary.js';
import { registerStoreBranchRoutes, loadBranchesByStore, chooseBranch, loadMainBranchName, insertBranches, normalizeBranchInput, attachBranchNames, loadMerchantBranchPayouts, branchPayoutDestination } from './storeBranches.js';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const app = express();
// Trust exactly one proxy hop (Render's load balancer), so req.ip is the
// address that balancer saw. `true` would take the left-most
// X-Forwarded-For value, which the client can set to anything — letting one
// caller rotate fake IPs past every rate limiter keyed on req.ip.
app.set('trust proxy', 1);
const supabase = supabaseAdmin;
const requireApprovedCourier = createRequireApprovedCourier({ client: supabase });
const requireApprovedMerchant = createRequireApprovedMerchant({ client: supabase });
const PORT = process.env.PORT || 4000;

// Rate limiting for auth endpoints (login, signup OTP, password reset).
// In-memory (express-rate-limit's default store) — resets on every deploy
// restart and doesn't share state across multiple instances, same caveat
// the existing in-memory otpStore/resetOtpStore already have. Fine for the
// current single-instance Render deployment; revisit with a shared store
// (e.g. a Postgres/Redis-backed one) if this ever scales horizontally.
// Keyed by IP + phone so one attacker can't lock out a real user by
// spamming attempts against their number from a different IP, while still
// capping how many times any single IP can hammer any single number.
function clientIpForSms(req) {
  const candidate = req.ip || req.socket?.remoteAddress || '';
  return isIP(candidate) ? ipKeyGenerator(candidate) : null;
}

function authRateLimiter({ max, windowMinutes, message, skipServerErrors = false, skipSuccessful = false }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    // Only failures count where each success is already proof of the secret.
    skipSuccessfulRequests: skipSuccessful,
    // Provider/infrastructure failures did not send a code and should not lock
    // out a real user. Validation, abuse and quota 4xx responses still count.
    skipFailedRequests: skipServerErrors,
    // With skipSuccessful a wrong PIN (4xx) must still count as a failure;
    // otherwise only server errors are failures.
    requestWasSuccessful: (_req, res) => res.statusCode < (skipSuccessful ? 400 : 500),
    keyGenerator: (req) => {
      const phone = String(req.body?.phone || '').replace(/[\s\-().]/g, '').toLowerCase();
      const clientIp = clientIpForSms(req) || 'unknown-ip';
      return `${clientIp}:${phone || 'no-phone'}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too many attempts',
        details: message || `Too many attempts. Please try again in ${windowMinutes} minutes.`,
      });
    },
  });
}

// 5 attempts / 15 min per IP+phone, matching the standard guidance for
// credential-facing endpoints.
const otpRequestLimiter = authRateLimiter({
  max: 5,
  windowMinutes: 15,
  message: 'Too many verification code requests for this number. Please try again in 15 minutes.',
  // Provider/infrastructure failures never send an SMS and therefore must not
  // exhaust a legitimate user's request allowance.
  skipServerErrors: true,
});
const otpVerifyLimiter = authRateLimiter({
  max: 5,
  windowMinutes: 15,
  message: 'Too many incorrect codes. Please try again in 15 minutes or request a new code.',
});
const loginLimiter = authRateLimiter({
  max: 5,
  windowMinutes: 15,
  message: 'Too many login attempts for this number. Please try again in 15 minutes.',
});
const passwordResetRequestLimiter = authRateLimiter({
  max: 5,
  windowMinutes: 15,
  message: 'Too many password reset code requests. Please try again in 15 minutes.',
  skipServerErrors: true,
});
const passwordResetVerifyLimiter = authRateLimiter({
  max: 5,
  windowMinutes: 15,
  message: 'Too many password reset attempts. Please try again in 15 minutes.',
});
const smsRequestIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => clientIpForSms(req) || 'unknown-ip',
  handler: (_req, res) => res.status(429).json({
    error: 'Too many attempts',
    details: 'Too many verification requests from this network. Please try again in 15 minutes.',
  }),
});

// Find an auth user by phone number using digit-only comparison.
// Supabase stores phones without the leading '+' (e.g. "263712345678"),
// while our code passes "+263712345678". Stripping all non-digits makes
// the comparison format-agnostic.
async function findAuthUserByPhone(phone) {
  const digitsOnly = (p) => (p || '').replace(/\D/g, '');
  const target = digitsOnly(phone);
  if (!target) return null;

  let page = 1;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = Array.isArray(data?.users) ? data.users : [];
    const match = users.find(u => digitsOnly(u.phone) === target);
    if (match) return match;
    if (users.length < 1000) return null;
    page++;
  }
}

// Send push notification to all approved, verified, non-busy couriers as soon as a merchant
// accepts an order, so they can start heading toward the store while it's prepared.
// The job also becomes claimable in /courier/jobs/open at this same moment (status
// 'preparing') rather than waiting for 'ready' — couriers can be en route before
// the order is actually finished being prepared.
async function notifyAvailableCouriers(orderId, orderNumber, storeName, { excludeCourierId = null, reopened = false } = {}) {
  if (!supabase) return;
  // A grouped checkout (partner stores) is offered to couriers as one job, once
  // every store in it has accepted; the last store to accept triggers this.
  const { data: groupRow } = await supabase.from('orders').select('group_id').eq('id', orderId).maybeSingle();
  if (groupRow?.group_id && !(await groupReadyForCouriers(supabase, groupRow.group_id))) return;
  // Text the DOT team's number so someone can get riders online (off until DOT_ORDER_ALERT_PHONES is set).
  alertDotTeam(supabase, { orderNumber, storeName, reopened }).catch(() => {});
  try {
    // Both fields must agree: legacy/incomplete rows must not receive live jobs.
    const { data: couriers } = await supabase
      .from('couriers')
      .select('id, user_profiles ( push_token, push_role )')
      .eq('is_verified', true)
      .eq('verification_status', 'approved')
      .eq('is_online', true);
    if (!couriers?.length) return;

    // Exclude couriers currently on an active delivery
    const { data: busyRows } = await supabase
      .from('orders')
      .select('courier_id')
      .in('status', ['assigned', 'merchant_confirmed', 'picked_up', 'in_transit', 'delivery_confirmation_pending'])
      .not('courier_id', 'is', null);
    const busyIds = new Set((busyRows || []).map((r) => r.courier_id));

    // Short and scannable on a lock screen: where to collect, and what it pays.
    //   New delivery job
    //   Yummy Sushi · You earn $2.80
    //   Tap to view and accept.
    const store = storeName || ['A store near you'];
    let earnLabel = '';
    try {
      const { data: feeRow } = await supabase.from('orders').select('delivery_fee').eq('id', orderId).maybeSingle();
      const payout = computeCourierDeliveryPayoutUsd(Number(feeRow?.delivery_fee) || 0);
      if (payout > 0) earnLabel = payout.toFixed(2);
    } catch {
      /* the alert still goes out without the amount */
    }
    const title = reopened ? 'Job available again' : 'New delivery job';
    const body = earnLabel
      ? ['{store} · You earn ${amount}\nTap to view and accept.', { store, amount: earnLabel }]
      : ['{store}\nTap to view and accept.', { store }];
    const languages = await getUserLanguages(supabase, couriers.map((c) => c.id));
    const pushMessages = [];
    for (const courier of couriers) {
      if (busyIds.has(courier.id) || courier.id === excludeCourierId) continue;
      const token = courier.user_profiles?.push_token;
      if (!token || !token.startsWith('ExponentPushToken')) continue;
      if (courier.user_profiles?.push_role !== 'courier') continue;
      const lang = languages.get(courier.id) || 'en';
      pushMessages.push({
        to: token,
        title: render(lang, title),
        body: render(lang, body),
        data: { type: 'new_job', orderId, orderNumber, storeName, audience: 'courier' },
        sound: 'default',
        // High priority wakes an Android phone whose screen is off; at normal
        // priority Android holds the message until the phone wakes, often after
        // the job is gone. channelId is the app's max-importance channel (App.js).
        priority: 'high',
        channelId: 'default',
        // A job notification is useless once stale.
        ttl: 15 * 60,
      });
    }
    if (!pushMessages.length) return;
    // Expo takes at most 100 messages per request.
    for (let i = 0; i < pushMessages.length; i += 100) {
      const batch = pushMessages.slice(i, i + 100);
      const { data: result } = await axios.post('https://exp.host/--/api/v2/push/send', batch, {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        timeout: 10000,
      });
      (result?.data || []).forEach((ticket, k) => {
        if (ticket?.status === 'error') {
          console.warn('[Push] courier job notification failed:', ticket.details?.error || ticket.message, batch[k]?.to?.slice(0, 30));
        }
      });
    }
  } catch (err) {
    console.warn('[Push] Failed to notify couriers for order', orderId, err?.message);
  }
}
const NODE_ENV = process.env.NODE_ENV || 'development';

// Simple ETA helper (distance + delivery fee rules live in deliveryFee.js)
function estimateEtaMinutes(distanceKm) {
  const speedKmh = 25; // average courier speed
  const minutes = (distanceKm / speedKmh) * 60;
  const clamped = Math.min(Math.max(minutes, 10), 60); // 10–60 mins
  return Math.round(clamped);
}

// Rush hour = weekdays 7–9 am and 5–7 pm Zimbabwe time (CAT = UTC+2).
function isRushHour(date = new Date()) {
  const localHour = (date.getUTCHours() + 2) % 24;
  const day = date.getUTCDay(); // 0=Sun, 6=Sat
  const weekday = day >= 1 && day <= 5;
  return weekday && ((localHour >= 7 && localHour < 9) || (localHour >= 17 && localHour < 19));
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

// ─── Discount codes ─────────────────────────────────────────────────────────
// Admin-issued codes the customer types in at checkout (distinct from the
// automatic store promotions system in promoEngine.js, which needs no code).
// Shared by the standalone preview endpoint (checkout, before placing the
// order) and the actual redemption at order-creation time (re-validated
// there so a code can't be double-spent between preview and submit).
function generateDiscountCode() {
  // Avoid ambiguous characters (0/O and 1/I) when customers type the code.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = 'DOT-';
  for (let i = 0; i < bytes.length; i += 1) code += alphabet[bytes[i] % alphabet.length];
  return code;
}

async function validateDiscountCode({ code, customerId, deliveryFee }) {
  const trimmed = String(code || '').trim();
  if (!trimmed) return { valid: false, error: 'Enter a code' };

  const { data: codeRow, error } = await supabase
    .from('discount_codes')
    .select('*')
    .ilike('code', trimmed)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Failed to look up discount code');
  if (!codeRow) return { valid: false, error: 'Invalid discount code' };
  if (!codeRow.is_active) return { valid: false, error: 'This code is no longer active' };
  if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() < Date.now()) {
    return { valid: false, error: 'This code has expired' };
  }

  if (codeRow.max_redemptions != null) {
    const { count: totalUses, error: totalErr } = await supabase
      .from('discount_code_redemptions')
      .select('id', { count: 'exact', head: true })
      .eq('code_id', codeRow.id);
    if (totalErr) throw new Error(totalErr.message || 'Failed to check code usage');
    if ((totalUses || 0) >= codeRow.max_redemptions) {
      return { valid: false, error: 'This code has reached its usage limit' };
    }
  }

  const { count: customerUses, error: customerErr } = await supabase
    .from('discount_code_redemptions')
    .select('id', { count: 'exact', head: true })
    .eq('code_id', codeRow.id)
    .eq('customer_id', customerId);
  if (customerErr) throw new Error(customerErr.message || 'Failed to check your code usage');
  if ((customerUses || 0) >= (codeRow.per_customer_limit ?? 1)) {
    return { valid: false, error: "You've already used this code" };
  }

  const fullDeliveryFee = Math.max(0, Number(deliveryFee) || 0);
  const rawDiscount =
    codeRow.discount_type === 'percent'
      ? fullDeliveryFee * (Number(codeRow.value) / 100)
      : Number(codeRow.value);
  // Promo codes are funded by DOT and only reduce what the customer pays for
  // delivery. They never reduce the full delivery fee used for rider payout.
  const discountAmount = Math.max(
    0,
    Math.min(Math.round(rawDiscount * 100) / 100, fullDeliveryFee),
  );

  return {
    valid: true,
    codeRow,
    discountAmount,
    discountType: codeRow.discount_type,
    value: Number(codeRow.value),
  };
}

// ─── Product variants (option groups + options) ────────────────────────────

// Load option groups (with their options) for a set of products.
// Returns { [productId]: [{ id, name, is_required, max_select, options: [...] }] }
async function fetchOptionGroupsForProducts(productIds) {
  if (!supabase || !Array.isArray(productIds) || productIds.length === 0) return {};
  const load = (withLink) =>
    supabase
      .from('product_option_groups')
      .select(
        `id, product_id, name, is_required, max_select, display_order,${withLink ? ' variant_group_id,' : ''} product_options ( id, name, price_adjustment, is_available, display_order )`,
      )
      .in('product_id', productIds)
      .order('display_order', { ascending: true });
  let { data, error } = await load(true);
  // Before the saved-variants migration runs there is no variant_group_id.
  if (error && /variant_group_id/.test(error.message || '')) ({ data, error } = await load(false));
  if (error) {
    console.error('fetchOptionGroupsForProducts error:', error);
    return {};
  }
  const byProduct = {};
  for (const g of data || []) {
    const options = (g.product_options || [])
      .slice()
      .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
      .map((o) => ({
        id: o.id,
        name: o.name,
        price_adjustment: Number(o.price_adjustment) || 0,
        is_available: o.is_available !== false,
      }));
    if (!byProduct[g.product_id]) byProduct[g.product_id] = [];
    byProduct[g.product_id].push({
      id: g.id,
      name: g.name,
      is_required: !!g.is_required,
      max_select: Math.max(1, parseInt(g.max_select, 10) || 1),
      variant_group_id: g.variant_group_id || null,
      options,
    });
  }
  return byProduct;
}

// Full replace of a product's option groups (delete + reinsert).
// Accepts [{ name, is_required, max_select, options: [{ name, price_adjustment, is_available }] }]
async function replaceProductOptionGroups(productId, optionGroups) {
  if (!supabase) throw new Error('Server not configured');
  // Ticked saved variants (variant_group_id) take the store's saved name and options.
  if ((Array.isArray(optionGroups) ? optionGroups : []).some((g) => g?.variant_group_id)) {
    const { data: productRow } = await supabase.from('products').select('store_id').eq('id', productId).maybeSingle();
    optionGroups = await resolveLinkedGroups(productRow?.store_id, optionGroups);
  }
  const { error: delError } = await supabase
    .from('product_option_groups')
    .delete()
    .eq('product_id', productId);
  if (delError) throw new Error(delError.message || 'Failed to clear option groups');

  const groups = (Array.isArray(optionGroups) ? optionGroups : [])
    .filter((g) => g && String(g.name || '').trim())
    .map((g, gi) => ({
      name: String(g.name).trim(),
      is_required: !!g.is_required,
      max_select: Math.max(1, parseInt(g.max_select, 10) || 1),
      display_order: gi,
      ...(g.variant_group_id ? { variant_group_id: g.variant_group_id } : {}),
      options: (Array.isArray(g.options) ? g.options : [])
        .filter((o) => o && String(o.name || '').trim())
        .map((o, oi) => ({
          name: String(o.name).trim(),
          price_adjustment: Number(o.price_adjustment) || 0,
          is_available: o.is_available !== false,
          display_order: oi,
        })),
    }))
    .filter((g) => g.options.length > 0);

  for (const group of groups) {
    const { options, ...groupRow } = group;
    const { data: createdGroup, error: groupError } = await supabase
      .from('product_option_groups')
      .insert({ ...groupRow, product_id: productId })
      .select('id')
      .single();
    if (groupError) throw new Error(groupError.message || 'Failed to save option group');
    const { error: optionsError } = await supabase
      .from('product_options')
      .insert(options.map((o) => ({ ...o, group_id: createdGroup.id })));
    if (optionsError) throw new Error(optionsError.message || 'Failed to save options');
  }
}

// Environment validation. WhatsApp OTP uses INFOBIP_API_KEY and
// INFOBIP_BASE_URL, checked when a code is sent so a missing key does not
// take the rest of the API down.
const requiredEnvVars = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_JWT_SECRET',
];
const missingEnvVars = requiredEnvVars.filter((varName) => !process.env[varName]);

if (missingEnvVars.length > 0) {
  console.error('❌ Missing required environment variables:', missingEnvVars.join(', '));
  console.error('Set the Supabase values in the server environment.');
  process.exit(1);
}

// CORS configuration
//
// Vercel mints a new hostname for every deployment, so a list of exact origins
// goes stale on each push and silently breaks auth on the live site. Entries in
// ALLOWED_ORIGINS may therefore use `*` as a wildcard, e.g.
//   https://d-o-t-courier-dashboard*.vercel.app
// The wildcard deliberately does not match `.`, so it stays inside a single
// hostname segment and cannot be widened into another domain.
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean)
  : [];

const exactOrigins = new Set(allowedOrigins.filter(origin => !origin.includes('*')));
const originPatterns = allowedOrigins
  .filter(origin => origin.includes('*'))
  .map(origin => new RegExp(
    `^${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '[a-z0-9-]*')}$`,
    'i',
  ));

function isOriginAllowed(origin) {
  return exactOrigins.has(origin) || originPatterns.some(pattern => pattern.test(origin));
}

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (native mobile apps, Postman, curl, etc.)
    if (!origin) return callback(null, true);

    // If ALLOWED_ORIGINS is not configured, keep permissive behavior for development.
    if (!allowedOrigins.length) return callback(null, true);

    if (isOriginAllowed(origin)) return callback(null, true);

    // Reject without throwing. Passing an Error here escapes into Express error
    // handling and returns a 500 HTML page with no CORS headers, which browsers
    // surface as an opaque network failure ("Load failed") rather than as CORS.
    console.warn(`CORS blocked for origin: ${origin}`);
    return callback(null, false);
  },
  credentials: true,
}));

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true }));

// Named staff sign-in (email or username + password + emailed code). Used by
// the DOT team to manage merchants' stores; the admin dashboard itself still
// signs in with its role keys.
registerAdminAuthRoutes(app);

/** Auth middleware: verify Bearer token, set req.userId */
async function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized', details: 'Valid access token required' });
  }
  try {
    // Primary path: app-issued JWT (works even when Supabase Auth users are not used)
    const decoded = verifyAccessToken(token, process.env.SUPABASE_JWT_SECRET);
    if (decoded?.sub) {
      req.userId = decoded.sub;
      const state = await accountState(req.userId);
      if (state === 'missing') return deletedAccount(res);
      if (state === 'frozen') return frozenAccount(res);
      // DOT team working in a merchant's store (src/merchantControl.js).
      if (decoded.act_by) {
        if (!(await actingStillAllowed(decoded))) {
          return res.status(401).json({
            error: 'Unauthorized',
            details: 'DOT access to this store has ended. Switch stores again from the DOT team screen.',
          });
        }
        const blocked = blockedWhileActing(req.method, req.path);
        if (blocked) return res.status(403).json({ error: 'Merchant only', details: blocked });
        req.actingStaffId = decoded.act_by;
      }
      return next();
    }

    // Backward compatibility: existing Supabase Auth sessions
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user?.id) {
      return res.status(401).json({ error: 'Unauthorized', details: 'Invalid or expired token' });
    }
    req.userId = data.user.id;
    const state = await accountState(req.userId);
    if (state === 'missing') return deletedAccount(res);
    if (state === 'frozen') return frozenAccount(res);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized', details: err.message });
  }
}

function frozenAccount(res) {
  return res.status(403).json({
    error: 'Account frozen',
    details: 'Your account has been frozen. Please contact support.',
  });
}

/** A frozen account keeps its session token, so signed-in requests re-check
 *  the flag. A lookup failure does not lock the whole app out. */
/** 'ok', 'frozen', or 'missing' (the account was deleted but the phone still
 *  has a valid token). A lookup failure counts as 'ok' so a database hiccup
 *  never signs everyone out. */
async function accountState(userId) {
  try {
    const { data, error } = await supabaseAdmin
      .from('user_profiles')
      .select('is_suspended')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      console.error('account check failed:', error.message || error);
      return 'ok';
    }
    if (!data) return 'missing';
    return data.is_suspended ? 'frozen' : 'ok';
  } catch (err) {
    console.error('account check failed:', err?.message || err);
    return 'ok';
  }
}

async function isAccountFrozen(userId) {
  return (await accountState(userId)) === 'frozen';
}

/** The app signs out and explains when it sees "no longer exists" on a 401. */
function deletedAccount(res) {
  return res.status(401).json({
    error: 'Account no longer exists',
    details: 'This account was removed. Please sign up again or contact support.',
  });
}

/** Like requireAuth, but never rejects — sets req.userId when a valid token
 *  is present, otherwise leaves it undefined and continues. For endpoints
 *  that are public but behave differently for a logged-in caller. */
async function optionalAuth(req, res, next) {
  const auth = req.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return next();
  try {
    const decoded = verifyAccessToken(token, process.env.SUPABASE_JWT_SECRET);
    if (decoded?.sub) {
      if ((await accountState(decoded.sub)) === 'ok') req.userId = decoded.sub;
      return next();
    }
    const { data } = await supabaseAdmin.auth.getUser(token);
    if (data?.user?.id && (await accountState(data.user.id)) === 'ok') req.userId = data.user.id;
  } catch (_) {
    // Invalid/expired token on a public endpoint — just proceed unauthenticated.
  }
  next();
}

// POST /auth/firebase-verify { idToken, phone, name, role, password }
app.post('/auth/firebase-verify', async (req, res) => {
  try {
    const { idToken, phone, name, role, password } = req.body;

    if (!idToken || !role || !password) {
      return res.status(400).json({ error: 'idToken, role, and password are required' });
    }

    const validRoles = ['customer', 'merchant', 'courier'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    // 1. Verify the Firebase ID token — confirms the phone number is real
    const decoded = await verifyFirebaseToken(idToken);
    const verifiedPhone = decoded.phone_number || phone;

    // 2. Check if this phone already has a Supabase account
    const existing = await checkPhoneRegistered(verifiedPhone);

    let userId;
    if (existing.registered) {
      userId = existing.userId;
    } else {
      // 3. Create the user in Supabase Auth so login-password works
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        phone: verifiedPhone,
        password,
        phone_confirm: true,
      });
      if (authError) throw authError;
      userId = authData.user.id;
    }

    // 4. Create/update rows in user_profiles + role table
    await ensureUserProfile({
      userId,
      email: null,
      phone: verifiedPhone,
      fullName: name || '',
      role,
      password,
    });

    // 5. Sign in to get a live Supabase session
    const sessionData = await loginWithPassword({ phone: verifiedPhone, password, allowWithPin: true });

    return res.status(201).json({
      success: true,
      user: { ...sessionData.user, role },
      session: sessionData.session,
    });
  } catch (error) {
    console.error('firebase-verify error:', error);
    return res.status(401).json({
      error: 'Verification failed',
      details: error.message || 'Invalid or expired token',
    });
  }
});

// ── International phone handling ───────────────────────────────
// OTP SMS must work for any country, not just Zimbabwe. Normalize to
// strict E.164 (+ and 7–15 digits) so the same key is used when the
// code is sent and when it is verified, regardless of how the number
// was typed.
function normalizeE164(phone) {
  // "+263 077…": the local 0 typed after the country code is dropped, the way
  // the app does, so the same number is always saved and looked up the same.
  const cleaned = String(phone || '').replace(/[\s\-().]/g, '').replace(/^\+2630+/, '+263');
  if (!/^\+[1-9]\d{6,14}$/.test(cleaned)) return null;
  return cleaned;
}

function friendlySmsError(smsErr) {
  const data = smsErr?.response?.data || {};
  const code = Number(data.code || data.error_code || 0);
  const detail = `${data.message || ''} ${data.error_message || ''} ${smsErr?.message || ''}`;
  if (code === 30453 || code === 30450) {
    return 'Twilio is still holding texts to this number. Another try right now keeps that hold in place. Wait a few hours, then send the code once.';
  }
  if (code === 21608 || /unverified/i.test(detail)) {
    return 'Twilio is on a trial account, so it only texts numbers you verify in the Twilio console. Verify this phone there, or upgrade the account.';
  }
  if (code === 21408 || /permission to send|geo permission/i.test(detail)) {
    return 'Twilio is not allowed to text Zimbabwe yet. In the Twilio console, open Messaging, then Geo permissions, and turn Zimbabwe on.';
  }
  if (/invalid|not a valid/i.test(detail)) {
    return 'This phone number cannot receive our SMS. Double-check the number and country code.';
  }
  if (/permission|geo|region|not enabled/i.test(detail)) {
    return 'SMS delivery is not yet enabled for this country. Please contact support.';
  }
  if (/balance|credit|authenticate/i.test(detail)) {
    return 'SMS delivery is temporarily unavailable. Please try again later.';
  }
  return 'We could not send the SMS. Please check the number and try again.';
}

function smsRetryAfterSeconds(reason) {
  return reason === 'phone_hour' || reason === 'ip_hour' ? 60 * 60 : 24 * 60 * 60;
}

// In-memory OTP store: phone -> { code, expiresAt, name, role, password }
const otpStore = new Map();

// POST /auth/send-otp { phone, name, email, role, password }
// Signup verification is email for now. SMS and WhatsApp stay available to
// switch back to once those channels are reliable.
app.post('/auth/send-otp', otpRequestLimiter, async (req, res) => {
  try {
    const role = req.body?.role;
    // New sign-ups choose a 4-digit PIN; older app versions still send a password.
    const pin = req.body?.pin != null ? String(req.body.pin) : null;
    const password = pin ? null : req.body?.password;
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = normalizeE164(req.body?.phone);
    if (!phone || !role || !(password || pin) || !email || !name) {
      if (req.body?.phone && !phone) {
        return res.status(400).json({
          error: 'Invalid phone number',
          details: 'Enter the number with its country code, e.g. +263 77 123 4567 or +44 7911 123456.',
        });
      }
      const missing = ['phone', 'name', 'email', 'role', 'pin'].filter((field) => {
        if (field === 'email') return !email;
        if (field === 'name') return !name;
        if (field === 'phone') return !phone;
        if (field === 'pin') return !(password || pin);
        return !req.body?.[field];
      });
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email address', details: 'Enter a valid email address, e.g. you@example.com.' });
    }
    const validRoles = ['customer', 'merchant', 'courier'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    if (pin) {
      const problem = pinProblem(pin);
      if (problem) return res.status(400).json({ error: problem });
    } else {
      const passwordCheck = await assertStrongPassword(password);
      if (!passwordCheck.valid) {
        return res.status(400).json({ error: passwordCheck.error });
      }
    }

    // Only allow signup for phones not already in user_profiles
    const existing = await checkPhoneRegistered(phone);
    if (existing.registered) {
      return res.status(409).json({ error: 'Phone number already registered. Please log in instead.' });
    }
    // limit(1), not maybeSingle(): the DOT inbox can be on several stores,
    // and maybeSingle() would error on that and read as "not taken".
    const { data: emailTaken } = await supabaseAdmin
      .from('user_profiles')
      .select('id')
      .eq('email', email)
      .limit(1);
    if (emailTaken?.length || controllerEmails().includes(email)) {
      return res.status(409).json({ error: 'This email address is already in use.' });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    try {
      await sendOtpEmail({ to: email, code, name });
    } catch (emailErr) {
      console.error('send-otp email error:', emailErr.message);
      const notConfigured = /not configured/i.test(emailErr.message || '');
      return res.status(notConfigured ? 503 : 502).json({
        error: notConfigured ? 'Email verification is not configured' : 'Failed to send verification code',
        details: notConfigured
          ? 'The email service is not set up yet. Please try again later.'
          : 'Please try again shortly.',
      });
    }

    // Store the code only after the email is accepted, so a failed send
    // leaves any earlier code still valid.
    otpStore.set(phone, {
      code,
      expiresAt,
      name,
      role,
      password,
      pinHash: pin ? hashPin(pin) : null,
      email,
      failedAttempts: 0,
    });
    return res.status(200).json({ success: true, channel: 'email' });
  } catch (error) {
    console.error('send-otp error:', error.message);
    return res.status(500).json({
      error: 'Failed to send verification code',
      details: 'The verification service is temporarily unavailable. Please try again shortly.',
    });
  }
});

// POST /auth/verify-otp { phone, code, isSignUp }
app.post('/auth/verify-otp', otpVerifyLimiter, async (req, res) => {
  try {
    const { code, isSignUp } = req.body;
    // Same normalization as send-otp so the store key always matches
    const phone = normalizeE164(req.body?.phone) || req.body?.phone;
    if (!phone || !code) {
      return res.status(400).json({ error: 'phone and code are required' });
    }

    const entry = otpStore.get(phone);
    if (!entry) {
      return res.status(400).json({ error: 'No OTP found for this number. Please request a new code.' });
    }
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(phone);
      return res.status(400).json({ error: 'Verification code has expired. Please request a new one.' });
    }
    if (entry.code !== String(code)) {
      entry.failedAttempts = (entry.failedAttempts || 0) + 1;
      if (entry.failedAttempts >= 5) {
        otpStore.delete(phone);
        return res.status(429).json({
          error: 'Too many incorrect verification codes.',
          details: 'Request a new code and try again.',
        });
      }
      return res.status(400).json({ error: 'Incorrect verification code.' });
    }

    otpStore.delete(phone);
    const { name, role, password, pinHash, email } = entry;

    const existing = await checkPhoneRegistered(phone);
    let userId;
    if (existing.registered) {
      // Phone is already in user_profiles — block signup attempts
      if (isSignUp) {
        return res.status(409).json({ error: 'Phone number already registered. Please log in instead.' });
      }
      userId = existing.userId;
      const { data: profile } = await supabaseAdmin
        .from('user_profiles')
        .select('is_suspended')
        .eq('id', userId)
        .single();
      if (profile?.is_suspended) {
        return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
      }
    } else {
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        phone,
        ...(password ? { password } : {}),
        phone_confirm: true,
      });
      if (authError) {
        if (authError.code === 'phone_exists') {
          // Orphaned auth record (no user_profiles row) — delete it and start fresh.
          const match = await findAuthUserByPhone(phone);
          if (match) {
            await supabaseAdmin.auth.admin.deleteUser(match.id);
          }
          const { data: retryData, error: retryError } = await supabaseAdmin.auth.admin.createUser({
            phone,
            ...(password ? { password } : {}),
            phone_confirm: true,
          });
          if (retryError) throw retryError;
          userId = retryData.user.id;
        } else {
          throw authError;
        }
      } else {
        userId = authData.user.id;
      }
    }

    await ensureUserProfile({ userId, email: email || null, phone, fullName: name || '', role, password });

    if (pinHash) {
      // PIN sign-up: the email code just proved this phone, so trust it.
      const { error: pinError } = await supabaseAdmin
        .from('user_profiles')
        .update({ pin_hash: pinHash, pin_failed_attempts: 0, pin_locked_until: null })
        .eq('id', userId);
      if (pinError) throw pinError;
      const profile = await findProfileById(userId);
      const sessionData = sessionForProfile(profile);
      const deviceToken = await issueDeviceToken(userId, 'device');
      return res.status(201).json({
        success: true,
        user: { ...sessionData.user, role },
        session: sessionData.session,
        deviceToken,
      });
    }

    const sessionData = await loginWithPassword({ phone, password, allowWithPin: true });

    return res.status(201).json({
      success: true,
      user: { ...sessionData.user, role },
      session: sessionData.session,
    });
  } catch (error) {
    console.error('verify-otp error:', error);
    return res.status(400).json({ error: 'Verification failed', details: error.message });
  }
});

// POST /auth/resend-otp-email { phone } — another email code for a signup
// that is still waiting to be verified. Requires /auth/send-otp first.
app.post('/auth/resend-otp-email', otpRequestLimiter, async (req, res) => {
  try {
    const phone = normalizeE164(req.body?.phone) || req.body?.phone;
    if (!phone) {
      return res.status(400).json({ error: 'phone is required' });
    }

    const entry = otpStore.get(phone);
    if (!entry) {
      return res.status(400).json({
        error: 'No pending verification found for this number.',
        details: 'Please start sign up again.',
      });
    }
    if (!entry.email) {
      return res.status(400).json({
        error: 'No email on file for this signup.',
        details: 'Please start sign up again and provide an email address.',
      });
    }

    // Fresh code on every resend — the old one stays valid only until this
    // send actually succeeds, matching the SMS resend's "don't invalidate a
    // working code on a failed resend" behavior.
    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + 10 * 60 * 1000;

    try {
      await sendOtpEmail({ to: entry.email, code, name: entry.name });
    } catch (emailErr) {
      console.error('resend-otp-email error:', emailErr.message);
      return res.status(502).json({
        error: 'Failed to send verification email',
        details: 'Please try again shortly, or use the code already sent to your email.',
      });
    }

    otpStore.set(phone, { ...entry, code, expiresAt, failedAttempts: 0 });
    return res.status(200).json({ success: true, channel: 'email' });
  } catch (error) {
    console.error('resend-otp-email error:', error.message);
    return res.status(500).json({
      error: 'Failed to resend verification code',
      details: 'Please try again shortly.',
    });
  }
});

// Separate OTP store for password resets (keeps signup and reset flows independent)
const resetOtpStore = new Map();

function maskEmailAddress(email) {
  const [local, domain] = String(email || '').split('@');
  if (!local || !domain) return 'your email';
  return `${local.slice(0, 1)}***@${domain}`;
}

// POST /auth/forgot-password { email }
// The person identifies the account by email, and the code is sent there.
app.post('/auth/forgot-password', passwordResetRequestLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email address is required' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email address', details: 'Enter a valid email address, e.g. you@example.com.' });
    }

    const { data: matches, error: lookupError } = await supabaseAdmin
      .from('user_profiles')
      .select('id, email, full_name')
      .ilike('email', email)
      .limit(1);
    if (lookupError) throw lookupError;
    const profile = matches?.[0];
    if (!profile) {
      return res.status(404).json({ error: 'No account found with this email address.' });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + 10 * 60 * 1000;

    try {
      await sendOtpEmail({ to: email, code, name: profile?.full_name || '', purpose: 'reset' });
    } catch (emailErr) {
      console.error('forgot-password email error:', emailErr.message);
      const notConfigured = /not configured/i.test(emailErr.message || '');
      return res.status(notConfigured ? 503 : 502).json({
        error: notConfigured ? 'Email verification is not configured' : 'Failed to send reset code',
        details: notConfigured
          ? 'The email service is not set up yet. Please try again later.'
          : 'Please try again shortly.',
      });
    }

    resetOtpStore.set(email, { code, expiresAt, failedAttempts: 0, verified: false, userId: profile.id });
    return res.status(200).json({ success: true, channel: 'email', sentTo: maskEmailAddress(email) });
  } catch (error) {
    console.error('forgot-password error:', error);
    return res.status(500).json({
      error: 'Failed to send reset code',
      details: 'The verification service is temporarily unavailable. Please try again shortly.',
    });
  }
});

function readResetEntry(email) {
  const entry = resetOtpStore.get(email);
  if (!entry) return { error: 'No reset code found. Please request a new one.', status: 400 };
  if (Date.now() > entry.expiresAt) {
    resetOtpStore.delete(email);
    return { error: 'Reset code has expired. Please request a new one.', status: 400 };
  }
  return { entry };
}

function rejectResetCode(email, entry) {
  entry.failedAttempts = (entry.failedAttempts || 0) + 1;
  if (entry.failedAttempts >= 5) {
    resetOtpStore.delete(email);
    return {
      status: 429,
      body: {
        error: 'Too many incorrect reset codes.',
        details: 'Request a new code and try again.',
      },
    };
  }
  return { status: 400, body: { error: 'Incorrect reset code.' } };
}

// POST /auth/verify-reset-code { email, code }
// Confirms the emailed code before the new password is accepted.
app.post('/auth/verify-reset-code', passwordResetVerifyLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    if (!email || !code) {
      return res.status(400).json({ error: 'email and code are required' });
    }
    const lookedUp = readResetEntry(email);
    if (lookedUp.error) return res.status(lookedUp.status).json({ error: lookedUp.error });
    if (lookedUp.entry.code !== code) {
      const rejected = rejectResetCode(email, lookedUp.entry);
      return res.status(rejected.status).json(rejected.body);
    }
    lookedUp.entry.verified = true;
    lookedUp.entry.failedAttempts = 0;
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('verify-reset-code error:', error);
    return res.status(500).json({ error: 'Failed to verify reset code' });
  }
});

// POST /auth/reset-password { email, code, newPassword }
app.post('/auth/reset-password', passwordResetVerifyLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const { code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'email, code, and newPassword are required' });
    }
    const passwordCheck = await assertStrongPassword(newPassword);
    if (!passwordCheck.valid) {
      return res.status(400).json({ error: passwordCheck.error });
    }

    const lookedUp = readResetEntry(email);
    if (lookedUp.error) return res.status(lookedUp.status).json({ error: lookedUp.error });
    const entry = lookedUp.entry;
    if (entry.code !== String(code)) {
      const rejected = rejectResetCode(email, entry);
      return res.status(rejected.status).json(rejected.body);
    }
    if (!entry.verified) {
      return res.status(400).json({ error: 'Enter the code we sent to your email before choosing a new password.' });
    }

    resetOtpStore.delete(email);

    const userId = entry.userId;
    if (!userId) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .select('id')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    // Update the password hash in user_profiles
    const newHash = hashPassword(newPassword);
    await supabaseAdmin
      .from('user_profiles')
      .update({ password_hash: newHash })
      .eq('id', profile.id);

    // Update the Supabase Auth password so login still works
    await supabaseAdmin.auth.admin.updateUserById(profile.id, { password: newPassword });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('reset-password error:', error);
    return res.status(500).json({ error: error.message || 'Failed to reset password' });
  }
});

// Request logging middleware
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  next();
});

// Request timeout middleware (30 seconds)
app.use((req, res, next) => {
  req.setTimeout(30000, () => {
    // A handler may already have started (or finished) responding; writing
    // again would throw ERR_HTTP_HEADERS_SENT from this timer and crash the process.
    if (res.headersSent) return;
    res.status(408).json({ error: 'Request timeout' });
  });
  next();
});

const DASHBOARD_SECTIONS = {
  admin: ['overview', 'users', 'orders', 'deliveries', 'merchants', 'couriers', 'stores', 'payments', 'discounts', 'approvals', 'settlements', 'withdrawals', 'cash_orders', 'companies', 'fleet', 'quickbooks', 'notifications'],
  accountant: ['overview', 'users', 'orders', 'deliveries', 'merchants', 'couriers', 'stores', 'payments', 'settlements', 'withdrawals', 'cash_orders', 'companies', 'fleet', 'quickbooks'],
  sales_marketing: ['overview', 'users', 'orders', 'merchants', 'couriers', 'stores', 'discounts', 'notifications', 'approvals', 'companies', 'fleet'],
};

function dashboardRoleForKey(headerKey) {
  if (!headerKey) return null;
  const configured = [
    ['admin', process.env.ADMIN_API_KEY],
    ['accountant', process.env.ACCOUNTANT_API_KEY],
    ['sales_marketing', process.env.SALES_MARKETING_API_KEY],
  ];
  const matches = configured.filter(([, key]) => key && headerKey === key);
  // Fail closed if two roles were accidentally configured with the same key.
  return matches.length === 1 ? matches[0][0] : null;
}

function dashboardRoleCanAccess(role, method, path) {
  if (role === 'admin' || path === '/admin/session') return true;
  // Support inbox is shared by admin, marketing, and accounting.
  if (path.startsWith('/admin/support')) return true;
  const readOnly = method === 'GET';
  if (role === 'accountant') {
    // Accountant manages the QuickBooks connection (connect/disconnect/mappings/backfill) in
    // addition to the usual read-only financial views.
    if (path.startsWith('/admin/quickbooks')) return true;
    // Paying out wallet withdrawals (couriers' and merchants' earnings) is the
    // accountant's job, so they can approve, reject and mark them paid.
    if (path.startsWith('/admin/withdrawals')) return true;
    // Disbursement is the accountant's core job: they see who is owed what and
    // record each transfer. Scoped to /admin/settlements only — this does not
    // widen anything else they can write.
    if (path.startsWith('/admin/settlements')) return true;
    // Cash orders: recording that DOT paid the store and got the rider's cash.
    if (path.startsWith('/admin/cash-orders')) return true;
    // Accountants can inspect registered customers, merchants, and couriers,
    // but approval and user-management actions remain admin-only.
    if (path === '/admin/users/pending') return false;
    return readOnly && [
      '/admin/stats', '/admin/users', '/admin/orders', '/admin/deliveries',
      '/admin/payments', '/admin/merchants', '/admin/couriers', '/admin/stores',
      '/admin/payout-details', '/admin/withdrawals', '/admin/courier-companies',
      '/admin/fleet',
    ].some((prefix) => path.startsWith(prefix));
  }
  if (role === 'sales_marketing') {
    if (path.startsWith('/admin/discount-codes')) return true;
    // Deals and news go out to app users from the Notifications page.
    if (path === '/admin/broadcast' || path === '/admin/broadcasts') return true;
    if (path === '/admin/scheduled-notifications' || path.startsWith('/admin/scheduled-notifications/')) return true;
    if (path.startsWith('/admin/products/') || /^\/admin\/stores\/[^/]+\/products(?:\/upload-image)?$/.test(path)) {
      return true;
    }
    // Onboarding sign-ups: marketing recruits couriers and stores, so it also
    // clears their applications. Matched exactly rather than by prefix — a
    // prefix on /admin/merchants would also hand over PATCH /admin/merchants/:id,
    // which edits the merchant record itself and stays with admin.
    if (method === 'POST' && /^\/admin\/(couriers|merchants)\/[^/]+\/(approve|reject)$/.test(path)) {
      return true;
    }
    // Full store management on a merchant's behalf — set up a store from
    // scratch, edit its profile, logo/banner, and promotions — everything a
    // merchant can do to their own storefront except accept/fulfil orders
    // (there is no such endpoint under /admin/* to begin with; order
    // acceptance lives on /orders/:id and /merchant/orders/*, both gated by
    // the merchant's own session token, never reachable via requireAdmin).
    if (method === 'POST' && /^\/admin\/merchants\/[^/]+\/onboarding$/.test(path)) return true;
    if (method === 'POST' && path === '/admin/couriers/internal') return true;
    if (method === 'PATCH' && /^\/admin\/stores\/[^/]+$/.test(path)) return true;
    if (method === 'POST' && /^\/admin\/stores\/[^/]+\/upload-(logo|banner)$/.test(path)) return true;
    if (/^\/admin\/stores\/[^/]+\/promotions(\/upload-image)?$/.test(path)) return true;
    if (['PATCH', 'DELETE'].includes(method) && /^\/admin\/promotions\/[^/]+$/.test(path)) return true;
    if (method === 'PATCH' && /^\/admin\/stores\/[^/]+\/categories\/[^/]+$/.test(path)) return true;
    if (method === 'PATCH' && /^\/admin\/stores\/[^/]+\/(product|category)-order$/.test(path)) return true;
    // Saved variants are part of managing a store's menu.
    if (/^\/admin\/stores\/[^/]+\/variant-groups(\/[^/]+)?$/.test(path)) return true;
    // So are its branches (other locations of the same store).
    if (/^\/admin\/stores\/[^/]+\/(branches(\/[^/]+)?|main-branch)$/.test(path)) return true;
    // Sharing a store's product list with another store — same full read/write
    // access a merchant has to their own sharing inbox/outbox, just scoped to
    // whichever store this dashboard account is managing.
    if (path === '/admin/search-merchants') return true;
    if (/^\/admin\/stores\/[^/]+\/share-links$/.test(path)) return true;
    if (/^\/admin\/share-links\/[^/]+(\/accept|\/decline|\/importable|\/import)?$/.test(path)) return true;
    if (!readOnly) return false;
    // Orders are readable but not actionable: the GET-only guard above keeps
    // refunds (POST /admin/orders/:id/refund) with admin and accounting.
    // Settlements are absent by design — marketing has no business seeing
    // banking destinations or moving money.
    return [
      '/admin/stats', '/admin/users', '/admin/orders', '/admin/merchants',
      '/admin/couriers', '/admin/stores', '/admin/courier-companies',
      '/admin/fleet',
    ].some((prefix) => path.startsWith(prefix));
  }
  return false;
}

/** Dashboard middleware: authenticate the API key and enforce its role. */
function requireAdmin(req, res, next) {
  if (!process.env.ADMIN_API_KEY) {
    return res.status(503).json({ error: 'Admin API not configured', details: 'Set ADMIN_API_KEY in server env' });
  }
  const headerKey = req.headers['x-admin-key'] || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  const role = dashboardRoleForKey(headerKey);
  if (!role) {
    return res.status(401).json({ error: 'Unauthorized', details: 'Valid dashboard API key required' });
  }
  if (!dashboardRoleCanAccess(role, req.method, req.path)) {
    return res.status(403).json({ error: 'Forbidden', details: 'This account does not have access to that dashboard function' });
  }
  req.dashboardRole = role;
  next();
}

app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'DOT backend API',
    version: '1.0.0',
    environment: NODE_ENV
  });
});

// GET /debug/pesepay — sanity-check Pesepay configuration (no secrets leaked)
app.get('/debug/pesepay', requireAdmin, (req, res) => {
  try {
    const { integrationKey, encryptionKey } = getPesepayConfig();
    const publicApiBase = process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || null;
    res.json({
      hasIntegrationKey: !!integrationKey,
      integrationKeyPrefix: integrationKey?.slice(0, 4) || 'none',
      hasEncryptionKey: !!encryptionKey,
      encryptionKeyLength: encryptionKey?.length || 0,
      baseUrl: process.env.PESEPAY_BASE_URL || 'https://api.pesepay.com/api/payments-engine/',
      env: process.env.PESEPAY_ENV || 'production',
      callbackBase: publicApiBase ? `${publicApiBase.replace(/\/$/, '')}/payments/pesepay/callback` : 'NOT SET — payments will fail',
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

function checkoutGatewayPayload() {
  const smile = getSmilePayConfig();
  const pesepay = getPesepayConfig();
  const route = resolveCheckoutGateway({
    smileConfigured: smile.configured,
    pesepayConfigured: Boolean(pesepay.integrationKey && pesepay.encryptionKey),
  });
  const described = describeCheckoutGateway(route.gateway);
  const configured = route.gateway === 'smilepay'
    ? smile.configured
    : Boolean(pesepay.integrationKey && pesepay.encryptionKey);
  return {
    gateway: route.gateway,
    preferred: route.preferred,
    backup: route.backup,
    usingBackup: route.usingBackup,
    label: described.label,
    subtitle: described.subtitle,
    configured,
    smilePayConfigured: smile.configured,
    smilePayEnv: smile.env,
  };
}

// GET /admin/payments/gateway — which hosted checkout the apps are using.
// PUT /admin/payments/gateway { gateway: "pesepay" | "smilepay" } — flip it
// without restarting the API and without a new App Store / Play build.
app.get('/admin/payments/gateway', requireAdmin, (req, res) => {
  res.json(checkoutGatewayPayload());
});

app.put('/admin/payments/gateway', requireAdmin, (req, res) => {
  try {
    setActiveCheckoutGateway(req.body?.gateway);
    return res.json(checkoutGatewayPayload());
  } catch (error) {
    return res.status(400).json({
      error: 'Invalid checkout gateway',
      details: error.message || 'gateway must be pesepay or smilepay',
    });
  }
});

// ─── Business Types ─────────────────────────────────────────────────────────

// GET /business-types — public list of all business categories
// Backfill sticker icons for categories created before picture icons
// existed. Runs at most once at a time, in the background; results are
// cached in the icon column so each category is only ever resolved once.
let imageBackfillRunning = false;
async function backfillCategoryImages(rows) {
  if (imageBackfillRunning) return;
  const missing = (rows || []).filter((r) => !isCartoonIcon(r.icon)).slice(0, 10);
  if (missing.length === 0) return;
  imageBackfillRunning = true;
  try {
    for (const row of missing) {
      const imageUrl = await pickCategoryImage(row.name);
      await supabase.from('business_types').update({ icon: imageUrl }).eq('id', row.id);
      console.log(`[CategoryImage] ${row.name} → ${imageUrl}`);
    }
  } catch (err) {
    console.warn('[CategoryImage] backfill error:', err?.message);
  } finally {
    imageBackfillRunning = false;
  }
}

app.get('/business-types', async (req, res) => {
  try {
    if (!supabaseAdmin) throw new Error('Server not configured');
    const { data, error } = await supabase
      .from('business_types')
      .select('id, name, icon')
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);

    // Serve immediately; sticker-fill legacy rows in the background and
    // patch this response with fallbacks so the UI never shows blanks
    backfillCategoryImages(data);
    const withImages = (data || []).map((t) =>
      isCartoonIcon(t.icon) ? t : { ...t, icon: fallbackCategoryImage(t.name) },
    );

    return res.json({ business_types: withImages });
  } catch (err) {
    console.error('GET /business-types error:', err);
    return res.status(500).json({ error: 'Failed to load business types', details: err.message });
  }
});

// POST /business-types — create a new business type (auth required; merchant submitting "Other")
app.post('/business-types', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { name, icon } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'name is required' });
    }
    // Existing one with that name, or a new one with its icon (storeCategory.js).
    const data = await ensureBusinessType(String(name).trim());
    if (!data) return res.status(400).json({ error: 'Enter a category name of up to 60 characters' });
    return res.status(201).json({ ...data, is_default: false });
  } catch (err) {
    console.error('POST /business-types error:', err);
    return res.status(500).json({ error: 'Failed to create business type', details: err.message });
  }
});

// POST /business-types/suggest — AI-pick the best category for a store (auth required)
// Body: { name, description }. Returns { business_type: {id, name, icon}, is_new }.
// Falls back to 503 when ANTHROPIC_API_KEY is not configured so clients can
// keep manual selection as the fallback.
app.post('/business-types/suggest', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    if (!isAiCategorizationConfigured()) {
      return res.status(503).json({ error: 'AI categorization not configured', details: 'Set ANTHROPIC_API_KEY in server env' });
    }
    const { name, description } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'name is required' });
    }

    const { data: types, error: typesError } = await supabase
      .from('business_types')
      .select('id, name, icon')
      .order('name', { ascending: true });
    if (typesError) throw new Error(typesError.message);

    const result = await categorizeStoreWithAI({
      storeName: String(name).trim(),
      description: description ? String(description).trim() : '',
      businessTypes: types || [],
    });

    if (result.match_type === 'existing' && result.business_type_id) {
      const matched = (types || []).find((t) => t.id === result.business_type_id);
      if (matched) {
        return res.json({ business_type: matched, is_new: false });
      }
    }

    // No existing type fits — create the AI-proposed category so it appears
    // in the customer app's category tabs (same upsert path as POST /business-types).
    const label = String(result.new_type_name || '').trim();
    if (!label) {
      return res.status(422).json({ error: 'Could not categorize business', details: 'Try selecting a category manually' });
    }
    const createdType = await ensureBusinessType(label);
    if (!createdType) {
      return res.status(422).json({ error: 'Could not categorize business', details: 'Try selecting a category manually' });
    }

    return res.json({ business_type: createdType, is_new: true });
  } catch (err) {
    console.error('POST /business-types/suggest error:', err);
    return res.status(500).json({ error: 'Failed to suggest business type', details: err.message });
  }
});

// Backfill AI category verification for stores that predate the check, or
// haven't been resolved yet. Runs at most once at a time, in the background;
// result is cached in category_override forever once resolved (same pattern
// as the business_types icon backfill above).
let storeCategoryBackfillRunning = false;
let storeCategoryBackfillAt = 0;
async function backfillStoreCategories(rows) {
  // Runs even while AI credits are out: obvious cases are sorted locally.
  if (storeCategoryBackfillRunning) return;
  if (Date.now() - storeCategoryBackfillAt < 2 * 60 * 1000) return; // at most every 2 minutes
  storeCategoryBackfillAt = Date.now();
  storeCategoryBackfillRunning = true;
  try {
    // Stores not yet checked under the current rules (CATEGORY_CHECK_VERSION),
    // including ones checked under older rules that kept everything in
    // "Restaurant / Food". 25 per run, so a big catalogue is spread out.
    let candidates;
    const { data: due, error } = await supabase
      .from('stores')
      .select('id, store_name, description, merchants ( business_type )')
      .or(`category_checked_version.is.null,category_checked_version.lt.${CATEGORY_CHECK_VERSION}`)
      .eq('is_active', true)
      .limit(25);
    if (error) {
      // Migration not run yet: only stores that were never checked.
      candidates = (rows || []).filter((row) => !String(row.category_override || '').trim()).slice(0, 25);
    } else {
      candidates = due || [];
    }
    for (const row of candidates) {
      const merchants = Array.isArray(row.merchants) ? row.merchants[0] : row.merchants;
      await settleStoreCategory({
        storeId: row.id,
        storeName: row.store_name,
        description: row.description || '',
        declaredType: merchants?.business_type || '',
      });
    }
  } catch (err) {
    console.warn('[CategoryVerify] backfill error:', err?.message);
  } finally {
    storeCategoryBackfillRunning = false;
  }
}

// id → name for business types, refreshed every 5 minutes.
let businessTypeNamesCache = { at: 0, map: new Map() };
async function businessTypeNamesById() {
  if (Date.now() - businessTypeNamesCache.at < 5 * 60 * 1000) return businessTypeNamesCache.map;
  try {
    const { data } = await supabase.from('business_types').select('id, name');
    businessTypeNamesCache = { at: Date.now(), map: new Map((data || []).map((t) => [String(t.id), t.name])) };
  } catch (_) {
    businessTypeNamesCache.at = Date.now();
  }
  return businessTypeNamesCache.map;
}

const BUSINESS_TYPE_UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const GENERIC_CATEGORY_WORDS = new Set(['store', 'stores', 'shop', 'shops', 'retail', 'services', 'service', 'general']);

function matchBusinessType(raw, types) {
  const value = String(raw || '').trim();
  if (!value) return null;
  const lower = value.toLowerCase();
  const byId = types.find((type) => String(type.id).toLowerCase() === lower);
  if (byId) return byId;
  const byName = types.find((type) => String(type.name || '').toLowerCase() === lower);
  if (byName) return byName;
  return (
    types.find((type) =>
      String(type.name || '')
        .toLowerCase()
        .split(/[\s/,&]+/)
        .some((word) => word.length > 3 && !GENERIC_CATEGORY_WORDS.has(word) && lower.includes(word)),
    ) || null
  );
}

function presentCategory(type) {
  if (!type?.name) return null;
  return isCartoonIcon(type.icon) ? type : { ...type, icon: fallbackCategoryImage(type.name) };
}

/** Distinct categories on the stores this caller is allowed to see. */
function categoriesForStores(storeRows, types) {
  const chosen = new Map();
  for (const store of storeRows || []) {
    const merchants = Array.isArray(store.merchants) ? store.merchants[0] : store.merchants;
    const raw =
      store.business_type ||
      inferStrongStoreCategory(store.store_name, store.description) ||
      store.category_override ||
      merchants?.business_type ||
      '';
    const match = matchBusinessType(raw, types);
    if (match) {
      const shown = presentCategory(match);
      if (shown) chosen.set(String(shown.id), shown);
      continue;
    }
    const label = String(raw || '').trim();
    if (!label || BUSINESS_TYPE_UUID.test(label)) continue;
    chosen.set(label.toLowerCase(), presentCategory({ id: label, name: label, icon: null }));
  }
  return [...chosen.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// ─── Public Stores ───────────────────────────────────────────────────────────

// Public stores listing & search (no auth required; uses public RLS policies).
// optionalAuth lets a logged-in caller get personalized behavior (e.g. the
// distance-radius bypass below) without requiring auth for everyone else.
app.get('/stores', optionalAuth, async (req, res) => {
  try {
    const supabasePublic = publicSupabase;
    if (!supabasePublic) throw new Error('Server not configured');

    const {
      id,
      search,
      category,
      city,
      limit: limitParam,
      offset: offsetParam,
      hasPromos,
      user_lat,
      user_lng,
    } = req.query || {};

    const limit = Math.min(parseInt(limitParam, 10) || 50, 100);
    const offset = parseInt(offsetParam, 10) || 0;

    let userLat = null;
    let userLng = null;
    if (user_lat != null && user_lat !== '' && user_lng != null && user_lng !== '') {
      const latNum = Number(user_lat);
      const lngNum = Number(user_lng);
      if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
        userLat = latNum;
        userLng = lngNum;
      }
    }
    // A direct id lookup (opening a specific store page) should always
    // succeed regardless of distance — only the browse/listing case is
    // distance-gated.
    const hasLocation = !id && userLat != null && userLng != null;
    const wantsPromosOnly = hasPromos === 'true';

    let query = supabasePublic
      .from('stores')
      .select(
        `
          id,
          store_name,
          logo,
          banner_url,
          description,
          city,
          latitude,
          longitude,
          rating,
          total_reviews,
          is_open,
          is_active,
          operating_hours,
          category_override,
          delivery_radius_km,
          merchants!inner ( business_type, is_active, approval_status )
        `,
      )
      .eq('is_active', true)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved');

    if (id) {
      query = query.eq('id', id);
    }

    if (city) {
      query = query.ilike('city', city);
    }

    if (category) {
      const term = `%${category.trim()}%`;
      query = query.or(`description.ilike.${term},store_name.ilike.${term}`);
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`store_name.ilike.${term},description.ilike.${term},city.ilike.${term}`);
    }

    // Distance and hasPromos are both filters applied in JS below (each store
    // has its own delivery_radius_km; "has an active promo" needs a second
    // table). Paginating at the DB level BEFORE those filters run would
    // return a page that's mostly/entirely filtered away even though
    // eligible stores exist further down the unfiltered set. So: when either
    // filter is in play, fetch a generous bounded batch instead of the exact
    // requested page, filter, then paginate in JS; otherwise paginate at the
    // DB level as before.
    const needsPostFilterPagination = hasLocation || wantsPromosOnly;
    const DISTANCE_FETCH_CAP = 500;
    query = needsPostFilterPagination
      ? query.range(0, DISTANCE_FETCH_CAP - 1)
      : query.range(offset, offset + limit - 1);

    const { data, error } = await query;
    if (error) {
      console.error('public /stores error:', error);
      throw new Error(error.message || 'Failed to load stores');
    }

    let stores = data || [];

    // A flagged account (user_profiles.unrestricted_browsing) sees every
    // active store regardless of distance — e.g. the client's own account,
    // for reviewing the full marketplace rather than just what's nearby.
    let isUnrestrictedBrowsing = false;
    if (req.userId) {
      try {
        const { data: profile } = await supabaseAdmin
          .from('user_profiles')
          .select('unrestricted_browsing')
          .eq('id', req.userId)
          .maybeSingle();
        isUnrestrictedBrowsing = !!profile?.unrestricted_browsing;
      } catch (_) {
        // Best-effort — fall back to normal distance filtering.
      }
    }

    // Only show stores that can actually deliver to this customer — within
    // that store's own delivery_radius_km, not every active store in the
    // database regardless of how far away it is. A merchant can still set a
    // *tighter* radius than the cap (e.g. "I only deliver 5km out"), but
    // nothing shows a regular customer past MAX_DELIVERY_RADIUS_KM (deliveryFee.js)
    // regardless of what they've configured.
    const branchesByStore = await loadBranchesByStore(supabaseAdmin, stores.map((s) => s.id));
    if (branchesByStore.size) {
      stores = stores.map((s) => {
        const branches = branchesByStore.get(s.id);
        if (!branches?.length) return s;
        const { location } = chooseBranch(s, branches, hasLocation ? userLat : null, hasLocation ? userLng : null);
        return {
          ...s,
          latitude: location.latitude,
          longitude: location.longitude,
          is_open: location.is_open,
          operating_hours: location.operating_hours,
          delivery_radius_km: location.delivery_radius_km,
          branch_count: branches.length + 1,
          nearest_branch: location.name || null,
        };
      });
    }

    if (hasLocation) {
      stores = stores.map((s) => {
        if (s.latitude == null || s.longitude == null) {
          return { ...s, distance_km: null, eta_minutes: null };
        }
        const distance_km = haversineKm(userLat, userLng, s.latitude, s.longitude);
        const eta_minutes = estimateEtaMinutes(distance_km);
        return { ...s, distance_km, eta_minutes };
      });
      if (!isUnrestrictedBrowsing) {
        stores = stores.filter((s) => {
          // No coordinates on file → can't confirm it's actually deliverable, exclude rather than guess.
          if (s.distance_km == null) return false;
          return s.distance_km <= storeDeliveryRadiusKm(s);
        });
      }
    }

    // hasPromos: only stores with a currently-live promotion — same
    // is_active / starts_at / ends_at "live" rule GET /public/promotions
    // uses (a date-only ends_at is treated as inclusive through end of day).
    if (wantsPromosOnly) {
      const { data: promoRows, error: promoError } = await supabasePublic
        .from('promotions')
        .select('store_id, is_active, starts_at, ends_at');
      if (promoError) {
        console.error('public /stores hasPromos lookup error:', promoError);
        stores = [];
      } else {
        const nowMs = Date.now();
        const liveStoreIds = new Set(
          (promoRows || [])
            .filter((p) => {
              if (p.is_active !== true) return false;
              if (p.starts_at) {
                const startMs = Date.parse(p.starts_at);
                if (Number.isFinite(startMs) && startMs > nowMs) return false;
              }
              if (p.ends_at) {
                let endMs = Date.parse(p.ends_at);
                if (Number.isFinite(endMs)) {
                  const end = new Date(endMs);
                  if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0 && end.getUTCSeconds() === 0) {
                    endMs += 24 * 60 * 60 * 1000 - 1000; // date-only end → inclusive end of day
                  }
                  if (endMs < nowMs) return false;
                }
              }
              return true;
            })
            .map((p) => p.store_id),
        );
        stores = stores.filter((s) => liveStoreIds.has(s.id));
      }
    }

    // Paginate AFTER the filters above so limit/offset reflect the actually-
    // eligible set rather than the raw unfiltered fetch. Categories are taken
    // from the full eligible set, before that page cut, so a logged-in user
    // sees every category they can order from — not only the first page.
    const eligibleStores = stores;
    if (needsPostFilterPagination) {
      stores = eligibleStores.slice(offset, offset + limit);
    }

    // Flatten merchants.business_type → top-level business_type, preferring the
    // AI-verified category_override (catches a merchant's wrong self-pick) so
    // customers never see a miscategorized store; remove the nested object.
    // Some merchants have a category id saved instead of its name.
    const typeNameById = await businessTypeNamesById();
    const flattenListingStore = ({ merchants, category_override, ...rest }) => {
      const raw =
        inferStrongStoreCategory(rest.store_name, rest.description) ||
        category_override ||
        merchants?.business_type ||
        null;
      return { ...rest, business_type: (raw && typeNameById.get(String(raw))) || raw };
    };

    let categories;
    if (String(req.query.include_categories || '') === 'true') {
      let categorySource = needsPostFilterPagination ? eligibleStores : null;
      if (!categorySource) {
        const { data: wide, error: wideError } = await supabasePublic
          .from('stores')
          .select(
            `
              id,
              store_name,
              description,
              category_override,
              merchants!inner ( business_type, is_active, approval_status )
            `,
          )
          .eq('is_active', true)
          .eq('merchants.is_active', true)
          .eq('merchants.approval_status', 'approved')
          .limit(500);
        if (wideError) console.warn('store categories lookup:', wideError.message);
        categorySource = wide || eligibleStores;
      }
      const { data: types, error: typesError } = await supabasePublic
        .from('business_types')
        .select('id, name, icon');
      if (typesError) console.warn('business types for categories:', typesError.message);
      categories = categoriesForStores(categorySource, types || []);
    }

    stores = stores.map(flattenListingStore);
    stores = stores.map((s) => enrichStoreForCustomerListing(s));

    // Serve immediately; verify any not-yet-checked stores in the background
    // so a wrong merchant-picked category self-heals without a redeploy.
    backfillStoreCategories(data);

    return res.json(categories ? { stores, categories } : { stores });
  } catch (error) {
    console.error('get /stores error:', error);
    return res.status(500).json({
      error: 'Failed to load stores',
      details: error.message || 'Please try again later',
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Onboarding: couriers & merchants (auth required)
// ─────────────────────────────────────────────────────────────────────────────

// POST /couriers/onboarding/profile
app.post('/couriers/onboarding/profile', requireAuth, async (req, res) => {
  try {
    const {
      fullName,
      nationalId,
      dateOfBirth,
      city,
      profilePhotoBase64,
      nationalIdPhotoBase64,
    } = req.body || {};

    const data = await upsertCourierProfile({
      userId: req.userId,
      fullName,
      nationalId,
      dateOfBirth,
      city,
      profilePhotoBase64,
      nationalIdPhotoBase64,
    });

    return res.json(data);
  } catch (error) {
    console.error('courier profile onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save courier profile' });
  }
});

// POST /couriers/onboarding/vehicle
app.post('/couriers/onboarding/vehicle', requireAuth, async (req, res) => {
  try {
    const {
      vehicleType,
      brand,
      model,
      year,
      color,
      licensePlate,
      vehiclePhotoBase64,
      registrationCertificateBase64,
    } = req.body || {};

    const data = await saveCourierVehicle({
      userId: req.userId,
      vehicleType,
      brand,
      model,
      year,
      color,
      licensePlate,
      vehiclePhotoBase64,
      registrationCertificateBase64,
    });

    return res.json(data);
  } catch (error) {
    console.error('courier vehicle onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save courier vehicle' });
  }
});

// GET /courier/vehicle — get the active vehicle for the logged-in courier
app.get('/courier/vehicle', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data, error } = await supabase
      .from('courier_vehicles')
      .select(
        'id, courier_id, vehicle_type, brand, model, year, color, license_plate, delivery_bag_available, vehicle_photo_url, registration_certificate_url, is_active, created_at, updated_at',
      )
      .eq('courier_id', req.userId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) {
      console.error('get /courier/vehicle error:', error);
      throw new Error(error.message || 'Failed to load courier vehicle');
    }

    let vehicle = Array.isArray(data) && data.length > 0 ? data[0] : null;

    // Attempt to create a signed URL for the vehicle photo if we have a storage URL
    if (vehicle?.vehicle_photo_url) {
      try {
        const originalUrl = vehicle.vehicle_photo_url;
        const u = new URL(originalUrl);
        const parts = u.pathname.split('/').filter(Boolean);
        // Expected patterns:
        // /storage/v1/object/public/<bucket>/<path>
        // /storage/v1/object/<bucket>/<path>
        const objectIdx = parts.findIndex((p) => p === 'object');
        if (objectIdx !== -1) {
          const afterObject = parts.slice(objectIdx + 1);
          if (afterObject.length >= 2) {
            const bucket = afterObject[0] === 'public' ? afterObject[1] : afterObject[0];
            const pathParts =
              afterObject[0] === 'public' ? afterObject.slice(2) : afterObject.slice(1);
            const path = decodeURIComponent(pathParts.join('/'));
            if (bucket && path) {
              const { data: signed, error: signErr } = await supabase.storage
                .from(bucket)
                .createSignedUrl(path, 60 * 60); // 1 hour
              if (!signErr && signed?.signedUrl) {
                vehicle = { ...vehicle, vehicle_photo_signed_url: signed.signedUrl };
              }
            }
          }
        }
      } catch (e) {
        console.error('Failed to sign vehicle photo URL:', e);
      }
    }

    return res.json({ vehicle });
  } catch (error) {
    console.error('get /courier/vehicle error:', error);
    return res.status(500).json({
      error: 'Failed to load courier vehicle',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /couriers/onboarding/driver-license
app.post('/couriers/onboarding/driver-license', requireAuth, async (req, res) => {
  try {
    const { licenseNumber, expiryDate, frontBase64, backBase64, selfieBase64 } = req.body || {};

    const data = await saveCourierDriverLicense({
      userId: req.userId,
      licenseNumber,
      expiryDate,
      frontBase64,
      backBase64,
      selfieBase64,
    });

    return res.json(data);
  } catch (error) {
    console.error('courier driver-license onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save driver license' });
  }
});

// POST /couriers/onboarding/payout-method
app.post('/couriers/onboarding/payout-method', requireAuth, async (req, res) => {
  try {
    if (!(await courierPayoutsEnabled(req.userId))) {
      return res.status(403).json({
        error: 'Payouts are off for this account',
        details: 'DOT pays this rider directly, so a payout account is not used.',
      });
    }
    const { methodType, provider, providerCode, accountNumber, accountName, detectionMethod, secondary } = req.body || {};
    const data = await saveCourierPayoutMethod({
      userId: req.userId,
      methodType,
      provider,
      providerCode,
      accountNumber,
      accountName,
      detectionMethod,
    });
    if (secondary?.provider && secondary?.accountNumber) {
      await saveCourierPayoutMethod({
        userId: req.userId,
        methodType: secondary.methodType || 'mobile_money',
        provider: secondary.provider,
        providerCode: secondary.providerCode,
        accountNumber: secondary.accountNumber,
        accountName: secondary.accountName || null,
        detectionMethod: secondary.detectionMethod,
        isDefault: false,
      });
    }
    return res.json(data);
  } catch (error) {
    console.error('courier payout onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save payout method' });
  }
});

// POST /merchants/onboarding/payout-method — save merchant payout destination
app.post('/merchants/onboarding/payout-method', requireAuth, async (req, res) => {
  try {
    const { methodType, provider, providerCode, accountNumber, accountName, detectionMethod, secondary } = req.body || {};
    const data = await saveMerchantPayoutMethod({
      userId: req.userId,
      methodType,
      provider,
      providerCode,
      accountNumber,
      accountName,
      detectionMethod,
    });
    if (secondary?.provider && secondary?.accountNumber) {
      await saveMerchantPayoutMethod({
        userId: req.userId,
        methodType: secondary.methodType || 'mobile_money',
        provider: secondary.provider,
        providerCode: secondary.providerCode,
        accountNumber: secondary.accountNumber,
        accountName: secondary.accountName || null,
        detectionMethod: secondary.detectionMethod,
        isDefault: false,
      });
    }
    return res.json(data);
  } catch (error) {
    console.error('merchant payout onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save payout method' });
  }
});

// GET /merchant/payout-method — fetch default merchant payout destination
app.get('/merchant/payout-method', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data, error } = await supabase
      .from('merchant_payout_methods')
      .select('id, method_type, provider, provider_code, account_number, account_name, is_default, is_verified')
      .eq('merchant_id', req.userId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('get /merchant/payout-method error:', error);
      throw new Error(error.message || 'Failed to load payout method');
    }
    return res.json({ payoutMethod: data || null });
  } catch (error) {
    console.error('get /merchant/payout-method error:', error);
    return res.status(500).json({
      error: 'Failed to load payout method',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/payout-accounts — where a withdrawal can go: the store's own
// payout account, and each branch that has its own account.
app.get('/merchant/payout-accounts', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const [main, branches] = await Promise.all([
      payoutDestinationFor(supabase, req.userId, 'merchant'),
      loadMerchantBranchPayouts(supabase, req.userId),
    ]);
    return res.json({
      main: main?.kind === 'merchant' ? main : null,
      branches: branches.map(branchPayoutDestination).filter(Boolean),
    });
  } catch (error) {
    console.error('get /merchant/payout-accounts error:', error);
    return res.status(500).json({ error: 'Failed to load payout accounts', details: error.message });
  }
});

// POST /payments/wallet/detect-provider — phone → likely mobile money provider
// Public utility; clients can also do this offline via frontend/utils/walletProvider.js
app.post('/payments/wallet/detect-provider', (req, res) => {
  const phone = req.body?.phone || req.query?.phone || '';
  const normalized = normalizeZwPhone(phone);
  const provider = detectProviderFromPhone(normalized);
  return res.json({
    phone: normalized,
    provider: provider || null,
  });
});

// GET /courier/payout-method — get default payout method for courier wallet
app.get('/courier/payout-method', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    if (!(await courierPayoutsEnabled(req.userId))) {
      return res.json({ payoutsEnabled: false, payoutMethod: null });
    }

    const { data, error } = await supabase
      .from('courier_payout_methods')
      .select('id, method_type, provider, provider_code, account_number, account_name, is_default')
      .eq('courier_id', req.userId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('get /courier/payout-method error:', error);
      throw new Error(error.message || 'Failed to load payout method');
    }

    return res.json({ payoutsEnabled: true, payoutMethod: data || null });
  } catch (error) {
    console.error('get /courier/payout-method error:', error);
    return res.status(500).json({
      error: 'Failed to load payout method',
      details: error.message || 'Please try again later',
    });
  }
});

// List all documents uploaded by the authenticated courier
app.get('/courier/documents', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data, error } = await supabase
      .from('courier_documents')
      .select('id, courier_id, document_type, document_url, status, created_at')
      .eq('courier_id', req.userId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('get /courier/documents error:', error);
      throw new Error(error.message || 'Failed to load documents');
    }

    return res.json({ documents: data || [] });
  } catch (error) {
    console.error('get /courier/documents error:', error);
    return res.status(500).json({
      error: 'Failed to load documents',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchants/onboarding
app.post('/merchants/onboarding', requireAuth, async (req, res) => {
  try {
    const {
      businessName,
      businessType,
      storeName,
      ownerName,
      phone,
      email,
      address,
      address_line2,
      city,
      state_province,
      postal_code,
      country,
      latitude,
      longitude,
      description,
      operating_hours,
      is_open,
      delivery_radius_km,
      business_registration_number,
      tax_id,
      storeLogoBase64,
      storeBannerBase64,
      ownerIdBase64,
      businessCertificateBase64,
      proofOfAddressBase64,
    } = req.body || {};

    const data = await upsertMerchantOnboarding({
      userId: req.userId,
      businessName,
      businessType,
      storeName,
      ownerName,
      phone,
      email,
      address,
      address_line2,
      city,
      state_province,
      postal_code,
      country,
      latitude,
      longitude,
      description,
      operating_hours,
      is_open,
      delivery_radius_km,
      business_registration_number,
      tax_id,
      storeLogoBase64,
      storeBannerBase64,
      ownerIdBase64,
      businessCertificateBase64,
      proofOfAddressBase64,
    });

    return res.json(data);
  } catch (error) {
    console.error('merchant onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to save merchant onboarding' });
  }
});

// PATCH /merchant/profile — update merchant (business_name, business_type, business_registration_number, tax_id)
app.patch('/merchant/profile', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { business_name, business_type, business_registration_number, tax_id } = req.body || {};
    const update = {};
    if (business_name !== undefined && String(business_name).trim()) update.business_name = String(business_name).trim();
    if (business_type !== undefined) update.business_type = business_type ? String(business_type).trim() : null;
    if (business_registration_number !== undefined) update.business_registration_number = business_registration_number ? String(business_registration_number).trim() : null;
    if (tax_id !== undefined) update.tax_id = tax_id ? String(tax_id).trim() : null;
    if (Object.keys(update).length === 0) {
      return res.status(400).json({
        error: 'No fields to update',
        details: 'Provide at least one of: business_name, business_type, business_registration_number, tax_id',
      });
    }

    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .update(update)
      .eq('id', req.userId)
      .select('id, business_name, business_type, business_registration_number, tax_id, is_active')
      .maybeSingle();

    if (merchantError) {
      console.error('patch /merchant/profile error:', merchantError);
      throw new Error(merchantError.message || 'Failed to update merchant profile');
    }

    if (!merchantRow) {
      return res.status(404).json({ error: 'Merchant not found' });
    }

    // Business type changed — re-verify against the store's name/description
    // so a merchant's manual re-pick can't reintroduce a wrong category.
    if (update.business_type !== undefined) {
      try {
        const { data: stores } = await supabase
          .from('stores')
          .select('id, store_name, description')
          .eq('merchant_id', req.userId);
        for (const store of stores || []) {
          const shownAs = await settleStoreCategory({
            storeId: store.id,
            storeName: store.store_name,
            description: store.description || '',
            declaredType: merchantRow.business_type,
          });
          // Check unavailable: show the merchant's new pick, not the old result.
          if (!shownAs) await supabase.from('stores').update({ category_override: null }).eq('id', store.id);
        }
      } catch (err) {
        console.warn('[CategoryVerify] profile update verification skipped:', err?.message);
      }
    }

    return res.json(merchantRow);
  } catch (error) {
    console.error('patch /merchant/profile error:', error);
    return res.status(500).json({
      error: 'Failed to update merchant profile',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/products — list products for stores owned by current merchant
app.get('/merchant/products', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: stores, error: storesError } = await supabase
      .from('stores')
      .select('id')
      .eq('merchant_id', req.userId)
      .eq('is_active', true);

    if (storesError) {
      console.error('merchant products stores error:', storesError);
      throw new Error(storesError.message || 'Failed to load stores for merchant');
    }

    const storeIds = Array.isArray(stores) ? stores.map((s) => s.id) : [];
    if (storeIds.length === 0) {
      return res.json({ products: [] });
    }

    const { data, error } = await supabase
      .from('products')
      .select(
        `
        id,
        store_id,
        category_id,
        name,
        description,
        price,
        unit,
        is_available,
        is_featured,
        display_order,
        stock_quantity,
        image_url,
        product_categories ( name )
      `,
      )
      .in('store_id', storeIds)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      console.error('merchant products query error:', error);
      throw new Error(error.message || 'Failed to load products');
    }

    const productIds = (data || []).map((p) => p.id);
    const groupsMap = await fetchOptionGroupsForProducts(productIds);
    const { data: suggestionRows, error: suggestionError } = productIds.length
      ? await supabase.from('product_suggestions').select('product_id, suggested_product_id, display_order').in('product_id', productIds).order('display_order')
      : { data: [], error: null };
    if (suggestionError) throw new Error(suggestionError.message || 'Failed to load product add-ons');
    const suggestionsMap = {};
    (suggestionRows || []).forEach((row) => {
      if (!suggestionsMap[row.product_id]) suggestionsMap[row.product_id] = [];
      suggestionsMap[row.product_id].push(row.suggested_product_id);
    });

    const products = (data || []).map((p) => ({
      id: p.id,
      store_id: p.store_id,
      category_id: p.category_id,
      name: p.name,
      description: p.description,
      price: p.price,
      unit: p.unit,
      is_available: p.is_available,
      is_featured: p.is_featured,
      display_order: p.display_order || 0,
      stock_quantity: p.stock_quantity,
      image_url: p.image_url,
      category_name:
        (Array.isArray(p.product_categories)
          ? p.product_categories[0]?.name
          : p.product_categories?.name) || null,
      option_groups: groupsMap[p.id] || [],
      suggested_product_ids: suggestionsMap[p.id] || [],
    }));

    return res.json({ products });
  } catch (error) {
    console.error('get /merchant/products error:', error);
    return res.status(500).json({
      error: 'Failed to load products',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /stores/:storeId/menu — public menu for a store (categories + products)
app.get('/stores/:storeId/menu', async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, is_active, is_open, operating_hours, merchants!inner ( is_active, approval_status )')
      .eq('id', storeId)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved')
      .maybeSingle();

    if (storeError || !store || store.is_active === false) {
      return res.status(404).json({ error: 'Store not found' });
    }

    // Closed stores are still browsable — ordering is blocked separately
    // at POST /orders, which keeps assertStoreAcceptingOrders.

    const { data: productsData, error: productsError } = await supabase
      .from('products')
      .select(
        `
        id,
        store_id,
        category_id,
        name,
        description,
        price,
        unit,
        is_available,
        is_featured,
        display_order,
        image_url,
        product_categories ( name )
      `,
      )
      .eq('store_id', storeId)
      .eq('is_available', true)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    if (productsError) {
      console.error('public store menu products error:', productsError);
      throw new Error(productsError.message || 'Failed to load menu');
    }

    const menuProductIds = (productsData || []).map((p) => p.id);
    const menuGroupsMap = await fetchOptionGroupsForProducts(menuProductIds);
    const { data: menuSuggestionRows, error: menuSuggestionError } = menuProductIds.length
      ? await supabase.from('product_suggestions').select('product_id, suggested_product_id, display_order').in('product_id', menuProductIds).order('display_order')
      : { data: [], error: null };
    if (menuSuggestionError) throw new Error(menuSuggestionError.message || 'Failed to load product add-ons');
    const menuSuggestionsMap = {};
    (menuSuggestionRows || []).forEach((row) => {
      if (!menuSuggestionsMap[row.product_id]) menuSuggestionsMap[row.product_id] = [];
      menuSuggestionsMap[row.product_id].push(row.suggested_product_id);
    });

    const products = (productsData || []).map((p) => {
      const categoryName =
        (Array.isArray(p.product_categories)
          ? p.product_categories[0]?.name
          : p.product_categories?.name) || 'Other';
      return {
        id: p.id,
        store_id: p.store_id,
        name: p.name,
        description: p.description,
        // Customer-facing price = merchant base price + platform markup.
        // The markup stays with DOT on every transaction; the merchant is
        // credited their base price when the order is paid.
        price: applyPlatformMarkup(p.price),
        unit: p.unit,
        is_available: p.is_available,
        is_featured: p.is_featured,
        display_order: p.display_order || 0,
        image_url: p.image_url,
        category: categoryName,
        option_groups: (menuGroupsMap[p.id] || []).map((g) => ({
          ...g,
          options: g.options
            .filter((o) => o.is_available !== false)
            .map((o) => ({ ...o, price_adjustment: applyPlatformMarkup(o.price_adjustment) })),
        })),
        suggested_product_ids: menuSuggestionsMap[p.id] || [],
      };
    });

    const categorySet = new Set();
    products.forEach((p) => {
      if (p.is_featured) categorySet.add('Popular');
      if (p.category) categorySet.add(p.category);
    });

    // Order tabs by the merchant's own category display_order (set from
    // MenuManagementScreen) instead of "whichever product happens to sort
    // first" — otherwise merchant and customer can see a different order.
    const { data: categoryRows } = await supabase
      .from('product_categories')
      .select('name')
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });

    const categories = [];
    if (categorySet.has('Popular')) categories.push('Popular');
    (categoryRows || []).forEach((c) => {
      if (categorySet.has(c.name) && !categories.includes(c.name)) categories.push(c.name);
    });
    // Anything left (e.g. the 'Other' fallback, or a category not found in
    // product_categories) still needs a tab — append in whatever order.
    categorySet.forEach((name) => {
      if (!categories.includes(name)) categories.push(name);
    });
    if (categories.length === 0) categories.push('Menu');

    return res.json({ categories, products });
  } catch (error) {
    console.error('get /stores/:storeId/menu error:', error);
    return res.status(500).json({
      error: 'Failed to load menu',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /stores/:storeId/delivery-fee?delivery_lat=&delivery_lng= — estimate delivery fee for a store
// GET /stores/:storeId/partners — stores in the same complex the customer can
// also order from in this order (one payment, one courier).
app.get('/stores/:storeId/partners', async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    return res.json({
      stores: await customerPartnerStores(supabase, req.params.storeId),
      // Added to delivery when the customer also orders from a partner store.
      extra_stop_fee_usd: extraStopFeeUsd(),
    });
  } catch (error) {
    if (error instanceof PartnerError) return res.status(error.status).json({ error: error.message });
    console.error('get /stores/:storeId/partners error:', error);
    return res.status(500).json({ error: 'Failed to load partner stores', details: error.message || 'Please try again later' });
  }
});

app.get('/stores/:storeId/delivery-fee', async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const deliveryLat = parseFloat(req.query.delivery_lat);
    const deliveryLng = parseFloat(req.query.delivery_lng);
    if (!Number.isFinite(deliveryLat) || !Number.isFinite(deliveryLng)) {
      return res.status(400).json({ error: 'delivery_lat and delivery_lng are required' });
    }
    const { data: store, error } = await supabase
      .from('stores')
      .select('id, latitude, longitude, is_active, is_open, operating_hours, delivery_radius_km, merchants!inner ( is_active, approval_status )')
      .eq('id', storeId)
      .eq('is_active', true)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved')
      .maybeSingle();
    if (error || !store) return res.status(404).json({ error: 'Store not found' });
    // A store with branches delivers from the one that would take this order.
    const branches = (await loadBranchesByStore(supabase, [store.id])).get(store.id) || [];
    const pickup = branches.length ? chooseBranch(store, branches, deliveryLat, deliveryLng).location : store;
    const distanceKm = haversineKm(pickup.latitude, pickup.longitude, deliveryLat, deliveryLng);
    const quote = deliveryFeeQuote(distanceKm);
    return res.json({
      ...(branches.length ? { branch_name: pickup.name || null } : {}),
      delivery_fee: quote.fee,
      distance_km: quote.distance_km,
      is_capped: quote.capped,
      max_delivery_fee: quote.cap,
      is_rush_hour: isRushHour(),
    });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to calculate delivery fee' });
  }
});

// PATCH /merchant/products/reorder — persist the exact customer-facing order.
app.patch('/merchant/products/reorder', requireAuth, async (req, res) => {
  try {
    const { store_id, product_ids } = req.body || {};
    if (!store_id || !Array.isArray(product_ids)) {
      return res.status(400).json({ error: 'store_id and product_ids are required' });
    }
    const { data: store } = await supabase.from('stores').select('id').eq('id', store_id).eq('merchant_id', req.userId).maybeSingle();
    if (!store) return res.status(403).json({ error: 'Forbidden' });

    const uniqueIds = [...new Set(product_ids.filter(Boolean))];
    const { data: owned, error: ownedError } = await supabase.from('products').select('id').eq('store_id', store_id).in('id', uniqueIds);
    if (ownedError) throw new Error(ownedError.message);
    if ((owned || []).length !== uniqueIds.length) {
      return res.status(400).json({ error: 'One or more products do not belong to this store' });
    }
    const updates = uniqueIds.map((id, display_order) =>
      supabase.from('products').update({ display_order }).eq('id', id).eq('store_id', store_id),
    );
    const results = await Promise.all(updates);
    const failed = results.find((result) => result.error);
    if (failed) throw new Error(failed.error.message);
    return res.json({ product_ids: uniqueIds });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to reorder products', details: error.message });
  }
});

// PATCH /merchant/products/:id — update product fields (only for merchant's own products)
app.patch('/merchant/products/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, store_id')
      .eq('id', id)
      .maybeSingle();

    if (productError) {
      console.error('merchant products find error:', productError);
      throw new Error(productError.message || 'Failed to load product');
    }

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', product.store_id)
      .maybeSingle();

    if (storeError) {
      console.error('merchant products store check error:', storeError);
      throw new Error(storeError.message || 'Failed to verify store ownership');
    }

    if (!store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot modify this product' });
    }

    const { name, description, price, is_available, is_featured, image_url, category_id, category_name, unit, option_groups, suggested_product_ids, stock_quantity, display_order } = req.body || {};

    let resolvedCategoryId = category_id !== undefined ? (category_id || null) : undefined;
    if (resolvedCategoryId === undefined && category_name !== undefined && String(category_name || '').trim()) {
      const catName = String(category_name).trim();
      const { data: existing } = await supabase
        .from('product_categories')
        .select('id')
        .eq('store_id', product.store_id)
        .ilike('name', catName)
        .maybeSingle();
      if (existing) {
        resolvedCategoryId = existing.id;
      } else {
        const { data: created } = await supabase
          .from('product_categories')
          .insert({ store_id: product.store_id, name: catName })
          .select('id')
          .single();
        if (created) resolvedCategoryId = created.id;
      }
    }

    const update = {};
    if (name !== undefined) update.name = String(name).trim();
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (price !== undefined && price !== null && price !== '') {
      update.price = Number(price);
    }
    if (is_available !== undefined) update.is_available = !!is_available;
    if (is_featured !== undefined) update.is_featured = !!is_featured;
    if (image_url !== undefined) update.image_url = image_url ? String(image_url).trim() : null;
    if (resolvedCategoryId !== undefined) update.category_id = resolvedCategoryId;
    if (unit !== undefined) update.unit = unit === 'kg' ? 'kg' : 'item';
    if (display_order !== undefined && Number.isFinite(Number(display_order))) {
      update.display_order = Math.max(0, Math.floor(Number(display_order)));
    }
    // Optional inventory tracking: null clears tracking; restocking >0 re-enables
    if (stock_quantity !== undefined) {
      const qty = stock_quantity === null || stock_quantity === '' ? null : Math.max(0, Math.floor(Number(stock_quantity)));
      update.stock_quantity = Number.isFinite(qty) || qty === null ? qty : null;
      if (update.stock_quantity === 0) update.is_available = false;
      else if (update.stock_quantity > 0 && is_available === undefined) update.is_available = true;
    }

    if (Object.keys(update).length === 0 && option_groups === undefined && suggested_product_ids === undefined) {
      return res.status(400).json({
        error: 'No fields to update',
        details: 'Provide at least one updatable field',
      });
    }

    let updated;
    if (Object.keys(update).length > 0) {
      const { data, error: updateError } = await supabase
        .from('products')
        .update(update)
        .eq('id', id)
        .select('id, store_id, name, description, price, unit, is_available, is_featured, image_url, stock_quantity')
        .maybeSingle();

      if (updateError) {
        console.error('merchant products update error:', updateError);
        throw new Error(updateError.message || 'Failed to update product');
      }

      if (!data) {
        // The pre-check found the product, but the update returned 0 rows (e.g. deleted concurrently).
        // Don't crash with PGRST116; return a clean 404.
        return res.status(404).json({ error: 'Product not found' });
      }
      updated = data;
    } else {
      const { data } = await supabase
        .from('products')
        .select('id, store_id, name, description, price, unit, is_available, is_featured, image_url, stock_quantity')
        .eq('id', id)
        .maybeSingle();
      if (!data) return res.status(404).json({ error: 'Product not found' });
      updated = data;
    }

    if (option_groups !== undefined) {
      await replaceProductOptionGroups(id, option_groups);
    }
    if (suggested_product_ids !== undefined) {
      const ids = [...new Set(Array.isArray(suggested_product_ids) ? suggested_product_ids.filter((value) => value && value !== id) : [])];
      if (ids.length) {
        const { data: validProducts, error: validError } = await supabase
          .from('products').select('id').eq('store_id', product.store_id).in('id', ids);
        if (validError) throw validError;
        if ((validProducts || []).length !== ids.length) {
          return res.status(400).json({ error: 'Suggested products must belong to the same store' });
        }
      }
      const { error: deleteError } = await supabase.from('product_suggestions').delete().eq('product_id', id);
      if (deleteError) throw deleteError;
      if (ids.length) {
        const { error: insertSuggestionError } = await supabase.from('product_suggestions').insert(
          ids.map((suggestedId, index) => ({ product_id: id, suggested_product_id: suggestedId, display_order: index })),
        );
        if (insertSuggestionError) throw insertSuggestionError;
      }
      updated.suggested_product_ids = ids;
    }
    const groupsMap = await fetchOptionGroupsForProducts([id]);
    return res.json({ ...updated, option_groups: groupsMap[id] || [] });
  } catch (error) {
    console.error('patch /merchant/products/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update product',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/stores — list stores for current merchant (for dashboard)
app.get('/merchant/stores', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    let data, error;
    const fullSelect =
      'id, store_name, logo, banner_url, description, phone, email, address_line1, address_line2, city, state_province, postal_code, country, latitude, longitude, is_open, is_active, operating_hours, delivery_radius_km';
    const minimalSelect = 'id, store_name, logo, merchant_id, created_at';
    let result = await supabase
      .from('stores')
      .select(fullSelect)
      .eq('merchant_id', req.userId)
      .order('created_at', { ascending: false });
    data = result.data;
    error = result.error;
    if (error) {
      console.error('get /merchant/stores Supabase error:', { code: error.code, message: error.message, details: error.details });
      // If full select fails (e.g. missing column in DB), retry with minimal columns
      result = await supabase
        .from('stores')
        .select(minimalSelect)
        .eq('merchant_id', req.userId)
        .order('created_at', { ascending: false });
      data = result.data;
      error = result.error;
    }
    if (error) {
      console.error('get /merchant/stores Supabase retry error:', { code: error.code, message: error.message });
      throw new Error(error.message || 'Failed to load stores');
    }
    const stores = data || [];
    for (const store of stores) {
      try {
        if (store.logo && typeof store.logo === 'string') {
          const pathMatch = store.logo.match(/\/store-logos\/(.+)$/);
          if (pathMatch) {
            const { data: signed, error: signErr } = await supabase.storage
              .from('store-logos')
              .createSignedUrl(pathMatch[1], 3600);
            if (!signErr && signed?.signedUrl) store.logo = signed.signedUrl;
          }
        }
      } catch (e) {
        console.error('store logo signed url error:', e);
      }
    }
    return res.json({ stores });
  } catch (err) {
    console.error('get /merchant/stores error:', err);
    return res.status(500).json({
      error: 'Failed to load stores',
      details: err.message || 'Please try again later',
    });
  }
});

// PATCH /merchant/stores/:id — update store (only merchant's own store)
app.patch('/merchant/stores/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id, store_name, description')
      .eq('id', id)
      .maybeSingle();
    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }
    const {
      store_name,
      logo,
      banner_url,
      description,
      phone,
      email,
      address_line1,
      address_line2,
      city,
      state_province,
      postal_code,
      country,
      latitude,
      longitude,
      is_open,
      is_active,
      operating_hours,
      delivery_radius_km,
    } = req.body || {};
    const update = {};
    if (store_name !== undefined && String(store_name).trim()) update.store_name = String(store_name).trim();
    if (logo !== undefined) update.logo = logo ? String(logo).trim() : null;
    if (banner_url !== undefined) update.banner_url = banner_url ? String(banner_url).trim() : null;
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (phone !== undefined) update.phone = phone ? String(phone).trim() : null;
    if (email !== undefined) update.email = email ? String(email).trim() : null;
    if (address_line1 !== undefined && String(address_line1).trim()) update.address_line1 = String(address_line1).trim();
    if (address_line2 !== undefined) update.address_line2 = address_line2 ? String(address_line2).trim() : null;
    if (city !== undefined && String(city).trim()) update.city = String(city).trim();
    if (state_province !== undefined) update.state_province = state_province ? String(state_province).trim() : null;
    if (postal_code !== undefined) update.postal_code = postal_code ? String(postal_code).trim() : null;
    if (country !== undefined) update.country = country ? String(country).trim() : null;
    if (latitude !== undefined && latitude !== null && latitude !== '') update.latitude = Number(latitude);
    if (longitude !== undefined && longitude !== null && longitude !== '') update.longitude = Number(longitude);
    if (is_open !== undefined) update.is_open = !!is_open;
    if (is_active !== undefined) update.is_active = !!is_active;
    if (operating_hours !== undefined) {
      const hoursProblem = operatingHoursProblem(operating_hours);
      if (hoursProblem) return res.status(400).json({ error: 'Check the opening hours', details: hoursProblem });
      if (operating_hours === null) update.operating_hours = null;
      else if (typeof operating_hours === 'object') update.operating_hours = operating_hours;
    }
    if (delivery_radius_km !== undefined && delivery_radius_km !== null && delivery_radius_km !== '') {
      const radius = Number(delivery_radius_km);
      if (!Number.isFinite(radius) || radius <= 0) {
        return res.status(400).json({
          error: 'Invalid delivery_radius_km',
          details: 'delivery_radius_km must be a positive number (km)',
        });
      }
      update.delivery_radius_km = radius;
    }
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'No fields to update', details: 'Provide at least one updatable field' });
    }
    // Opened by hand: forget any "reopen at" time the DOT team set.
    if (update.is_open === true) await cancelReopen(id);
    const { data: updated, error: updateError } = await supabase
      .from('stores')
      .update(update)
      .eq('id', id)
      .select()
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to update store');

    // Name or description changed: re-check the category in the background.
    const nameChanged = update.store_name !== undefined && update.store_name !== store.store_name;
    const descriptionChanged = update.description !== undefined && (update.description || '') !== (store.description || '');
    if (nameChanged || descriptionChanged) {
      supabase
        .from('merchants')
        .select('business_type')
        .eq('id', req.userId)
        .maybeSingle()
        .then(({ data: merchant }) =>
          settleStoreCategory({
            storeId: id,
            storeName: updated.store_name,
            description: updated.description || '',
            declaredType: merchant?.business_type || '',
          }),
        )
        .catch(() => {});
    }
    return res.json(updated);
  } catch (error) {
    console.error('patch /merchant/stores/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update store',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/settings — app preferences for current merchant (stored in merchant_settings)
app.get('/merchant/settings', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();

    if (merchantError) {
      console.error('get /merchant/settings merchant lookup:', merchantError);
      throw new Error(merchantError.message || 'Failed to verify merchant');
    }
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }

    const { data, error } = await supabase
      .from('merchant_settings')
      .select(
        'new_order_sound, vibration_alerts, auto_accept_orders, default_prep_time, rider_arrived_notification, customer_messages_notification, promotions_notification',
      )
      .eq('merchant_id', req.userId)
      .maybeSingle();

    if (error) {
      console.error('get /merchant/settings error:', error);
      throw new Error(error.message || 'Failed to load merchant settings');
    }

    const s = data || {};
    return res.json({
      new_order_sound: s.new_order_sound ?? true,
      vibration_alerts: s.vibration_alerts ?? true,
      auto_accept_orders: s.auto_accept_orders ?? false,
      default_prep_time: typeof s.default_prep_time === 'number' ? s.default_prep_time : 15,
      rider_arrived_notification: s.rider_arrived_notification ?? true,
      customer_messages_notification: s.customer_messages_notification ?? true,
      promotions_notification: s.promotions_notification ?? true,
    });
  } catch (error) {
    console.error('get /merchant/settings error:', error);
    return res.status(500).json({
      error: 'Failed to load merchant settings',
      details: error.message || 'Please try again later',
    });
  }
});

// PUT /merchant/settings — upsert merchant app preferences
app.put('/merchant/settings', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();

    if (merchantError) {
      console.error('put /merchant/settings merchant lookup:', merchantError);
      throw new Error(merchantError.message || 'Failed to verify merchant');
    }
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }

    const {
      new_order_sound,
      vibration_alerts,
      auto_accept_orders,
      default_prep_time,
      rider_arrived_notification,
      customer_messages_notification,
      promotions_notification,
    } = req.body || {};

    const payload = { merchant_id: req.userId };

    if (new_order_sound !== undefined) payload.new_order_sound = !!new_order_sound;
    if (vibration_alerts !== undefined) payload.vibration_alerts = !!vibration_alerts;
    if (auto_accept_orders !== undefined) payload.auto_accept_orders = !!auto_accept_orders;
    if (default_prep_time !== undefined && default_prep_time !== null && default_prep_time !== '') {
      const n = Number(default_prep_time);
      if (!Number.isNaN(n) && n >= 1 && n <= 180) payload.default_prep_time = Math.round(n);
    }
    if (rider_arrived_notification !== undefined)
      payload.rider_arrived_notification = !!rider_arrived_notification;
    if (customer_messages_notification !== undefined)
      payload.customer_messages_notification = !!customer_messages_notification;
    if (promotions_notification !== undefined) payload.promotions_notification = !!promotions_notification;

    if (Object.keys(payload).length <= 1) {
      return res.status(400).json({
        error: 'No settings to update',
        details: 'Provide at least one setting field',
      });
    }

    const { data, error } = await supabase
      .from('merchant_settings')
      .upsert(payload, { onConflict: 'merchant_id' })
      .select(
        'new_order_sound, vibration_alerts, auto_accept_orders, default_prep_time, rider_arrived_notification, customer_messages_notification, promotions_notification',
      )
      .maybeSingle();

    if (error) {
      console.error('put /merchant/settings error:', error);
      throw new Error(error.message || 'Failed to save merchant settings');
    }

    const s = data || {};
    return res.json({
      new_order_sound: s.new_order_sound ?? true,
      vibration_alerts: s.vibration_alerts ?? true,
      auto_accept_orders: s.auto_accept_orders ?? false,
      default_prep_time: typeof s.default_prep_time === 'number' ? s.default_prep_time : 15,
      rider_arrived_notification: s.rider_arrived_notification ?? true,
      customer_messages_notification: s.customer_messages_notification ?? true,
      promotions_notification: s.promotions_notification ?? true,
    });
  } catch (error) {
    console.error('put /merchant/settings error:', error);
    return res.status(500).json({
      error: 'Failed to save merchant settings',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/help — contact info + FAQs + quick actions (server-driven copy)
app.get('/merchant/help', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();
    if (merchantError) {
      console.error('get /merchant/help merchant lookup:', merchantError);
      throw new Error(merchantError.message || 'Failed to verify merchant');
    }
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }
    const { quickActions, faqs } = getMerchantHelpPayload();
    // Merchant & courier support line — placeholders in env are ignored
    const envPhone = process.env.SUPPORT_PHONE;
    const envEmail = process.env.SUPPORT_EMAIL;
    const phone =
      envPhone && envPhone !== '+263771234567' ? envPhone : '+263788014717';
    const email =
      envEmail && !envEmail.includes('example.com') && !/^contact@/i.test(envEmail)
        ? envEmail
        : 'support@deliveryontime.co.zw';
    return res.json({
      contact: {
        phone,
        email,
        whatsappUrl: process.env.SUPPORT_WHATSAPP_URL || 'https://wa.me/263788014717',
        hours: process.env.SUPPORT_HOURS || 'Mon–Fri 8:00–18:00',
      },
      quickActions,
      faqs,
    });
  } catch (error) {
    console.error('get /merchant/help error:', error);
    return res.status(500).json({
      error: 'Failed to load help',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/customers/create — merchant creates a new customer account
app.post('/merchant/customers/create', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    // Verify caller is a merchant
    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();
    if (merchantError) throw new Error(merchantError.message || 'Failed to verify merchant');
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }

    const { fullName, phone, password } = req.body;

    if (!fullName || !phone || !password) {
      return res.status(400).json({ error: 'fullName, phone and password are required' });
    }
    if (!phone.startsWith('+') || phone.length < 10) {
      return res.status(400).json({ error: 'Invalid phone number format. Use E.164 format e.g. +263712345678' });
    }
    const passwordCheck = await assertStrongPassword(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({ error: passwordCheck.error });
    }

    // Reject duplicate phone
    const existing = await checkPhoneRegistered(phone);
    if (existing.registered) {
      return res.status(409).json({ error: 'An account with this phone number already exists' });
    }

    // Create Supabase Auth user (phone already confirmed — no OTP needed)
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      phone,
      password,
      phone_confirm: true,
    });
    if (authError) throw authError;

    const userId = authData.user.id;

    await ensureUserProfile({ userId, email: null, phone, fullName, role: 'customer', password });

    return res.status(201).json({ success: true, userId, message: 'Customer account created successfully' });
  } catch (error) {
    console.error('POST /merchant/customers/create error:', error);
    return res.status(500).json({ error: 'Failed to create customer', details: error.message });
  }
});

// GET /merchant/support-tickets — current merchant's requests
app.get('/merchant/support-tickets', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();
    if (merchantError) throw new Error(merchantError.message || 'Failed to verify merchant');
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }

    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, reference_code, subject, category, status, created_at')
      .eq('user_id', req.userId)
      .eq('role_context', 'merchant')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('get /merchant/support-tickets error:', error);
      throw new Error(error.message || 'Failed to load tickets');
    }

    return res.json({ tickets: data || [] });
  } catch (error) {
    console.error('get /merchant/support-tickets error:', error);
    return res.status(500).json({
      error: 'Failed to load support tickets',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/support-tickets/:id — single ticket (must belong to user)
app.get('/merchant/support-tickets/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data, error } = await supabase
      .from('support_tickets')
      .select(
        'id, reference_code, subject, category, message, status, created_at, updated_at',
      )
      .eq('id', id)
      .eq('user_id', req.userId)
      .eq('role_context', 'merchant')
      .maybeSingle();

    if (error) {
      console.error('get /merchant/support-tickets/:id error:', error);
      throw new Error(error.message || 'Failed to load ticket');
    }
    if (!data) {
      return res.status(404).json({ error: 'Not found', details: 'Ticket not found' });
    }
    return res.json(data);
  } catch (error) {
    console.error('get /merchant/support-tickets/:id error:', error);
    return res.status(500).json({
      error: 'Failed to load ticket',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/support-tickets — create a help request
app.post('/merchant/support-tickets', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: merchantRow, error: merchantError } = await supabase
      .from('merchants')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();
    if (merchantError) throw new Error(merchantError.message || 'Failed to verify merchant');
    if (!merchantRow) {
      return res.status(403).json({ error: 'Forbidden', details: 'Merchant profile required' });
    }

    const { category, subject, message } = req.body || {};
    const subj = subject != null ? String(subject).trim() : '';
    const msg = message != null ? String(message).trim() : '';
    if (!subj || !msg) {
      return res.status(400).json({
        error: 'Missing fields',
        details: 'subject and message are required',
      });
    }

    let reference_code = `M-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: created, error: insertError } = await supabase
        .from('support_tickets')
        .insert({
          user_id: req.userId,
          role_context: 'merchant',
          category: category ? String(category).trim() : null,
          subject: subj,
          message: msg,
          status: 'open',
          reference_code,
        })
        .select('id, reference_code, subject, category, status, created_at')
        .single();

      if (!insertError && created) {
        return res.status(201).json(created);
      }
      if (insertError?.code === '23505') {
        reference_code = `M-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        continue;
      }
      console.error('post /merchant/support-tickets error:', insertError);
      throw new Error(insertError?.message || 'Failed to create ticket');
    }
    throw new Error('Could not allocate a unique ticket reference');
  } catch (error) {
    console.error('post /merchant/support-tickets error:', error);
    return res.status(500).json({
      error: 'Failed to create support ticket',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /courier/support-tickets — courier submits a help/issue request
app.post('/courier/support-tickets', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { category, subject, message } = req.body || {};
    if (!subject || !message) {
      return res.status(400).json({ error: 'subject and message are required' });
    }
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({
        user_id: req.userId,
        role_context: 'courier',
        category: category || 'general',
        subject: String(subject).trim().slice(0, 255),
        message: String(message).trim(),
        status: 'open',
      })
      .select('id, status, created_at')
      .single();
    if (error) throw new Error(error.message || 'Failed to create ticket');
    return res.status(201).json({ ticket: data });
  } catch (error) {
    console.error('post /courier/support-tickets error:', error);
    return res.status(500).json({
      error: 'Failed to create support ticket',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /customer/support-tickets — customer submits a help/issue request
app.post('/customer/support-tickets', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { category, subject, message } = req.body || {};
    if (!subject || !message) {
      return res.status(400).json({ error: 'subject and message are required' });
    }
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({
        user_id: req.userId,
        role_context: 'customer',
        category: category || 'general',
        subject: String(subject).trim().slice(0, 255),
        message: String(message).trim(),
        status: 'open',
      })
      .select('id, status, created_at')
      .single();
    if (error) throw new Error(error.message || 'Failed to create ticket');
    return res.status(201).json({ ticket: data });
  } catch (error) {
    console.error('post /customer/support-tickets error:', error);
    return res.status(500).json({
      error: 'Failed to create support ticket',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/stores/:id/upload-logo — upload store logo and return URL
app.post('/merchant/stores/:id/upload-logo', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { image_base64 } = req.body || {};

    if (!image_base64) {
      return res.status(400).json({
        error: 'Missing image_base64',
        details: 'image_base64 is required',
      });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    }
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({
        error: 'Unsupported image type',
        details: 'Only PNG, JPEG, and WebP images are accepted.',
      });
    }
    const base64 = match[2];
    const buffer = Buffer.from(base64, 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';

    const filename = `stores/${id}/logo.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('store-logos')
      .upload(filename, buffer, {
        contentType: mime,
        upsert: true,
      });

    if (uploadError) {
      console.error('store logo upload error:', uploadError);
      throw new Error(uploadError.message || 'Failed to upload logo');
    }

    const { data: urlData } = supabase.storage.from('store-logos').getPublicUrl(filename);
    const logoUrl = urlData?.publicUrl || null;

    if (!logoUrl) {
      return res.status(500).json({
        error: 'Failed to resolve logo URL',
        details: 'Upload succeeded but URL could not be resolved',
      });
    }

    // Save on store
    const { error: updateError } = await supabase
      .from('stores')
      .update({ logo: logoUrl })
      .eq('id', id);

    if (updateError) {
      console.error('store logo update error:', updateError);
      throw new Error(updateError.message || 'Failed to update store logo');
    }

    return res.json({ logo_url: logoUrl });
  } catch (error) {
    console.error('post /merchant/stores/:id/upload-logo error:', error);
    return res.status(500).json({
      error: 'Failed to upload logo',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/stores/:id/upload-banner — upload store banner image and return URL
app.post('/merchant/stores/:id/upload-banner', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { image_base64 } = req.body || {};

    if (!image_base64) {
      return res.status(400).json({
        error: 'Missing image_base64',
        details: 'image_base64 is required',
      });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    }
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({
        error: 'Unsupported image type',
        details: 'Only PNG, JPEG, and WebP images are accepted.',
      });
    }
    const base64 = match[2];
    let buffer;
    try {
      buffer = Buffer.from(base64, 'base64');
    } catch (bufErr) {
      console.error('store banner buffer error:', bufErr);
      return res.status(400).json({ error: 'Invalid image', details: bufErr.message || 'Failed to decode base64' });
    }
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';

    const filename = `stores/${id}/banner.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('store-logos')
      .upload(filename, buffer, {
        contentType: mime,
        upsert: true,
      });

    if (uploadError) {
      console.error('store banner upload error:', uploadError);
      return res.status(500).json({
        error: 'Failed to upload banner',
        details: uploadError.message || 'Storage upload failed. Check that the store-logos bucket exists and allows uploads to stores/*.',
      });
    }

    const { data: urlData } = supabase.storage.from('store-logos').getPublicUrl(filename);
    const bannerUrl = urlData?.publicUrl || null;

    if (!bannerUrl) {
      return res.status(500).json({
        error: 'Failed to resolve banner URL',
        details: 'Upload succeeded but URL could not be resolved',
      });
    }

    const { error: updateError } = await supabase
      .from('stores')
      .update({ banner_url: bannerUrl })
      .eq('id', id);

    if (updateError) {
      console.error('store banner update error:', updateError);
      return res.status(500).json({
        error: 'Failed to save banner URL',
        details: updateError.message || 'Database update failed. Ensure the stores table has a banner_url column.',
      });
    }

    return res.json({ banner_url: bannerUrl });
  } catch (error) {
    console.error('post /merchant/stores/:id/upload-banner error:', error);
    return res.status(500).json({
      error: 'Failed to upload banner',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/stores/:storeId/categories — product categories for a store
// If no categories exist yet, seed sensible defaults based on merchant.business_type.
app.get('/merchant/stores/:storeId/categories', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id, store_name')
      .eq('id', storeId)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    let { data: categories, error } = await supabase
      .from('product_categories')
      .select('id, name, display_order')
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('display_order', { ascending: true });

    if (error) throw new Error(error.message || 'Failed to load categories');

    if (!categories || categories.length === 0) {
      // Look up merchant business_type and seed default categories for this type of shop.
      const { data: merchantRow, error: merchantError } = await supabase
        .from('merchants')
        .select('business_type, business_name')
        .eq('id', store.merchant_id)
        .maybeSingle();

      if (merchantError) {
        console.error('merchant categories business_type error:', merchantError);
      } else {
        const hint = [merchantRow?.business_name, store?.store_name].filter(Boolean).join(' ').trim();
        const categoriesToInsert = getSuggestedProductCategoryNames(merchantRow?.business_type || '', {
          businessName: hint,
        });

        const rows = categoriesToInsert.map((name, index) => ({
          store_id: storeId,
          name,
          display_order: index,
          is_active: true,
        }));

        if (rows.length > 0) {
          const { error: insertError } = await supabase
            .from('product_categories')
            .insert(rows);
          if (insertError) {
            console.error('merchant categories seed insert error:', insertError);
          } else {
            const { data: seeded, error: reloadError } = await supabase
              .from('product_categories')
              .select('id, name, display_order')
              .eq('store_id', storeId)
              .eq('is_active', true)
              .order('display_order', { ascending: true });
            if (!reloadError) {
              categories = seeded || [];
            }
          }
        }
      }
    }

    return res.json({ categories: categories || [] });
  } catch (error) {
    console.error('get /merchant/stores/:storeId/categories error:', error);
    return res.status(500).json({
      error: 'Failed to load categories',
      details: error.message || 'Please try again later',
    });
  }
});

// Merchants explicitly manage the category tabs shown inside their store.
app.post('/merchant/stores/:storeId/categories', requireAuth, async (req, res) => {
  try {
    const { storeId } = req.params;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Category name is required' });
    const { data: store } = await supabase.from('stores').select('id').eq('id', storeId).eq('merchant_id', req.userId).maybeSingle();
    if (!store) return res.status(403).json({ error: 'Forbidden' });
    const { data: existing } = await supabase.from('product_categories').select('id, name, display_order').eq('store_id', storeId).ilike('name', name).maybeSingle();
    if (existing) return res.status(409).json({ error: 'A category with this name already exists' });
    const { count } = await supabase.from('product_categories').select('id', { count: 'exact', head: true }).eq('store_id', storeId);
    const { data, error } = await supabase.from('product_categories').insert({ store_id: storeId, name, display_order: count || 0, is_active: true }).select('id, name, display_order').single();
    if (error) throw new Error(error.message);
    return res.status(201).json({ category: data });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to create category', details: error.message });
  }
});

app.patch('/merchant/stores/:storeId/categories/:categoryId', requireAuth, async (req, res) => {
  try {
    const { storeId, categoryId } = req.params;
    const name = req.body?.name === undefined ? undefined : String(req.body.name).trim();
    const displayOrder = req.body?.display_order;
    const { data: store } = await supabase.from('stores').select('id').eq('id', storeId).eq('merchant_id', req.userId).maybeSingle();
    if (!store) return res.status(403).json({ error: 'Forbidden' });
    const update = {};
    if (name !== undefined) {
      if (!name) return res.status(400).json({ error: 'Category name is required' });
      update.name = name;
    }
    if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) update.display_order = Math.max(0, Math.floor(Number(displayOrder)));
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No fields to update' });
    const { data, error } = await supabase.from('product_categories').update(update).eq('id', categoryId).eq('store_id', storeId).select('id, name, display_order').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return res.status(404).json({ error: 'Category not found' });
    return res.json({ category: data });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update category', details: error.message });
  }
});

// PATCH /merchant/stores/:storeId/category-order { category_ids } — the whole
// tab order in one go (as on the admin dashboard; see saveStoreDisplayOrder).
app.patch('/merchant/stores/:storeId/category-order', requireAuth, async (req, res) => {
  try {
    const { data: store } = await supabase.from('stores').select('id').eq('id', req.params.storeId).eq('merchant_id', req.userId).maybeSingle();
    if (!store) return res.status(403).json({ error: 'Forbidden' });
    const result = await saveStoreDisplayOrder('product_categories', req.params.storeId, req.body?.category_ids);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    console.error('patch /merchant/stores/:storeId/category-order error:', error);
    return res.status(500).json({ error: 'Failed to save category order', details: error.message });
  }
});

app.delete('/merchant/stores/:storeId/categories/:categoryId', requireAuth, async (req, res) => {
  try {
    const { storeId, categoryId } = req.params;
    const { data: store } = await supabase.from('stores').select('id').eq('id', storeId).eq('merchant_id', req.userId).maybeSingle();
    if (!store) return res.status(403).json({ error: 'Forbidden' });
    const { count } = await supabase.from('products').select('id', { count: 'exact', head: true }).eq('store_id', storeId).eq('category_id', categoryId);
    if (count > 0) return res.status(409).json({ error: 'Move or delete products in this category first' });
    const { error } = await supabase.from('product_categories').delete().eq('id', categoryId).eq('store_id', storeId);
    if (error) throw new Error(error.message);
    return res.status(204).send();
  } catch (error) {
    return res.status(500).json({ error: 'Failed to delete category', details: error.message });
  }
});

// POST /merchant/products — create product (store must belong to merchant)
app.post('/merchant/products', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { store_id, name, description, price, category_id, category_name, unit, image_url, is_available, is_featured, option_groups, suggested_product_ids, stock_quantity } = req.body || {};
    if (!store_id || !name || price === undefined || price === null) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'store_id, name, and price are required',
      });
    }
    const { data: store, error: storeError } = await supabaseAdmin
      .from('stores')
      .select('id')
      .eq('id', store_id)
      .eq('merchant_id', req.userId)
      .maybeSingle();
    if (storeError || !store) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    let resolvedCategoryId = category_id || null;
    if (!resolvedCategoryId && category_name && String(category_name).trim()) {
      const catName = String(category_name).trim();
      const { data: existing } = await supabaseAdmin
        .from('product_categories')
        .select('id')
        .eq('store_id', store_id)
        .ilike('name', catName)
        .maybeSingle();
      if (existing) {
        resolvedCategoryId = existing.id;
      } else {
        const { data: created } = await supabaseAdmin
          .from('product_categories')
          .insert({ store_id, name: catName })
          .select('id')
          .single();
        if (created) resolvedCategoryId = created.id;
      }
    }

    const insert = {
      store_id,
      name: String(name).trim(),
      description: description ? String(description).trim() : null,
      price: Number(price),
      unit: unit === 'kg' ? 'kg' : 'item',
      image_url: image_url ? String(image_url).trim() : null,
      is_available: is_available !== false,
      is_featured: !!is_featured,
    };
    // Optional inventory tracking: null = untracked (never auto-disabled)
    if (stock_quantity !== undefined) {
      const qty = stock_quantity === null || stock_quantity === '' ? null : Math.max(0, Math.floor(Number(stock_quantity)));
      insert.stock_quantity = Number.isFinite(qty) || qty === null ? qty : null;
      if (insert.stock_quantity === 0) insert.is_available = false;
    }
    if (resolvedCategoryId) insert.category_id = resolvedCategoryId;
    // New products appear after the merchant's deliberately arranged items.
    const { data: lastProduct } = await supabaseAdmin
      .from('products')
      .select('display_order')
      .eq('store_id', store_id)
      .order('display_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    insert.display_order = (lastProduct?.display_order ?? -1) + 1;
    const { data: created, error: insertError } = await supabaseAdmin
      .from('products')
      .insert(insert)
      .select('id, store_id, name, description, price, unit, image_url, is_available, is_featured, category_id, stock_quantity')
      .single();
    if (insertError) {
      console.error('post /merchant/products error:', insertError);
      throw new Error(insertError.message || 'Failed to create product');
    }
    if (Array.isArray(option_groups)) {
      await replaceProductOptionGroups(created.id, option_groups);
    }
    const suggestedIds = [...new Set(Array.isArray(suggested_product_ids) ? suggested_product_ids.filter((id) => id && id !== created.id) : [])];
    if (suggestedIds.length) {
      const { data: validProducts } = await supabaseAdmin.from('products').select('id').eq('store_id', store_id).in('id', suggestedIds);
      if ((validProducts || []).length !== suggestedIds.length) {
        return res.status(400).json({ error: 'Suggested products must belong to the same store' });
      }
      await supabaseAdmin.from('product_suggestions').insert(
        suggestedIds.map((suggestedId, index) => ({ product_id: created.id, suggested_product_id: suggestedId, display_order: index })),
      );
    }
    const groupsMap = await fetchOptionGroupsForProducts([created.id]);
    return res.status(201).json({ ...created, option_groups: groupsMap[created.id] || [], suggested_product_ids: suggestedIds });
  } catch (error) {
    console.error('post /merchant/products error:', error);
    return res.status(500).json({
      error: 'Failed to create product',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/products/upload-image — upload a product image and return its URL
app.post('/merchant/products/upload-image', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { store_id, image_base64 } = req.body || {};

    if (!store_id || !image_base64) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'store_id and image_base64 are required',
      });
    }

    // Ensure store belongs to this merchant
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    // Parse data URL
    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    }
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({
        error: 'Unsupported image type',
        details: 'Only PNG, JPEG, and WebP images are accepted.',
      });
    }
    const base64 = match[2];
    const buffer = Buffer.from(base64, 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';

    const filename = `${store_id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(filename, buffer, {
        contentType: mime,
        upsert: true,
      });

    if (uploadError) {
      console.error('product image upload error:', uploadError);
      throw new Error(uploadError.message || 'Failed to upload image');
    }

    const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(filename);
    const imageUrl = urlData?.publicUrl || null;

    if (!imageUrl) {
      return res.status(500).json({
        error: 'Failed to resolve image URL',
        details: 'Upload succeeded but URL could not be resolved',
      });
    }

    return res.json({ image_url: imageUrl });
  } catch (error) {
    console.error('post /merchant/products/upload-image error:', error);
    return res.status(500).json({
      error: 'Failed to upload image',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/promotions/upload-image — upload a promo image and return its URL
app.post('/merchant/promotions/upload-image', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { store_id, image_base64 } = req.body || {};

    if (!store_id || !image_base64) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'store_id and image_base64 are required',
      });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    }
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({
        error: 'Unsupported image type',
        details: 'Only PNG, JPEG, and WebP images are accepted.',
      });
    }
    const base64 = match[2];
    const buffer = Buffer.from(base64, 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';

    const filename = `promotions/${store_id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('promo-images')
      .upload(filename, buffer, {
        contentType: mime,
        upsert: true,
      });

    if (uploadError) {
      console.error('promo image upload error:', uploadError);
      throw new Error(uploadError.message || 'Failed to upload image');
    }

    const { data: urlData } = supabase.storage.from('promo-images').getPublicUrl(filename);
    const imageUrl = urlData?.publicUrl || null;

    if (!imageUrl) {
      return res.status(500).json({
        error: 'Failed to resolve image URL',
        details: 'Upload succeeded but URL could not be resolved',
      });
    }

    return res.json({ image_url: imageUrl });
  } catch (error) {
    console.error('post /merchant/promotions/upload-image error:', error);
    return res.status(500).json({
      error: 'Failed to upload image',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /public/promotions — list active promo deals (for customer app home screen)
app.get('/public/promotions', async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const now = new Date().toISOString();
    console.log('[PublicPromos] Request at', now);

    const { data, error } = await supabase
      .from('promotions')
      .select(
        `
        id,
        store_id,
        title,
        description,
        tag,
        category,
        image_url,
        is_active,
        starts_at,
        ends_at,
        stores!inner (
          store_name,
          logo,
          city,
          is_active,
          merchants!inner ( is_active, approval_status )
        )
      `,
      )
      .eq('stores.is_active', true)
      .eq('stores.merchants.is_active', true)
      .eq('stores.merchants.approval_status', 'approved')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('[PublicPromos] Supabase error', { code: error.code, message: error.message, details: error.details });
      throw new Error(error.message || 'Failed to load promotions');
    }

    console.log('[PublicPromos] Total rows count:', Array.isArray(data) ? data.length : 0);

    // Filtering in JS so every exclusion is loggable, with one forgiving
    // rule: an ends_at stored at exactly midnight (a date-only pick like
    // "ends July 8") means end OF that day, not its first second.
    const nowMs = Date.now();
    const live = (data || []).filter((p) => {
      if (p.is_active !== true) {
        console.log(`[PublicPromos] Excluding "${p.title}" (${p.id}): is_active=${p.is_active}`);
        return false;
      }
      if (p.starts_at) {
        const startMs = Date.parse(p.starts_at);
        if (Number.isFinite(startMs) && startMs > nowMs) {
          console.log(`[PublicPromos] Excluding "${p.title}" (${p.id}): starts_at ${p.starts_at} is in the future`);
          return false;
        }
      }
      if (p.ends_at) {
        let endMs = Date.parse(p.ends_at);
        if (Number.isFinite(endMs)) {
          const end = new Date(endMs);
          if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0 && end.getUTCSeconds() === 0) {
            endMs += 24 * 60 * 60 * 1000 - 1000; // date-only → inclusive end of day
          }
          if (endMs < nowMs) {
            console.log(`[PublicPromos] Excluding "${p.title}" (${p.id}): ends_at ${p.ends_at} has passed`);
            return false;
          }
        }
      }
      return true;
    }).slice(0, 20);

    const deals = live.map((p) => ({
      id: p.id,
      store_id: p.store_id,
      title: p.title,
      description: p.description,
      tag: p.tag,
      category: p.category,
      image_url: p.image_url,
      store_name: p.stores?.store_name || null,
      store_logo: p.stores?.logo || null,
      store_city: p.stores?.city || null,
      starts_at: p.starts_at,
      ends_at: p.ends_at,
    }));

    console.log('[PublicPromos] Returning deals count:', deals.length);

    return res.json({ promotions: deals });
  } catch (error) {
    console.error('get /public/promotions error:', error);
    return res.status(500).json({
      error: 'Failed to load promotions',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/promotions — list promotions for stores owned by current merchant
app.get('/merchant/promotions', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: stores, error: storesError } = await supabase
      .from('stores')
      .select('id')
      .eq('merchant_id', req.userId)
      .eq('is_active', true);

    if (storesError) {
      console.error('merchant promotions stores error:', storesError);
      throw new Error(storesError.message || 'Failed to load stores for merchant');
    }

    const storeIds = Array.isArray(stores) ? stores.map((s) => s.id) : [];
    if (storeIds.length === 0) {
      return res.json({ promotions: [] });
    }

    const { data, error } = await supabase
      .from('promotions')
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .in('store_id', storeIds)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message || 'Failed to load promotions');

    return res.json({ promotions: data || [] });
  } catch (error) {
    console.error('get /merchant/promotions error:', error);
    return res.status(500).json({
      error: 'Failed to load promotions',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/promotions — create a new promotion for a store
app.post('/merchant/promotions', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { store_id, title, description, tag, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time } = req.body || {};

    if (!store_id || !title) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'store_id and title are required',
      });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Store not found or access denied' });
    }

    const insert = {
      store_id,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      tag: tag ? String(tag).trim() : null,
      category: req.body?.category ? String(req.body.category).trim() : null,
      image_url: image_url ? String(image_url).trim() : null,
      is_active: is_active !== false,
      starts_at: starts_at || null,
      ends_at: ends_at || null,
      recurrence_type: recurrence_type === 'weekly' || recurrence_type === 'monthly' ? recurrence_type : 'once',
      recurrence_weekday: recurrence_type === 'weekly' && recurrence_weekday >= 0 && recurrence_weekday <= 6 ? Number(recurrence_weekday) : null,
      recurrence_month_day: recurrence_type === 'monthly' && recurrence_month_day >= 1 && recurrence_month_day <= 31 ? Number(recurrence_month_day) : null,
      recurrence_time: recurrence_type === 'weekly' || recurrence_type === 'monthly' ? (recurrence_time && /^\d{1,2}:\d{2}$/.test(String(recurrence_time).trim()) ? String(recurrence_time).trim() : null) : null,
    };

    const { data, error } = await supabase
      .from('promotions')
      .insert(insert)
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .single();

    if (error) throw new Error(error.message || 'Failed to create promotion');

    return res.status(201).json(data);
  } catch (error) {
    console.error('post /merchant/promotions error:', error);
    return res.status(500).json({
      error: 'Failed to create promotion',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /merchant/promotions/:id — update an existing promotion
app.patch('/merchant/promotions/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: promo, error: promoError } = await supabase
      .from('promotions')
      .select('id, store_id')
      .eq('id', id)
      .maybeSingle();

    if (promoError || !promo) {
      return res.status(404).json({ error: 'Promotion not found' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', promo.store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot modify this promotion' });
    }

    const { title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time } = req.body || {};
    const update = {};
    if (title !== undefined && String(title).trim()) update.title = String(title).trim();
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (tag !== undefined) update.tag = tag ? String(tag).trim() : null;
    if (category !== undefined) update.category = category ? String(category).trim() : null;
    if (image_url !== undefined) update.image_url = image_url ? String(image_url).trim() : null;
    if (is_active !== undefined) update.is_active = !!is_active;
    if (starts_at !== undefined) update.starts_at = starts_at || null;
    if (ends_at !== undefined) update.ends_at = ends_at || null;
    if (recurrence_type !== undefined) {
      update.recurrence_type = recurrence_type === 'weekly' || recurrence_type === 'monthly' ? recurrence_type : 'once';
      if (update.recurrence_type === 'once') {
        update.recurrence_weekday = null;
        update.recurrence_month_day = null;
        update.recurrence_time = null;
      }
    }
    if (recurrence_weekday !== undefined) update.recurrence_weekday = recurrence_type === 'weekly' && recurrence_weekday >= 0 && recurrence_weekday <= 6 ? Number(recurrence_weekday) : null;
    if (recurrence_month_day !== undefined) update.recurrence_month_day = recurrence_type === 'monthly' && recurrence_month_day >= 1 && recurrence_month_day <= 31 ? Number(recurrence_month_day) : null;
    if (recurrence_time !== undefined) update.recurrence_time = (recurrence_type === 'weekly' || recurrence_type === 'monthly') && recurrence_time && /^\d{1,2}:\d{2}$/.test(String(recurrence_time).trim()) ? String(recurrence_time).trim() : null;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({
        error: 'No fields to update',
        details: 'Provide at least one updatable field',
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('promotions')
      .update(update)
      .eq('id', id)
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .single();

    if (updateError) throw new Error(updateError.message || 'Failed to update promotion');

    return res.json(updated);
  } catch (error) {
    console.error('patch /merchant/promotions/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update promotion',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /merchant/promotions/:id — delete a promotion
app.delete('/merchant/promotions/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: promo, error: promoError } = await supabase
      .from('promotions')
      .select('id, store_id')
      .eq('id', id)
      .maybeSingle();

    if (promoError || !promo) {
      return res.status(404).json({ error: 'Promotion not found' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', promo.store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot delete this promotion' });
    }

    const { error: deleteError } = await supabase
      .from('promotions')
      .delete()
      .eq('id', id);

    if (deleteError) throw new Error(deleteError.message || 'Failed to delete promotion');

    return res.status(204).send();
  } catch (error) {
    console.error('delete /merchant/promotions/:id error:', error);
    return res.status(500).json({
      error: 'Failed to delete promotion',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /merchant/products/:id — delete product (only for merchant's own products)
app.delete('/merchant/products/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, store_id')
      .eq('id', id)
      .maybeSingle();
    if (productError) throw new Error(productError.message || 'Failed to load product');
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', product.store_id)
      .maybeSingle();
    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot delete this product' });
    }
    const { error: deleteError } = await supabase.from('products').delete().eq('id', id);
    if (deleteError) {
      console.error('delete /merchant/products error:', deleteError);
      throw new Error(deleteError.message || 'Failed to delete product');
    }
    return res.status(204).send();
  } catch (error) {
    console.error('delete /merchant/products/:id error:', error);
    return res.status(500).json({
      error: 'Failed to delete product',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /auth/login-password { phone, password }
app.post('/auth/login-password', loginLimiter, async (req, res) => {
  try {
    const { phone, password } = req.body || {};

    if (!phone || !password) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'Both phone number and password are required'
      });
    }

    // Basic phone validation
    if (!phone.startsWith('+') || phone.length < 10) {
      return res.status(400).json({
        error: 'Invalid phone number format',
        details: 'Phone number must be in E.164 format (e.g., +263712345678)'
      });
    }

    const data = await loginWithPassword({ phone, password });

    return res.json({
      success: true,
      user: data.user,
      session: data.session
    });
  } catch (error) {
    console.error('login-password error:', error);
    const msg = error.message || '';

    if (msg.includes('No account found')) {
      return res.status(404).json({
        error: msg,
        details: msg,
      });
    }

    if (msg.includes('signs in with a PIN')) {
      return res.status(409).json({
        code: 'USE_PIN',
        error: 'Sign in with your PIN',
        details: 'This account now signs in with a 4-digit PIN instead of a password.',
      });
    }

    if (msg.includes('Incorrect phone or password')) {
      return res.status(401).json({
        error: msg,
        details: 'Please check your phone number and password',
      });
    }

    if (msg.includes('Password is required')) {
      return res.status(400).json({
        error: msg,
        details: msg,
      });
    }

    return res.status(500).json({
      error: 'Failed to sign in',
      details: 'Please try again',
    });
  }
});

// ── PIN sign-in ─────────────────────────────────────────────────────────────
// See src/pinAuth.js. Phone + PIN signs in on any device (no emailed code at
// sign-in; sign-up and PIN reset still use one). Face ID / fingerprint uses a separate
// biometric token held behind the phone's own check.

const pinStatusLimiter = authRateLimiter({
  max: 30,
  windowMinutes: 15,
  message: 'Too many attempts for this number. Please try again in 15 minutes.',
});
// Wrong PINs are capped per account (PIN_MAX_ATTEMPTS), so only failed
// sign-ins count here; signing in and out repeatedly never trips it.
const pinLoginLimiter = authRateLimiter({
  max: 10,
  windowMinutes: 15,
  message: 'Too many sign-in attempts for this number. Please try again in 15 minutes.',
  skipSuccessful: true,
});

function pinSignInResponse(profile, extra = {}) {
  const data = sessionForProfile(profile);
  return { success: true, user: data.user, session: data.session, ...extra };
}

async function profileForPinRequest(req, res) {
  const phone = normalizeE164(req.body?.phone);
  if (!phone) {
    res.status(400).json({ error: 'Invalid phone number', details: 'Enter the number with its country code.' });
    return null;
  }
  const profile = await findProfileByPhone(phone);
  if (!profile) {
    res.status(404).json({ error: 'No account found with this phone number' });
    return null;
  }
  if (profile.is_suspended) {
    res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
    return null;
  }
  return withMerchantDefaultPin(profile);
}

/**
 * Store owners who never chose a PIN (they had a password, and many forgot
 * it) get a starting PIN: the last 4 digits of their store's phone number,
 * or of their own number if the store has none. They can change it from the
 * dashboard's Profile page. Accounts that already have a PIN keep it, and
 * customers and couriers are never touched. Sign-in needs no emailed code, so
 * until the owner changes it, anyone who knows the store's number can work out
 * this PIN: owners should change it under Profile.
 */
async function withMerchantDefaultPin(profile) {
  if (profile.pin_hash) return profile;
  try {
    const { data: stores } = await supabase
      .from('stores')
      .select('phone')
      .eq('merchant_id', profile.id)
      .order('created_at', { ascending: true })
      .limit(1);
    if (!stores?.length) return profile;
    const digits = String(stores[0].phone || profile.phone || '').replace(/\D/g, '');
    if (digits.length < 4) return profile;
    const pin = digits.slice(-4);
    await setAccountPin(profile.id, pin);
    return { ...profile, pin_hash: hashPin(pin), pin_failed_attempts: 0, pin_locked_until: null };
  } catch (err) {
    console.error('merchant default PIN error:', err.message);
    return profile;
  }
}

function pinFailure(res, result) {
  if (result.locked) {
    return res.status(423).json({
      code: 'PIN_LOCKED',
      error: 'Your PIN is locked',
      details: 'Too many wrong PINs. Reset your PIN with a code sent to your email.',
    });
  }
  return res.status(401).json({
    code: 'WRONG_PIN',
    error: 'Wrong PIN',
    details: `${result.attemptsLeft} ${result.attemptsLeft === 1 ? 'try' : 'tries'} left before your PIN is locked.`,
    attemptsLeft: result.attemptsLeft,
  });
}

const PIN_NOT_SET = {
  code: 'PIN_NOT_SET',
  error: 'Create a PIN',
  details: 'This account doesn’t have a PIN yet.',
};

// POST /auth/pin/status { phone, deviceToken? } — what the sign-in screen should ask for.
app.post('/auth/pin/status', pinStatusLimiter, async (req, res) => {
  try {
    const profile = await profileForPinRequest(req, res);
    if (!profile) return;
    const trustedUserId = await userForDeviceToken(req.body?.deviceToken, 'device');
    return res.json({
      hasPin: !!profile.pin_hash,
      trusted: trustedUserId === profile.id,
      locked: isPinLocked(profile),
      hasEmail: !!profile.email,
    });
  } catch (error) {
    console.error('pin/status error:', error);
    return res.status(500).json({ error: 'Something went wrong', details: 'Please try again.' });
  }
});

// POST /auth/pin/login { phone, pin, deviceToken } — phone + PIN signs in on
// any phone or browser; there is no emailed new-device code at sign-in. The PIN
// lockout (PIN_MAX_ATTEMPTS wrong tries) and the rate limit still apply.
// Sign-up and "Forgot PIN" still use an emailed code.
app.post('/auth/pin/login', pinLoginLimiter, async (req, res) => {
  try {
    const profile = await profileForPinRequest(req, res);
    if (!profile) return;
    if (!profile.pin_hash) return res.status(409).json(PIN_NOT_SET);
    if (isPinLocked(profile)) return pinFailure(res, { locked: true });
    const result = await checkAccountPin(profile, req.body?.pin);
    if (!result.ok) return pinFailure(res, result);
    const trustedUserId = await userForDeviceToken(req.body?.deviceToken, 'device');
    if (trustedUserId !== profile.id) {
      // First sign-in on this device: give it a device token, which Face ID /
      // fingerprint sign-in and the app's trusted-device settings rely on.
      const deviceToken = await issueDeviceToken(profile.id, 'device');
      return res.json(pinSignInResponse(profile, { deviceToken }));
    }
    return res.json(pinSignInResponse(profile));
  } catch (error) {
    console.error('pin/login error:', error);
    return res.status(500).json({ error: 'Failed to sign in', details: 'Please try again' });
  }
});

// POST /auth/pin/send-code { phone, purpose: 'new-device' | 'pin-reset' } — email a one-time code.
app.post('/auth/pin/send-code', otpRequestLimiter, async (req, res) => {
  try {
    const purpose = req.body?.purpose === 'pin-reset' ? 'pin-reset' : 'new-device';
    const profile = await profileForPinRequest(req, res);
    if (!profile) return;
    if (!profile.email) {
      return res.status(400).json({
        error: 'No email on this account',
        details: 'Contact support to add an email address to your account.',
      });
    }
    const code = createEmailCode(profile.id, purpose);
    try {
      // Say which store the code is for: many stores' codes go to the DOT inbox.
      const { data: ownStores } = await supabase
        .from('stores')
        .select('store_name')
        .eq('merchant_id', profile.id)
        .order('created_at', { ascending: true })
        .limit(1);
      const storeName = ownStores?.[0]?.store_name;
      const account = storeName ? `${storeName} · ${profile.phone || ''}`.trim() : '';
      await sendOtpEmail({ to: profile.email, code, name: profile.full_name || '', purpose, account });
    } catch (emailErr) {
      console.error('pin/send-code email error:', emailErr.message);
      return res.status(502).json({ error: 'Failed to send the code', details: 'Please try again shortly.' });
    }
    return res.json({ success: true, channel: 'email', sentTo: maskEmail(profile.email) });
  } catch (error) {
    console.error('pin/send-code error:', error);
    return res.status(500).json({ error: 'Failed to send the code', details: 'Please try again shortly.' });
  }
});

// POST /auth/pin/verify-device { phone, code, pin } — emailed code, then PIN; trusts this device.
app.post('/auth/pin/verify-device', otpVerifyLimiter, async (req, res) => {
  try {
    const profile = await profileForPinRequest(req, res);
    if (!profile) return;
    const codeCheck = checkEmailCode(profile.id, 'new-device', req.body?.code);
    if (!codeCheck.ok) return res.status(codeCheck.status).json({ error: codeCheck.error });
    if (!profile.pin_hash) return res.status(409).json(PIN_NOT_SET);
    const result = await checkAccountPin(profile, req.body?.pin);
    if (!result.ok) return pinFailure(res, result);
    consumeEmailCode(profile.id);
    const deviceToken = await issueDeviceToken(profile.id, 'device');
    return res.json(pinSignInResponse(profile, { deviceToken }));
  } catch (error) {
    console.error('pin/verify-device error:', error);
    return res.status(500).json({ error: 'Failed to sign in', details: 'Please try again' });
  }
});

// POST /auth/pin/reset { phone, code, pin } — set a new PIN with an emailed code.
// Also how an existing password account creates its first PIN.
app.post('/auth/pin/reset', otpVerifyLimiter, async (req, res) => {
  try {
    const problem = pinProblem(req.body?.pin);
    if (problem) return res.status(400).json({ error: problem });
    const profile = await profileForPinRequest(req, res);
    if (!profile) return;
    const codeCheck = checkEmailCode(profile.id, 'pin-reset', req.body?.code);
    if (!codeCheck.ok) return res.status(codeCheck.status).json({ error: codeCheck.error });
    consumeEmailCode(profile.id);
    await setAccountPin(profile.id, req.body.pin);
    // Whoever knew the old PIN may hold a trusted device; start over.
    await revokeAllDeviceTokens(profile.id);
    const deviceToken = await issueDeviceToken(profile.id, 'device');
    return res.json(pinSignInResponse(profile, { deviceToken }));
  } catch (error) {
    console.error('pin/reset error:', error);
    return res.status(500).json({ error: 'Failed to set your PIN', details: 'Please try again' });
  }
});

// POST /auth/pin/set { pin, currentPin? } — signed in: create or change the PIN.
// Returns a device token, since this device is now trusted with the new PIN.
app.post('/auth/pin/set', requireAuth, async (req, res) => {
  try {
    const problem = pinProblem(req.body?.pin);
    if (problem) return res.status(400).json({ error: problem });
    const profile = await findProfileById(req.userId);
    if (!profile) return res.status(404).json({ error: 'Account not found' });
    if (profile.pin_hash) {
      const result = await checkAccountPin(profile, req.body?.currentPin);
      if (!result.ok) return pinFailure(res, result);
    }
    await setAccountPin(profile.id, req.body.pin);
    const deviceToken = await issueDeviceToken(profile.id, 'device');
    return res.json({ success: true, deviceToken });
  } catch (error) {
    console.error('pin/set error:', error);
    return res.status(500).json({ error: 'Failed to save your PIN', details: 'Please try again' });
  }
});

// POST /auth/pin/biometric { biometricToken } — Face ID / fingerprint sign-in.
app.post('/auth/pin/biometric', pinStatusLimiter, async (req, res) => {
  try {
    const userId = await userForDeviceToken(req.body?.biometricToken, 'biometric');
    if (!userId) {
      return res.status(401).json({
        code: 'BIOMETRIC_EXPIRED',
        error: 'Sign in with your PIN',
        details: 'Face ID / fingerprint sign-in is no longer set up on this phone.',
      });
    }
    const profile = await findProfileById(userId);
    if (!profile) return res.status(404).json({ error: 'Account not found' });
    if (profile.is_suspended) {
      return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
    }
    return res.json(pinSignInResponse(profile));
  } catch (error) {
    console.error('pin/biometric error:', error);
    return res.status(500).json({ error: 'Failed to sign in', details: 'Please try again' });
  }
});

// POST /auth/pin/biometric/enable { deviceToken } — signed in on a trusted device.
app.post('/auth/pin/biometric/enable', requireAuth, async (req, res) => {
  try {
    const trustedUserId = await userForDeviceToken(req.body?.deviceToken, 'device');
    if (trustedUserId !== req.userId) {
      return res.status(403).json({ error: 'Sign in with your PIN on this phone first.' });
    }
    const biometricToken = await issueDeviceToken(req.userId, 'biometric');
    return res.json({ success: true, biometricToken });
  } catch (error) {
    console.error('pin/biometric/enable error:', error);
    return res.status(500).json({ error: 'Failed to turn on biometric sign-in' });
  }
});

// POST /auth/pin/biometric/disable { biometricToken }
app.post('/auth/pin/biometric/disable', requireAuth, async (req, res) => {
  try {
    await revokeDeviceToken(req.body?.biometricToken);
    return res.json({ success: true });
  } catch (error) {
    console.error('pin/biometric/disable error:', error);
    return res.status(500).json({ error: 'Failed to turn off biometric sign-in' });
  }
});

// POST /auth/refresh { refreshToken } — exchange a Supabase refresh token for a new access token
app.post('/auth/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken || typeof refreshToken !== 'string') {
      return res.status(400).json({ error: 'refreshToken is required' });
    }
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'Server not configured' });
    }
    const { data, error } = await supabaseAdmin.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data?.session) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }
    return res.json({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    });
  } catch (err) {
    console.error('POST /auth/refresh error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /auth/check-phone { phone } — check if phone is already registered (any role)
app.post('/auth/check-phone', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone || typeof phone !== 'string') {
      return res.status(400).json({ error: 'Phone number is required' });
    }
    if (!phone.startsWith('+') || phone.length < 10) {
      return res.status(400).json({ error: 'Invalid phone number format' });
    }
    const result = await checkPhoneRegistered(phone);
    return res.json(result);
  } catch (error) {
    console.error('check-phone error:', error);
    return res.status(500).json({ error: error.message || 'Check failed' });
  }
});

// POST /auth/register { phone, password, name, role }
app.post('/auth/register', async (req, res) => {
  try {
    const { phone, password, name, role } = req.body;

    if (!phone || !password || !role) {
      return res.status(400).json({ error: 'Phone, password, and role are required' });
    }

    const validRoles = ['customer', 'merchant', 'courier'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    if (!phone.startsWith('+') || phone.length < 10) {
      return res.status(400).json({ error: 'Invalid phone number format. Use E.164 format (e.g. +263712345678)' });
    }

    const passwordCheck = await assertStrongPassword(password);
    if (!passwordCheck.valid) {
      return res.status(400).json({ error: passwordCheck.error });
    }

    // Reject duplicate phone numbers
    const existing = await checkPhoneRegistered(phone);
    if (existing.registered) {
      return res.status(409).json({ error: 'An account with this phone number already exists' });
    }

    // Create user in Supabase Auth (phone_confirm skips OTP requirement)
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      phone,
      password,
      phone_confirm: true,
    });
    if (authError) throw authError;

    const userId = authData.user.id;

    // Create rows in user_profiles + role-specific table
    await ensureUserProfile({
      userId,
      email: null,
      phone,
      fullName: name || '',
      role,
      password,
    });

    // Sign in to return a live session
    const sessionData = await loginWithPassword({ phone, password, allowWithPin: true });

    return res.status(201).json({
      success: true,
      user: { ...sessionData.user, role },
      session: sessionData.session,
    });
  } catch (error) {
    console.error('register error:', error);
    return res.status(500).json({
      error: 'Registration failed',
      details: error.message || 'Please try again',
    });
  }
});


// GET /users/profile — returns current user's profile from DB (auth required)
app.get('/users/profile', requireAuth, async (req, res) => {
  try {
    console.log('[Auth] /users/profile for userId:', req.userId);
    const profile = await getProfile(req.userId);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found', details: 'No profile for this user' });
    }
    return res.json(profile);
  } catch (error) {
    console.error('get profile error:', error);
    return res.status(500).json({
      error: 'Failed to load profile',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/add-role — add customer | merchant | courier to current account (multi-role; does not remove others)
app.post('/users/me/add-role', requireAuth, async (req, res) => {
  try {
    const { role } = req.body || {};
    const valid = ['customer', 'merchant', 'courier'];
    if (!valid.includes(role)) {
      return res.status(400).json({
        error: 'Invalid role',
        details: `role must be one of: ${valid.join(', ')}`,
      });
    }
    const profile = await getProfile(req.userId);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found', details: 'No profile for this user' });
    }

    await ensureUserProfile({
      userId: req.userId,
      email: profile.email,
      phone: profile.phone,
      fullName: profile.full_name,
      role,
    });

    const roles = await getRoles(req.userId);
    return res.json({ success: true, roles: roles.length > 0 ? roles : [role] });
  } catch (error) {
    console.error('post /users/me/add-role error:', error);
    return res.status(500).json({
      error: 'Failed to add role',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me — profile + role-specific row (customer | merchant | courier) with all fields
app.get('/users/me', requireAuth, async (req, res) => {
  try {
    const data = await getFullUserMe(req.userId);
    if (!data) {
      return res.status(404).json({ error: 'User not found', details: 'No profile for this user' });
    }
    if (data.store?.logo && supabase) {
      const publicUrl = data.store.logo;
      const pathMatch = String(publicUrl).match(/\/store-logos\/(.+)$/);
      if (pathMatch) {
        const path = pathMatch[1];
        try {
          const { data: signed, error: signErr } = await supabase.storage
            .from('store-logos')
            .createSignedUrl(path, 3600);
          if (!signErr && signed?.signedUrl) {
            data.store.logo = signed.signedUrl;
          }
        } catch (e) {
          console.error('store logo signed url error:', e);
        }
      }
    }
    return res.json(data);
  } catch (error) {
    console.error('get /users/me error:', error);
    return res.status(500).json({
      error: 'Failed to load user',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /users/me/account — permanently delete the current user's account (auth + profile + role data)
app.delete('/users/me/account', requireAuth, async (req, res) => {
  try {
    await deleteUserById(req.userId);
    return res.status(200).json({ success: true, message: 'Account deleted' });
  } catch (error) {
    console.error('delete account error:', error);
    return res.status(500).json({
      error: 'Failed to delete account',
      details: error.message || 'Please try again later',
    });
  }
});

// PUT /users/me/push-token — save Expo push token for the current user
app.put('/users/me/push-token', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { token, role, language } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token is required' });
    }
    if (language) await saveUserLanguage(supabase, req.userId, language);
    if (!['customer', 'merchant', 'courier'].includes(role)) {
      return res.status(400).json({ error: 'A valid active role is required' });
    }
    const { error } = await supabase
      .from('user_profiles')
      .update({ push_token: token, push_role: role })
      .eq('id', req.userId);
    if (error) throw new Error(error.message || 'Failed to save push token');
    // Every phone the account is signed in on (one row per phone), so a second
    // phone does not silently take the first one's alerts away.
    const { error: deviceError } = await supabase
      .from('user_push_tokens')
      .upsert({ token, user_id: req.userId, role, updated_at: new Date().toISOString() });
    if (deviceError && !/PGRST205|42P01/.test(`${deviceError.code} ${deviceError.message}`)) {
      // Tell the app, so it tries again: otherwise this phone would miss alerts.
      throw new Error(deviceError.message || 'Failed to save this phone');
    }
    // This phone now belongs to this account only (a sign-out may have failed offline).
    const { error: otherError } = await supabase
      .from('user_profiles')
      .update({ push_token: null, push_role: null })
      .eq('push_token', token)
      .neq('id', req.userId);
    if (otherError) console.warn('push token cleanup failed:', otherError.message);
    return res.json({ success: true });
  } catch (error) {
    console.error('PUT /users/me/push-token error:', error);
    return res.status(500).json({ error: error.message || 'Failed to save push token' });
  }
});

// DELETE /users/me/push-token — stop all pushes for this logged-out device.
app.delete('/users/me/push-token', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    await supabase.from('couriers').update({ is_online: false }).eq('id', req.userId);
    // The app names the phone signing out: only that phone stops getting
    // pushes, and the account's other phones keep theirs. Older apps send no
    // token, so every phone is cleared, as before.
    const token = String(req.query?.token || req.body?.token || '').trim() || null;
    if (token) {
      await supabase.from('user_push_tokens').delete().eq('token', token).eq('user_id', req.userId).then(() => {}, () => {});
      const { data: others } = await supabase
        .from('user_push_tokens')
        .select('token, role')
        .eq('user_id', req.userId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .then((r) => r, () => ({ data: [] }));
      const { data: profile } = await supabase.from('user_profiles').select('push_token').eq('id', req.userId).maybeSingle();
      if (profile?.push_token === token) {
        // Hand the account's "latest phone" slot to another phone still signed in.
        const next = others?.[0] || null;
        const { error } = await supabase
          .from('user_profiles')
          .update({ push_token: next?.token || null, push_role: next?.role || null })
          .eq('id', req.userId);
        if (error) throw error;
      }
      return res.json({ success: true });
    }
    await supabase.from('user_push_tokens').delete().eq('user_id', req.userId).then(() => {}, () => {});
    const { error } = await supabase
      .from('user_profiles')
      .update({ push_token: null, push_role: null })
      .eq('id', req.userId);
    if (error) throw error;
    return res.json({ success: true });
  } catch (error) {
    console.error('DELETE /users/me/push-token error:', error);
    return res.status(500).json({ error: 'Failed to unregister push notifications' });
  }
});

app.get('/courier/availability', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    const { data, error } = await supabase.from('couriers').select('is_online').eq('id', req.userId).maybeSingle();
    if (error) throw error;
    return res.json({ isOnline: data?.is_online === true });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load courier availability' });
  }
});

app.put('/courier/availability', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    const isOnline = req.body?.isOnline;
    if (typeof isOnline !== 'boolean') return res.status(400).json({ error: 'isOnline must be a boolean' });
    const { error } = await supabase.from('couriers').update({ is_online: isOnline }).eq('id', req.userId);
    if (error) throw error;
    return res.json({ isOnline });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update courier availability' });
  }
});

// GET /users/me/orders — order history for current user (by role). Use ?role=customer|merchant|courier when user has multiple roles.
// DOT team: send new orders to the store on WhatsApp (src/storeWhatsapp.js).
registerStoreWhatsappRoutes(app, requireAuth);

app.get('/users/me/orders', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const status = req.query.status || undefined;
    const role = req.query.role || undefined;
    const { orders, role: resolvedRole } = await getOrdersForUser(req.userId, { limit, offset, status, role });
    return res.json({ orders, role: resolvedRole });
  } catch (error) {
    console.error('get orders error:', error);
    return res.status(500).json({
      error: 'Failed to load orders',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /orders/:id — merchant updates order status (confirm, preparing, ready, cancelled)
app.patch('/orders/:id', requireAuth, requireApprovedMerchant, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { status, prep_time_minutes, cancellation_reason } = req.body || {};
    const allowed = ['confirmed', 'preparing', 'ready', 'cancelled'];
    if (!status || !allowed.includes(status)) {
      return res.status(400).json({
        error: 'Invalid status',
        details: `status must be one of: ${allowed.join(', ')}`,
      });
    }
    // The customer is told why the store cancelled. The app and dashboard
    // require a reason; older app builds don't send one, so it stays optional here.
    const cancelReason = String(cancellation_reason || '').trim().slice(0, 300) || null;
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, store_id, status, payment_status, payment_method, customer_id, order_number, total_amount')
      .eq('id', id)
      .maybeSingle();
    if (orderError || !order) return res.status(404).json({ error: 'Order not found' });
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', order.store_id)
      .maybeSingle();
    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot update this order' });
    }

    // Merchants may cancel/reject unpaid orders; payment gate applies to other transitions only.
    const isCancelling = status === 'cancelled';
    const paymentConfirmed = ['paid', 'completed'].includes(
      String(order.payment_status || '').toLowerCase(),
    );

    // Self-heal stale status: if payment is confirmed but status is still awaiting_payment,
    // normalize it to pending so merchant can continue the flow.
    if (!isCancelling && order.status === 'awaiting_payment' && paymentConfirmed) {
      const { data: healedOrder } = await supabase
        .from('orders')
        .update({ status: 'pending', payment_status: 'paid' })
        .eq('id', order.id)
        .select('id, status, payment_status')
        .maybeSingle();
      if (healedOrder) {
        order.status = healedOrder.status;
        order.payment_status = healedOrder.payment_status;
      }
    }

    if (!isCancelling && order.status === 'awaiting_payment') {
      return res.status(400).json({
        error: 'Payment not confirmed',
        details:
          'This order is still awaiting online payment. Accept becomes available after payment succeeds; you can still cancel.',
      });
    }
    if (
      !isCancelling &&
      (isOnlineCheckoutMethod(order.payment_method) || order.payment_method === 'ecocash') &&
      !['paid', 'completed'].includes(String(order.payment_status || '').toLowerCase())
    ) {
      return res.status(400).json({
        error: 'Payment not confirmed',
        details:
          'Online payment must complete before you can accept or progress this order; you can still cancel.',
      });
    }

    // Forward-only state machine: a merchant can only move an order through
    // this endpoint along its normal accept -> preparing -> ready path (or
    // cancel it before it's ready). Once a courier is assigned, the order
    // lifecycle continues at /merchant/orders/:id/confirm-dispatch and the
    // courier endpoints — this route can no longer touch it. Without this
    // guard, re-submitting an older PATCH (a slow retry, a stale UI, or a
    // merchant tapping "Accept" twice) could regress an already-assigned
    // order back to 'preparing', which makes it vanish from both the
    // assigned courier's active list and the open job board.
    const ORDER_PATCH_TRANSITIONS = {
      awaiting_payment: ['cancelled'],
      pending: ['confirmed', 'preparing', 'cancelled'],
      confirmed: ['preparing', 'cancelled'],
      preparing: ['ready', 'cancelled'],
      ready: ['cancelled'],
    };
    const legalNextStatuses = ORDER_PATCH_TRANSITIONS[order.status] || [];
    if (!legalNextStatuses.includes(status)) {
      return res.status(409).json({
        error: 'Cannot update this order',
        details: `Order is currently '${order.status}' and can no longer be moved to '${status}'.`,
      });
    }

    // 'preparing' is the moment the order first becomes visible to couriers
    // (see notifyAvailableCouriers below) — start the 45-minute unmatched
    // clock right here so it covers the full time the order sits open.
    const totalAmount = Number(order.total_amount);
    const refundOnCancel =
      status === 'cancelled' &&
      paymentConfirmed &&
      Number.isFinite(totalAmount) &&
      totalAmount > 0;

    let orderUpdate = { status };
    if (status === 'preparing') {
      orderUpdate = {
        status,
        courier_match_started_at: new Date().toISOString(),
        courier_match_expired_at: null,
        // The pickup code exists from acceptance, so the store can be given it
        // (the DOT team sends it on WhatsApp) before a courier is found. The
        // courier who takes the job shows this same code at the store.
        pickup_code: String(crypto.randomInt(0, 100)).padStart(2, '0'),
      };
    } else if (refundOnCancel) {
      orderUpdate = { status, payment_status: 'refunded' };
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update(orderUpdate)
      .eq('id', id)
      .eq('status', order.status)
      .select('id, order_number, status, pickup_code')
      .maybeSingle();
    if (updateError) throw new Error(updateError.message || 'Failed to update order');
    if (!updated) {
      return res.status(409).json({
        error: 'Cannot update this order',
        details: 'This order was already updated by another request — refresh and try again.',
      });
    }

    if (status === 'cancelled') {
      // The status-guarded update above is the claim, so this refund runs once.
      if (refundOnCancel) {
        await refundCancelledOrderToWallet(order, totalAmount);
        await reverseMerchantEarningsForOrder({ orderId: order.id, orderNumber: order.order_number });
      }
      // Best-effort: the column comes from migrations/2026-10-22-order-cancellation-reason.sql.
      // The reason is also kept in order_status_history below, so cancelling
      // still works before that migration has run.
      if (cancelReason) {
        const { error: reasonError } = await supabase
          .from('orders')
          .update({ cancellation_reason: cancelReason })
          .eq('id', updated.id);
        if (reasonError) {
          console.warn('orders.cancellation_reason not saved:', reasonError.message);
        }
      }
    }

    // Record status change in history table. prep_time_minutes (merchant's
    // estimate, picked when accepting into 'preparing') isn't a dedicated
    // order column — it's just recorded here so it's visible on the order's
    // timeline without needing a schema change for what's an informational
    // estimate, not something anything else in the flow depends on.
    const prepMinutes = Number(prep_time_minutes);
    let notes = null;
    if (status === 'preparing' && Number.isFinite(prepMinutes) && prepMinutes > 0) {
      notes = `Estimated prep time: ${Math.round(prepMinutes)} min`;
    } else if (status === 'cancelled') {
      notes = cancelReason ? `Cancelled by store: ${cancelReason}` : 'Cancelled by store';
    }
    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: updated.id,
      status,
      notes,
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert error:', historyError);
    }

    const { data: storeRow } = await supabase
      .from('stores')
      .select('store_name')
      .eq('id', order.store_id)
      .maybeSingle();

    await notifyCustomerMerchantOrderStatus(supabase, {
      customerId: order.customer_id,
      orderId: updated.id,
      orderNumber: updated.order_number,
      status,
      storeName: storeRow?.store_name,
      reason: status === 'cancelled' ? cancelReason : null,
      refunded: refundOnCancel,
    });

    // Ping couriers as soon as the merchant accepts (→ preparing) rather than waiting
    // until the food is actually ready, so a courier is already en route to the store
    // instead of the merchant sitting on finished food waiting for pickup.
    if (status === 'preparing') {
      notifyAvailableCouriers(updated.id, updated.order_number, storeRow?.store_name).catch(() => {});
    }

    return res.json(updated);
  } catch (error) {
    console.error('patch /orders/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update order',
      details: error.message || 'Please try again later',
    });
  }
});

// Credits a cancelled, already-paid order back to the customer's in-app
// wallet. Pesepay/Smile Cash have no refund API, so wallet credit is the only
// automated way to return the money. Callers must have already claimed the
// cancellation with a status-guarded update so this runs once per order.
async function refundCancelledOrderToWallet(order, totalAmount) {
  const prevBalance = await getWalletBalance(order.customer_id, 'customer');
  const newBalance = Math.round((prevBalance + totalAmount) * 100) / 100;
  const methodLabel = order.payment_method === 'pesepay'
    ? ' (paid via Pesepay)'
    : order.payment_method === 'smilepay'
      ? ' (paid via Smile Cash)'
      : order.payment_method === 'ecocash'
        ? ' (paid via EcoCash)'
        : '';

  const { error: refundError } = await supabase.from('wallet_transactions').insert({
    user_id: order.customer_id,
    user_type: 'customer',
    transaction_type: 'refund',
    amount: totalAmount,
    balance_after: newBalance,
    description: `Refund: cancelled order ${order.order_number}${methodLabel}`,
    reference_id: order.id,
    status: 'completed',
  });

  if (refundError) {
    console.error('cancelled order wallet refund error:', refundError);
    throw new Error(refundError.message || 'Failed to refund wallet');
  }

  await supabase
    .from('payments')
    .update({ status: 'refunded' })
    .eq('order_id', order.id)
    .eq('customer_id', order.customer_id);
}

// POST /orders/:id/cancel — customer cancels before the store accepts, or once
// the courier has had it 60 minutes after handover (see lateCancel.js). Paid
// orders are refunded to the customer's wallet.
app.post('/orders/:id/cancel', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(
        'id, customer_id, store_id, courier_id, status, payment_status, payment_method, total_amount, order_number',
      )
      .eq('id', id)
      .maybeSingle();

    if (orderError || !order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.customer_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You can only cancel your own orders',
      });
    }

    const st = String(order.status || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '_');
    const earlyStatuses = ['awaiting_payment', 'pending'];
    let lateCancel = false;
    if (!earlyStatuses.includes(st)) {
      const handedOverAt = LATE_CANCEL_STATUSES.includes(st)
        ? (await handoverTimes(supabase, [order.id])).get(order.id)
        : null;
      const availableAt = lateCancelAvailableAt(st, handedOverAt);
      if (!availableAt) {
        return res.status(400).json({
          error: 'Cannot cancel this order',
          details:
            'You can only cancel before the merchant accepts your order, or if the courier has not delivered it within 60 minutes of collecting it. Contact support if you need help.',
        });
      }
      const waitMs = Date.parse(availableAt) - Date.now();
      if (waitMs > 0) {
        const mins = Math.ceil(waitMs / 60000);
        return res.status(400).json({
          error: 'Too early to cancel',
          details: `The courier has your order. If it hasn't arrived, you can cancel in ${mins} minute${mins === 1 ? '' : 's'}.`,
          late_cancel_available_at: availableAt,
        });
      }
      lateCancel = true;
    }

    const totalAmount = Number(order.total_amount);
    const wasPaid = order.payment_status === 'paid' && Number.isFinite(totalAmount) && totalAmount > 0;
    const nextPaymentStatus = wasPaid ? 'refunded' : order.payment_status;

    // Atomic, status-guarded claim: only a request whose WHERE clause still
    // matches 'awaiting_payment'/'pending' at commit time gets a row back.
    // This is what makes the whole handler safe under a double-tap or a
    // client retry — a second concurrent request loses the race here and
    // never reaches the refund-insert below, so the wallet can't be
    // credited twice for one cancelled order.
    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: nextPaymentStatus,
      })
      .eq('id', id)
      .in('status', lateCancel ? LATE_CANCEL_STATUSES : earlyStatuses)
      .select('id, order_number, status, payment_status')
      .maybeSingle();

    if (updateError) {
      console.error('customer cancel order update error:', updateError);
      throw new Error(updateError.message || 'Failed to cancel order');
    }
    if (!updated) {
      return res.status(409).json({
        error: 'Cannot cancel this order',
        details: 'This order was already handled — refresh and check its current status.',
      });
    }

    // Refund to the customer's in-app wallet regardless of original payment
    // method. Pesepay (card/mobile money) has no refund/reversal API — the
    // only automated way to get money back to the customer is wallet credit,
    // same mechanism already used for wallet-paid orders. Cash never reaches
    // 'paid' before the merchant accepts, so this only ever fires for
    // wallet/pesepay orders that were actually charged upfront.
    if (wasPaid) {
      await refundCancelledOrderToWallet(order, totalAmount);
      // A late cancellation still pays the store (DOT covers it), so its share stays.
      if (!lateCancel) {
        await reverseMerchantEarningsForOrder({ orderId: order.id, orderNumber: order.order_number });
      }
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: updated.id,
      status: 'cancelled',
      notes: lateCancel ? LATE_CANCEL_NOTE : 'Cancelled by customer',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (customer cancel) error:', historyError);
    }

    if (lateCancel) {
      try {
        const { data: store } = await supabase
          .from('stores')
          .select('merchant_id')
          .eq('id', order.store_id)
          .maybeSingle();
        const num = updated.order_number;
        await Promise.all([
          order.courier_id && insertUserNotification(supabase, {
            userId: order.courier_id,
            title: 'Order cancelled',
            message: ["The customer cancelled order {number} because it wasn't delivered within 60 minutes. Contact DOT support about the order you're carrying.", { number: num }],
            referenceId: updated.id,
            audience: 'courier',
            data: { type: 'order_cancelled', orderId: updated.id, reason: 'late_delivery' },
          }),
          store?.merchant_id && insertUserNotification(supabase, {
            userId: store.merchant_id,
            title: 'Order cancelled after handover',
            message: ["The customer cancelled order {number}: the courier didn't deliver it within 60 minutes. You'll still be paid for this order.", { number: num }],
            referenceId: updated.id,
            audience: 'merchant',
            data: { type: 'order_cancelled', orderId: updated.id, reason: 'late_delivery' },
          }),
        ]);
      } catch (notifyErr) {
        console.error('late cancel notifications failed (non-fatal):', notifyErr);
      }
    }

    await notifyCustomerOrderSelfCancelled(supabase, {
      customerId: order.customer_id,
      orderId: updated.id,
      orderNumber: updated.order_number,
      refunded: wasPaid,
    });

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /orders/:id/cancel error:', error);
    return res.status(500).json({
      error: 'Failed to cancel order',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /orders/:id — fetch a single order for the current user (customer, merchant, or courier)
app.get('/orders/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error } = await supabase
      .from('orders')
      .select(
        `
        id,
        order_number,
        delivery_code,
        pickup_code,
        customer_id,
        store_id,
        courier_id,
        status,
        subtotal,
        delivery_fee,
        tax,
        total_amount,
        payment_method,
        payment_status,
        pickup_address,
        pickup_latitude,
        pickup_longitude,
        delivery_address,
        delivery_latitude,
        delivery_longitude,
        delivery_notes,
        courier_latitude,
        courier_longitude,
        courier_location_updated_at,
        estimated_prep_time,
        estimated_delivery_time,
        created_at,
        updated_at,
        order_items (
          id,
          product_id,
          product_name,
          product_price,
          quantity,
          unit,
          weight_kg,
          subtotal,
          selected_options
        )
      `,
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('get /orders/:id error:', error);
      throw new Error(error.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    await attachBranchNames(supabase, [order]);

    // Ensure user is involved in the order (customer, merchant, or courier)
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id, store_name')
      .eq('id', order.store_id)
      .maybeSingle();
    if (storeError) {
      console.error('get /orders/:id store error:', storeError);
      throw new Error(storeError.message || 'Failed to load store for order');
    }

    const isCustomer = order.customer_id === req.userId;
    const isCourier = order.courier_id === req.userId;
    const isMerchant = store?.merchant_id === req.userId;
    if (!isCustomer && !isCourier && !isMerchant) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not allowed to view this order',
      });
    }

    // The handoff secret belongs only to the customer. Couriers and merchants
    // can view the order, but must never be able to retrieve the code.
    if (!isCustomer) delete order.delivery_code;
    if (!isCourier && !isMerchant) delete order.pickup_code;
    if (isCustomer) await attachLateCancel(supabase, [order]);

    let courier_full_name = null;
    let courier_phone = null;
    let courier_profile_photo_url = null;
    if (order.courier_id) {
      const { data: cp } = await supabase
        .from('user_profiles')
        .select('full_name, phone, profile_photo')
        .eq('id', order.courier_id)
        .maybeSingle();
      courier_full_name = cp?.full_name || null;
      courier_phone = cp?.phone || null;
      // Prefer the courier's dedicated onboarding photo over the generic
      // account photo (which is shared with any customer/merchant role the
      // same account also has) — otherwise the tracking screen can show a
      // photo that reads as "the customer", not "the biker".
      courier_profile_photo_url =
        (await resolveCourierProfilePhotoUrl(order.courier_id)) || cp?.profile_photo || null;
    }

    // The courier carrying this order can call the customer, but only while the
    // delivery is under way: once it's delivered or cancelled the number goes.
    let customer_full_name = null;
    let customer_phone = null;
    const deliveryUnderWay = !['delivered', 'cancelled', 'completed', 'refunded'].includes(order.status);
    if (isCourier && order.customer_id) {
      const { data: customerProfile } = await supabase
        .from('user_profiles')
        .select('full_name, phone')
        .eq('id', order.customer_id)
        .maybeSingle();
      customer_full_name = customerProfile?.full_name || null;
      if (deliveryUnderWay) customer_phone = customerProfile?.phone || null;
    }

    // Cash on delivery: what the rider collects at the door (both stores'
    // orders when the customer ordered from two stores at once).
    let cash_to_collect = null;
    if (order.payment_method === 'cash') {
      cash_to_collect = Number(order.total_amount) || 0;
      const { data: own } = await supabase.from('orders').select('group_id').eq('id', order.id).maybeSingle();
      if (own?.group_id) {
        const { data: group } = await supabase
          .from('orders')
          .select('total_amount, status')
          .eq('group_id', own.group_id)
          .neq('status', 'cancelled');
        if (group?.length) cash_to_collect = group.reduce((t, o) => t + (Number(o.total_amount) || 0), 0);
      }
      cash_to_collect = Math.round(cash_to_collect * 100) / 100;
    }

    let requires_id_check = false;
    try {
      requires_id_check = await orderRequiresIdCheck(supabase, order.id);
    } catch (idCheckError) {
      console.error('order alcohol check error:', idCheckError);
    }

    let courier_vehicle_type = null;
    // Plate and look of the vehicle, so the customer can recognise the courier.
    let courier_vehicle_plate = null;
    let courier_vehicle_description = null;
    if (order.courier_id) {
      const { data: vehicle } = await supabase
        .from('courier_vehicles')
        .select('vehicle_type, license_plate, color, brand, model')
        .eq('courier_id', order.courier_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      courier_vehicle_type = vehicle?.vehicle_type || null;
      courier_vehicle_plate = vehicle?.license_plate ? String(vehicle.license_plate).trim().toUpperCase() : null;
      courier_vehicle_description =
        [vehicle?.color, vehicle?.brand, vehicle?.model].filter(Boolean).join(' ').trim() || null;
    }

    return res.json({
      order: {
        ...order,
        store_name: store?.store_name || null,
        courier_full_name,
        courier_vehicle_type,
        courier_vehicle_plate,
        courier_vehicle_description,
        courier_phone,
        courier_profile_photo_url,
        customer_full_name,
        customer_phone,
        requires_id_check,
        cash_to_collect,
      },
    });
  } catch (error) {
    console.error('get /orders/:id error:', error);
    return res.status(500).json({
      error: 'Failed to load order',
      details: error.message || 'Please try again later',
    });
  }
});

// In-app texting between the courier and customer for one order. Both sides
// can send; authorization is "are you this order's customer or courier",
// same pattern used throughout this file rather than relying on RLS.
async function loadMessageThreadOrder(id) {
  const { data: order, error } = await supabase
    .from('orders')
    .select('id, customer_id, courier_id, order_number, status')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Failed to load order');
  return order;
}

// GET /orders/:id/messages — the message thread for an order
app.get('/orders/:id/messages', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const order = await loadMessageThreadOrder(id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const isCustomer = order.customer_id === req.userId;
    const isCourier = order.courier_id === req.userId;
    if (!isCustomer && !isCourier) {
      return res.status(403).json({ error: 'Forbidden', details: 'You are not part of this order' });
    }

    const { data: messages, error: messagesError } = await supabase
      .from('order_messages')
      .select('id, sender_id, sender_role, message, is_read, created_at')
      .eq('order_id', id)
      .order('created_at', { ascending: true });
    if (messagesError) throw new Error(messagesError.message || 'Failed to load messages');

    // Mark the other party's messages read now that this user has fetched the thread.
    const myRole = isCustomer ? 'customer' : 'courier';
    const theirRole = isCustomer ? 'courier' : 'customer';
    const hasUnread = (messages || []).some((m) => m.sender_role === theirRole && !m.is_read);
    if (hasUnread) {
      await supabase
        .from('order_messages')
        .update({ is_read: true })
        .eq('order_id', id)
        .eq('sender_role', theirRole)
        .eq('is_read', false);
    }

    return res.json({ messages: messages || [], myRole });
  } catch (error) {
    console.error('get /orders/:id/messages error:', error);
    return res.status(500).json({
      error: 'Failed to load messages',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /orders/:id/messages — send a message to the other party on this order
app.post('/orders/:id/messages', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const message = String(req.body?.message || '').trim();
    if (!message) {
      return res.status(400).json({ error: 'message is required' });
    }
    if (message.length > 1000) {
      return res.status(400).json({ error: 'Message too long', details: 'Keep it under 1000 characters' });
    }

    const order = await loadMessageThreadOrder(id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const isCustomer = order.customer_id === req.userId;
    const isCourier = order.courier_id === req.userId;
    if (!isCustomer && !isCourier) {
      return res.status(403).json({ error: 'Forbidden', details: 'You are not part of this order' });
    }
    if (!order.courier_id) {
      return res.status(400).json({ error: 'No courier assigned yet', details: 'Messaging opens once a courier is assigned to this order' });
    }

    const senderRole = isCustomer ? 'customer' : 'courier';
    const recipientId = isCustomer ? order.courier_id : order.customer_id;

    const { data: inserted, error: insertError } = await supabase
      .from('order_messages')
      .insert({
        order_id: id,
        sender_id: req.userId,
        sender_role: senderRole,
        message,
      })
      .select('id, sender_id, sender_role, message, is_read, created_at')
      .single();
    if (insertError) throw new Error(insertError.message || 'Failed to send message');

    const numLabel = order.order_number ? `#${order.order_number}` : 'your order';
    try {
      await insertUserNotification(supabase, {
        userId: recipientId,
        title: senderRole === 'customer' ? 'New message from customer' : 'New message from your rider',
        message: message.length > 120 ? `${message.slice(0, 117)}...` : message,
        type: 'message',
        referenceId: id,
        audience: senderRole === 'customer' ? 'courier' : 'customer',
        data: { orderId: id, orderNumber: order.order_number },
      });
    } catch (notifyErr) {
      console.warn('order message notification failed (non-fatal):', notifyErr?.message);
    }

    return res.status(201).json({ message: inserted });
  } catch (error) {
    console.error('post /orders/:id/messages error:', error);
    return res.status(500).json({
      error: 'Failed to send message',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /courier/orders/:id/arrived — courier signals they are physically at the pickup location
app.post('/courier/orders/:id/arrived', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, store_id, status, order_number, courier_id')
      .eq('id', id)
      .maybeSingle();

    if (orderError) throw new Error(orderError.message || 'Failed to load order');
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.courier_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'This order is not assigned to you' });
    }
    if (order.status !== 'assigned') {
      return res.status(400).json({
        error: 'Cannot mark arrived',
        details: `Order is already in status: ${order.status}`,
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({ status: 'courier_arrived' })
      .eq('id', id)
      .eq('status', 'assigned')
      .select('id, order_number, status')
      .maybeSingle();

    if (updateError) throw new Error(updateError.message || 'Failed to update order');
    if (!updated) {
      return res.status(409).json({
        error: 'Cannot mark arrived',
        details: 'This order was already updated — refresh and try again.',
      });
    }

    await supabase.from('order_status_history').insert({
      order_id: id,
      status: 'courier_arrived',
      notes: 'Courier arrived at pickup location',
      changed_by: req.userId,
    });

    // Notify merchant that the courier is at the door
    try {
      const { data: store } = await supabase
        .from('stores')
        .select('merchant_id')
        .eq('id', order.store_id)
        .maybeSingle();
      if (store?.merchant_id) {
        const { data: merchantProfile } = await supabase
          .from('user_profiles')
          .select('push_token, push_role')
          .eq('id', store.merchant_id)
          .maybeSingle();
        const token = merchantProfile?.push_token;
        if (token?.startsWith('ExponentPushToken') && merchantProfile?.push_role === 'merchant') {
          const lang = await getUserLanguage(supabase, store.merchant_id);
          await axios.post('https://exp.host/--/api/v2/push/send', {
            to: token,
            title: render(lang, 'Courier has arrived'),
            body: render(lang, ['The courier for order #{number} is at your location. Please confirm pickup.', { number: order.order_number }]),
            data: { type: 'courier_arrived', orderId: id, audience: 'merchant' },
            sound: 'default',
          }, { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 10000 });
        }
      }
    } catch (notifyErr) {
      console.warn('[Push] Failed to notify merchant of courier arrival:', notifyErr?.message);
    }

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /courier/orders/:id/arrived error:', error);
    return res.status(500).json({ error: 'Failed to mark arrived', details: error.message || 'Please try again later' });
  }
});

// POST /merchant/orders/:id/confirm-dispatch — merchant confirms that the courier may leave with the order
app.post('/merchant/orders/:id/confirm-dispatch', requireAuth, requireApprovedMerchant, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, store_id, courier_id, status, order_number')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('merchant confirm dispatch order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id')
      .eq('id', order.store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot update this order' });
    }

    // Couriers now confirm pickup themselves; a store pressing hand-over
    // afterwards is simply told it's done.
    if (['merchant_confirmed', 'picked_up', 'in_transit', 'delivery_confirmation_pending', 'delivered'].includes(order.status)) {
      return res.json({ order: { id: order.id, order_number: order.order_number, status: order.status, courier_id: order.courier_id } });
    }
    if (!['assigned', 'courier_arrived'].includes(order.status)) {
      return res.status(400).json({
        error: 'Cannot confirm dispatch',
        details: 'Order must have an assigned courier before merchant confirmation.',
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({ status: 'merchant_confirmed' })
      .eq('id', id)
      .in('status', ['assigned', 'courier_arrived'])
      .select('id, order_number, status, courier_id')
      .maybeSingle();

    if (updateError) {
      console.error('merchant confirm dispatch update error:', updateError);
      throw new Error(updateError.message || 'Failed to confirm dispatch');
    }
    if (!updated) {
      return res.status(409).json({
        error: 'Cannot confirm dispatch',
        details: 'This order was already updated — refresh and try again.',
      });
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: 'merchant_confirmed',
      notes: 'Merchant confirmed dispatch',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (merchant_confirmed) error:', historyError);
    }

    // Client's call: couriers should only be pushed "there's a job" — no
    // mid-flow status pings. The courier's own app already polls order status
    // and reflects merchant_confirmed once they check the screen.

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /merchant/orders/:id/confirm-dispatch error:', error);
    return res.status(500).json({
      error: 'Failed to confirm dispatch',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /merchant/orders/:id/repost — put an order that expired unaccepted (45
// min, nobody took it) back in the open courier pool, same order/payment.
app.post('/merchant/orders/:id/repost', requireAuth, requireApprovedMerchant, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, store_id, courier_id, status, order_number, courier_match_expired_at')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('merchant repost order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('merchant_id, store_name')
      .eq('id', order.store_id)
      .maybeSingle();

    if (storeError || !store || store.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'Cannot update this order' });
    }

    if (!order.courier_match_expired_at || order.courier_id || !['preparing', 'ready'].includes(order.status)) {
      return res.status(400).json({
        error: 'Cannot repost order',
        details: 'This order has not expired — it is either already assigned to a courier or still within its matching window.',
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({ courier_match_started_at: new Date().toISOString(), courier_match_expired_at: null })
      .eq('id', id)
      .is('courier_id', null)
      .not('courier_match_expired_at', 'is', null)
      .select('id, order_number, status')
      .maybeSingle();

    if (updateError) {
      console.error('merchant repost update error:', updateError);
      throw new Error(updateError.message || 'Failed to repost order');
    }
    if (!updated) {
      return res.status(409).json({
        error: 'Cannot repost order',
        details: 'This order changed — refresh and try again.',
      });
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: updated.status,
      notes: 'Merchant reposted order for courier pickup',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (repost) error:', historyError);
    }

    notifyAvailableCouriers(updated.id, updated.order_number, store.store_name).catch(() => {});

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /merchant/orders/:id/repost error:', error);
    return res.status(500).json({
      error: 'Failed to repost order',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /customer/orders/:id/confirm-delivery — customer confirms the courier has delivered the order
app.post('/customer/orders/:id/confirm-delivery', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, customer_id, courier_id, status, order_number, delivery_fee')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('customer confirm delivery order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.customer_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not the customer for this order',
      });
    }

    if (order.status === 'delivered') {
      const { data: deliveredRow } = await supabase
        .from('orders')
        .select('id, order_number, status, delivery_fee, actual_delivery_time')
        .eq('id', id)
        .single();
      return res.json({ order: deliveredRow });
    }

    // Delivery completion now requires the courier to submit the customer's
    // handoff code. Do not leave the former customer-confirm endpoint as a
    // way to bypass that verification.
    return res.status(409).json({
      error: 'Delivery code required',
      details: 'Give your four-digit delivery code to the courier after receiving the order.',
    });

  } catch (error) {
    console.error('post /customer/orders/:id/confirm-delivery error:', error);
    return res.status(500).json({
      error: 'Failed to confirm delivery',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /customer/orders/:id/review — customer submits ratings for merchant and courier after delivery
app.post('/customer/orders/:id/review', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const {
      merchant_rating: merchantRatingRaw,
      courier_rating: courierRatingRaw,
      merchant_comment: merchantComment,
      courier_comment: courierComment,
    } = req.body;

    const merchantRating = merchantRatingRaw == null ? null : Number(merchantRatingRaw);
    const courierRating = courierRatingRaw == null ? null : Number(courierRatingRaw);

    if (
      (merchantRating == null || Number.isNaN(merchantRating)) &&
      (courierRating == null || Number.isNaN(courierRating))
    ) {
      return res.status(400).json({
        error: 'Missing ratings',
        details: 'Provide merchant_rating and/or courier_rating between 1 and 5.',
      });
    }

    if (merchantRating != null && (merchantRating < 1 || merchantRating > 5)) {
      return res.status(400).json({
        error: 'Invalid merchant rating',
        details: 'merchant_rating must be between 1 and 5.',
      });
    }
    if (courierRating != null && (courierRating < 1 || courierRating > 5)) {
      return res.status(400).json({
        error: 'Invalid courier rating',
        details: 'courier_rating must be between 1 and 5.',
      });
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, customer_id, store_id, courier_id, status')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('customer review order load error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.customer_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not the customer for this order.',
      });
    }
    if (order.status !== 'delivered') {
      return res.status(400).json({
        error: 'Order not delivered',
        details: 'You can only submit a review after delivery is complete.',
      });
    }

    const upsertReview = async ({ storeId, courierId, rating, comment }) => {
      const baseQuery = supabase
        .from('reviews')
        .select('id')
        .eq('order_id', id)
        .eq('customer_id', req.userId);

      let existingQuery = baseQuery;
      if (storeId) {
        existingQuery = existingQuery.eq('store_id', storeId).is('courier_id', null);
      } else {
        existingQuery = existingQuery.is('store_id', null).eq('courier_id', courierId);
      }
      const { data: existing, error: existingError } = await existingQuery.maybeSingle();
      if (existingError) {
        console.error('review existing lookup error:', existingError);
        throw new Error(existingError.message || 'Failed to lookup existing review');
      }

      const payload = {
        order_id: id,
        customer_id: req.userId,
        store_id: storeId || null,
        courier_id: courierId || null,
        rating,
        comment: comment || null,
      };

      if (existing?.id) {
        const { data: updated, error: updateError } = await supabase
          .from('reviews')
          .update(payload)
          .eq('id', existing.id)
          .single();
        if (updateError) {
          console.error('review update error:', updateError);
          throw new Error(updateError.message || 'Failed to update review');
        }
        return updated;
      }

      const { data: inserted, error: insertError } = await supabase
        .from('reviews')
        .insert(payload)
        .single();
      if (insertError) {
        console.error('review insert error:', insertError);
        throw new Error(insertError.message || 'Failed to submit review');
      }
      return inserted;
    };

    const createdReviews = [];
    if (merchantRating != null && order.store_id) {
      createdReviews.push(
        await upsertReview({
          storeId: order.store_id,
          courierId: null,
          rating: merchantRating,
          comment: merchantComment,
        }),
      );
    }
    if (courierRating != null && order.courier_id) {
      createdReviews.push(
        await upsertReview({
          storeId: null,
          courierId: order.courier_id,
          rating: courierRating,
          comment: courierComment,
        }),
      );
    }

    return res.json({ reviews: createdReviews });
  } catch (error) {
    console.error('post /customer/orders/:id/review error:', error);
    return res.status(500).json({
      error: 'Failed to submit review',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /orders/:id — customer removes a finished order from their history (DB delete; cascades to order_items, etc.)
app.delete('/orders/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: order, error } = await supabase
      .from('orders')
      .select('id, customer_id, status')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      console.error('delete /orders/:id select error:', error);
      throw new Error(error.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.customer_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You can only delete your own orders',
      });
    }
    const terminal = new Set(['delivered', 'cancelled', 'refunded', 'completed']);
    const statusNorm = String(order.status || '')
      .toLowerCase()
      .replace(/\s+/g, '_');
    if (!terminal.has(statusNorm)) {
      return res.status(400).json({
        error: 'Cannot delete this order',
        details:
          'Only completed orders (delivered, cancelled, or refunded) can be removed from your history.',
      });
    }
    const { error: delError } = await supabase.from('orders').delete().eq('id', id);
    if (delError) {
      console.error('delete /orders/:id error:', delError);
      throw new Error(delError.message || 'Failed to delete order');
    }
    return res.json({ ok: true, id });
  } catch (error) {
    console.error('delete /orders/:id error:', error);
    return res.status(500).json({
      error: 'Failed to delete order',
      details: error.message || 'Please try again later',
    });
  }
});

const COURIER_ACTIVE_STATUSES = ['assigned', 'courier_arrived', 'merchant_confirmed', 'picked_up', 'in_transit', 'delivery_confirmation_pending'];

// Any status before the courier has actually picked the order up from the
// store — a courier may drop out of the job at any of these, no time limit.
// Once the order is 'picked_up'/'in_transit'/'delivery_confirmation_pending'
// they're already carrying the customer's goods and must complete delivery.
const COURIER_PRE_PICKUP_STATUSES = ['assigned', 'courier_arrived', 'merchant_confirmed'];

// GET /courier/orders/active — delivery in progress for this courier (resume after app restart)
app.get('/courier/orders/active', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: row, error } = await supabase
      .from('orders')
      .select(
        `
        id,
        order_number,
        total_amount,
        delivery_fee,
        status,
        group_id,
        pickup_code,
        pickup_address,
        pickup_latitude,
        pickup_longitude,
        delivery_address,
        delivery_latitude,
        delivery_longitude,
        customer_id,
        stores (
          store_name,
          logo,
          city
        )
      `,
      )
      .eq('courier_id', req.userId)
      .in('status', COURIER_ACTIVE_STATUSES)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('get /courier/orders/active error:', error);
      throw new Error(error.message || 'Failed to load active order');
    }

    let customer = null;
    if (row?.customer_id) {
      const { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('full_name, profile_photo')
        .eq('id', row.customer_id)
        .maybeSingle();
      if (profileError) {
        console.error('get /courier/orders/active customer profile error:', profileError);
        throw new Error(profileError.message || 'Failed to load customer profile');
      }
      if (profile) {
        customer = {
          name: profile.full_name || null,
          profilePhoto: profile.profile_photo || null,
        };
      }
    }

    const otdFee = getOtdPlatformServiceChargeUsd();
    // A grouped job: every store to collect from, in order, with its pickup code.
    const groupStops = row?.group_id ? await courierGroupStops(supabase, row, req.userId) : null;
    const payout = groupStops?.length
      ? Math.round(groupStops.reduce((t, s) => t + computeCourierDeliveryPayoutUsd(s.delivery_fee), 0) * 100) / 100
      : computeCourierDeliveryPayoutUsd(Number(row?.delivery_fee) || 0);
    // Resuming a grouped job: point the courier at a store not collected yet.
    const pendingStop = groupStops?.find((s) => ['assigned', 'courier_arrived'].includes(s.status));
    const current = pendingStop && row && pendingStop.order_id !== row.id
      ? {
          ...row,
          id: pendingStop.order_id,
          order_number: pendingStop.order_number,
          status: pendingStop.status,
          pickup_code: pendingStop.pickup_code,
          pickup_address: pendingStop.pickup_address,
          pickup_latitude: pendingStop.pickup_latitude,
          pickup_longitude: pendingStop.pickup_longitude,
          stores: { ...(row.stores || {}), store_name: pendingStop.store_name },
        }
      : row;
    return res.json({
      order: current
        ? {
            ...current,
            customer,
            group_stops: groupStops,
            courier_payout_estimate: payout,
            otd_platform_fee_usd: otdFee,
          }
        : null,
    });
  } catch (error) {
    console.error('get /courier/orders/active error:', error);
    return res.status(500).json({
      error: 'Failed to load active order',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /courier/jobs/open — list unassigned orders the merchant has accepted
// (status 'preparing' or 'ready') — visible from the moment of acceptance,
// not just once marked ready, so couriers can start heading over early.
app.get('/courier/jobs/open', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    // Ensure user has courier role
    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: busyRow } = await supabase
      .from('orders')
      .select('id')
      .eq('courier_id', req.userId)
      .in('status', COURIER_ACTIVE_STATUSES)
      .limit(1)
      .maybeSingle();

    if (busyRow?.id) {
      return res.json({ jobs: [], hasActiveJob: true });
    }

    let droppedOrderIds = [];
    const { data: droppedRows, error: droppedRowsError } = await supabase
      .from('order_status_history')
      .select('order_id')
      .eq('status', 'ready')
      .eq('changed_by', req.userId)
      .eq('notes', 'Courier dropped assignment');

    if (droppedRowsError) {
      console.error('get /courier/jobs/open dropped orders query error:', droppedRowsError);
    } else if (Array.isArray(droppedRows)) {
      droppedOrderIds = droppedRows
        .map((row) => row.order_id)
        .filter((orderId) => orderId != null);
    }

    let ordersQuery = supabase
      .from('orders')
      .select(
        `
        id,
        order_number,
        total_amount,
        delivery_fee,
        status,
        pickup_address,
        pickup_latitude,
        pickup_longitude,
        delivery_address,
        delivery_latitude,
        delivery_longitude,
        customer_id,
        group_id,
        created_at,
        stores (
          store_name,
          logo,
          city
        )
      `,
      )
      .in('status', ['preparing', 'ready'])
      .is('courier_id', null)
      .is('courier_match_expired_at', null)
      .order('created_at', { ascending: true });

    if (droppedOrderIds.length > 0) {
      ordersQuery = ordersQuery.not('id', 'in', `(${droppedOrderIds.join(',')})`);
    }

    const { data: rawJobs, error } = await ordersQuery;

    if (error) {
      console.error('get /courier/jobs/open error:', error);
      throw new Error(error.message || 'Failed to load jobs');
    }

    // Two partner-store orders from one checkout are one job (both pickups).
    const data = await collapseGroupJobs(supabase, rawJobs || []);

    const customerIds = Array.from(
      new Set((data || []).map((job) => job.customer_id).filter(Boolean)),
    );
    let customerProfiles = [];
    if (customerIds.length > 0) {
      const { data: profiles, error: profilesError } = await supabase
        .from('user_profiles')
        .select('id, full_name, profile_photo')
        .in('id', customerIds);
      if (profilesError) {
        console.error('get /courier/jobs/open customer profiles error:', profilesError);
        throw new Error(profilesError.message || 'Failed to load customer profiles');
      }
      customerProfiles = profiles || [];
    }

    const customerMap = (customerProfiles || []).reduce((acc, profile) => {
      if (profile?.id) {
        acc[profile.id] = profile;
      }
      return acc;
    }, {});

    const otdFee = getOtdPlatformServiceChargeUsd();
    const jobs = (data || []).map((job) => {
      const profile = customerMap[job.customer_id];
      const df = Number(job.delivery_fee) || 0;
      return {
        ...job,
        customer: profile
          ? {
              name: profile.full_name || null,
              profilePhoto: profile.profile_photo || null,
            }
          : null,
        // A grouped job pays the courier for each store's delivery fee.
        courier_payout_estimate: job.group_stops
          ? Math.round(job.group_stops.reduce((t, s) => t + computeCourierDeliveryPayoutUsd(s.delivery_fee), 0) * 100) / 100
          : computeCourierDeliveryPayoutUsd(df),
        otd_platform_fee_usd: otdFee,
      };
    });

    return res.json({ jobs });
  } catch (error) {
    console.error('get /courier/jobs/open error:', error);
    return res.status(500).json({
      error: 'Failed to load jobs',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /courier/jobs/:id/accept — courier accepts a job
app.post('/courier/jobs/:id/accept', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    // Ensure user has courier role
    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: existingActive } = await supabase
      .from('orders')
      .select('id')
      .eq('courier_id', req.userId)
      .in('status', COURIER_ACTIVE_STATUSES)
      .limit(1)
      .maybeSingle();

    if (existingActive?.id) {
      return res.status(400).json({
        error: 'Already on a delivery',
        details: 'Finish your current delivery before accepting another job.',
      });
    }

    // Single atomic update: only wins if still accepted-and-unassigned (preparing
    // or ready), avoids races with other couriers grabbing the same job.
    // The courier shows this at the store; the merchant sees the same code
    // and releases the order only to the courier whose code matches.
    // Orders accepted since the code moved to acceptance already have one,
    // which the store may have been sent; keep it. Older orders get one now.
    const { data: codeRow } = await supabase.from('orders').select('pickup_code, group_id').eq('id', id).maybeSingle();
    const pickupCode = codeRow?.pickup_code || String(crypto.randomInt(0, 100)).padStart(2, '0');
    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({ courier_id: req.userId, status: 'assigned', pickup_code: pickupCode })
      .eq('id', id)
      .in('status', ['preparing', 'ready'])
      .is('courier_id', null)
      .select('id, order_number, status, courier_id, customer_id, pickup_code')
      .maybeSingle();

    if (updateError) {
      console.error('courier accept job update error:', updateError);
      throw new Error(updateError.message || 'Failed to assign courier');
    }
    if (!updated) {
      return res.status(400).json({
        error: 'Job not available',
        details:
          'Order is no longer available (another courier may have taken it, or the store changed the order status).',
      });
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: updated.id,
      status: 'assigned',
      notes: 'Courier accepted job',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (assigned) error:', historyError);
    }

    // A grouped checkout is one job: the same courier collects every store's part.
    if (codeRow?.group_id) {
      const { data: siblings } = await supabase
        .from('orders')
        .select('id, pickup_code')
        .eq('group_id', codeRow.group_id)
        .neq('id', updated.id)
        .in('status', ['preparing', 'ready'])
        .is('courier_id', null);
      for (const sib of siblings || []) {
        const { data: claimed } = await supabase
          .from('orders')
          .update({
            courier_id: req.userId,
            status: 'assigned',
            pickup_code: sib.pickup_code || String(crypto.randomInt(0, 100)).padStart(2, '0'),
          })
          .eq('id', sib.id)
          .in('status', ['preparing', 'ready'])
          .is('courier_id', null)
          .select('id')
          .maybeSingle();
        if (claimed) {
          await supabase.from('order_status_history').insert({
            order_id: sib.id,
            status: 'assigned',
            notes: 'Courier accepted job (grouped with partner store order)',
            changed_by: req.userId,
          });
        }
      }
    }

    const { data: courierProf } = await supabase
      .from('user_profiles')
      .select('full_name')
      .eq('id', req.userId)
      .maybeSingle();

    await notifyCustomerCourierAssigned(supabase, {
      customerId: updated.customer_id,
      orderId: updated.id,
      orderNumber: updated.order_number,
      courierName: courierProf?.full_name,
    });

    const { customer_id: _omitCustomer, ...orderResponse } = updated;
    return res.json({ order: { ...orderResponse, accepted_at: new Date().toISOString() } });
  } catch (error) {
    console.error('post /courier/jobs/:id/accept error:', error);
    return res.status(500).json({
      error: 'Failed to accept job',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /courier/orders/:id/drop — assigned courier drops a job before pickup
app.post('/courier/orders/:id/drop', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, courier_id, status, order_number, customer_id')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('courier drop order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.courier_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not assigned to this order',
      });
    }
    if (!COURIER_PRE_PICKUP_STATUSES.includes(order.status)) {
      return res.status(400).json({
        error: 'Cannot drop job',
        details: 'You have already picked up this order and must complete the delivery.',
      });
    }

    // No time limit — a courier may drop any time before pickup. Restart the
    // unmatched-order clock (courier_match_started_at) since the order goes
    // back into the open pool exactly as if no courier had ever taken it.
    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({
        courier_id: null,
        status: 'ready',
        // The code stays: the store already has it, and the next courier gets the same one.
        courier_match_started_at: new Date().toISOString(),
        courier_match_expired_at: null,
      })
      .eq('id', id)
      .eq('courier_id', req.userId)
      .in('status', COURIER_PRE_PICKUP_STATUSES)
      .select('id, order_number, status, courier_id, customer_id, store_id')
      .maybeSingle();

    if (updateError) {
      console.error('courier drop job update error:', updateError);
      throw new Error(updateError.message || 'Failed to drop job');
    }
    if (!updated) {
      return res.status(400).json({
        error: 'Job not available',
        details: 'Job cannot be dropped at this time.',
      });
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: 'ready',
      notes: 'Courier dropped assignment',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (drop) error:', historyError);
    }

    // Back in the open pool: tell the other online couriers.
    supabase
      .from('stores')
      .select('store_name')
      .eq('id', updated.store_id)
      .maybeSingle()
      .then(({ data: storeRow }) =>
        notifyAvailableCouriers(updated.id, updated.order_number, storeRow?.store_name, {
          excludeCourierId: req.userId,
          reopened: true,
        }),
      )
      .catch(() => {});

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /courier/orders/:id/drop error:', error);
    return res.status(500).json({
      error: 'Failed to drop job',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /courier/orders/:id/location — assigned courier reports GPS (customer live map)
// POST /courier/location { latitude, longitude } — the courier app reports
// where the courier is while online without a job, for the admin couriers map.
app.post('/courier/location', requireAuth, requireApprovedCourier, async (req, res) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Invalid coordinates', details: 'latitude and longitude must be numbers' });
  }
  await saveCourierPosition(req.userId, lat, lng);
  return res.json({ ok: true });
});

app.patch('/courier/orders/:id/location', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { latitude, longitude } = req.body || {};

    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({
        error: 'Invalid coordinates',
        details: 'latitude and longitude must be numbers',
      });
    }

    // requireApprovedCourier has already confirmed this is an approved
    // courier. This runs every few seconds per active courier, so it skips
    // the full profile/wallet lookup the other courier routes do.
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, courier_id, group_id')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('courier location order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.courier_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not assigned to this order',
      });
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update({
        courier_latitude: lat,
        courier_longitude: lng,
        courier_location_updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id, courier_latitude, courier_longitude, courier_location_updated_at')
      .single();

    if (updateError) {
      console.error('courier location update error:', updateError);
      throw new Error(updateError.message || 'Failed to update location');
    }

    // Grouped checkout: the same courier carries the partner store's order too,
    // so its tracking map shows the same position.
    if (order.group_id) {
      await supabase
        .from('orders')
        .update({
          courier_latitude: lat,
          courier_longitude: lng,
          courier_location_updated_at: updated.courier_location_updated_at,
        })
        .eq('group_id', order.group_id)
        .eq('courier_id', req.userId)
        .neq('id', id);
    }

    // Also the courier's last position, for the admin couriers map.
    saveCourierPosition(req.userId, lat, lng).catch(() => {});
    return res.json({ order: updated });
  } catch (error) {
    console.error('patch /courier/orders/:id/location error:', error);
    return res.status(500).json({
      error: 'Failed to update location',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /courier/orders/:id/pickup — mark order picked up / en route (assigned → in_transit)
app.post('/courier/orders/:id/pickup', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, courier_id, status, order_number')
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('courier pickup order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.courier_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not assigned to this order',
      });
    }

    if (order.status === 'in_transit' || order.status === 'picked_up') {
      const { data: current } = await supabase
        .from('orders')
        .select('id, status, order_number')
        .eq('id', id)
        .single();
      return res.json({ order: current });
    }

    // The courier confirms pickup on their phone; the store checks the pickup
    // code with the courier instead of approving the hand-over in the app.
    if (!COURIER_PRE_PICKUP_STATUSES.includes(order.status)) {
      return res.status(400).json({
        error: 'Cannot pick up',
        details: 'This order is not waiting for pickup.',
      });
    }

    const updatePayload = { status: 'in_transit' };
    const { estimated_delivery_time } = req.body || {};
    if (estimated_delivery_time) {
      const parsed = new Date(estimated_delivery_time);
      if (!Number.isNaN(parsed.getTime())) {
        updatePayload.estimated_delivery_time = parsed.toISOString();
      }
    }

    const { data: updated, error: updateError } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', id)
      .eq('courier_id', req.userId)
      .in('status', COURIER_PRE_PICKUP_STATUSES)
      .select('id, order_number, status, courier_id, estimated_delivery_time')
      .single();

    if (updateError) {
      console.error('courier pickup update error:', updateError);
      throw new Error(updateError.message || 'Failed to update order');
    }

    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: 'in_transit',
      notes: 'Courier picked up order',
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (in_transit) error:', historyError);
    }

    // This is the useful, actionable lifecycle notification the customer asked
    // for: it appears in the phone's notification shade and opens live tracking.
    // Best-effort only; a push failure must never block the courier workflow.
    try {
      const { data: deliveryContext } = await supabase
        .from('orders')
        .select('customer_id, order_number, stores ( store_name )')
        .eq('id', id)
        .maybeSingle();
      if (deliveryContext?.customer_id) {
        await insertUserNotification(supabase, {
          userId: deliveryContext.customer_id,
          title: 'Your order is on the way',
          message: ['Order #{number} has been picked up. Tap to track your delivery live.', { number: deliveryContext.order_number || '' }],
          type: 'delivery',
          referenceId: id,
          audience: 'customer',
          data: {
            orderId: id,
            orderNumber: deliveryContext.order_number,
            storeName: deliveryContext.stores?.store_name || 'Store',
            status: 'in_transit',
          },
        });
      }
    } catch (notifyErr) {
      console.warn('customer in-transit notification failed (non-fatal):', notifyErr?.message || notifyErr);
    }

    return res.json({ order: updated });
  } catch (error) {
    console.error('post /courier/orders/:id/pickup error:', error);
    return res.status(500).json({
      error: 'Failed to record pickup',
      details: error.message || 'Please try again later',
    });
  }
});

// Keep a small in-memory brute-force guard in addition to the four-digit format.
// A successful attempt clears the record; failed attempts expire after 10 min.
const deliveryCodeAttempts = new Map();

// POST /courier/orders/:id/complete { delivery_code } — verify handoff and complete
app.post('/courier/orders/:id/complete', requireAuth, requireApprovedCourier, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const me = await getFullUserMe(req.userId);
    if (!me?.roles?.includes('courier')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'User is not a courier',
      });
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(
        'id, courier_id, customer_id, status, order_number, delivery_code, delivery_fee, total_amount, payment_status, payment_method'
      )
      .eq('id', id)
      .maybeSingle();

    if (orderError) {
      console.error('courier complete order error:', orderError);
      throw new Error(orderError.message || 'Failed to load order');
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.courier_id !== req.userId) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'You are not assigned to this order',
      });
    }

    if (order.status === 'cancelled' || order.status === 'refunded') {
      return res.status(400).json({
        error: 'Order not deliverable',
        details: `Order status is ${order.status}`,
      });
    }

    const paidOk =
      order.payment_status === 'paid' || order.payment_method === 'cash';

    if (!paidOk) {
      return res.status(400).json({
        error: 'Payment not settled',
        details: 'Order must be paid before marking delivered (or cash on delivery)',
      });
    }

    if (order.status === 'delivered') {
      return res.json({ order: { id: order.id, order_number: order.order_number, status: 'delivered' } });
    }

    const allowedBeforeDelivered = ['picked_up', 'in_transit', 'delivery_confirmation_pending'];
    if (!allowedBeforeDelivered.includes(order.status)) {
      return res.status(400).json({
        error: 'Cannot complete delivery',
        details: 'Order must be picked up and on the way before it can be completed',
      });
    }

    const suppliedCode = String(req.body?.delivery_code || '').trim();
    if (!/^\d{4}$/.test(suppliedCode)) {
      return res.status(400).json({
        error: 'Invalid delivery code',
        details: 'Enter the four-digit code shown in the customer app.',
      });
    }

    const attemptKey = `${req.userId}:${id}`;
    const now = Date.now();
    const attempt = deliveryCodeAttempts.get(attemptKey);
    const recentAttempt = attempt && now - attempt.startedAt < 10 * 60 * 1000 ? attempt : { count: 0, startedAt: now };
    if (recentAttempt.count >= 5) {
      return res.status(429).json({
        error: 'Too many incorrect attempts',
        details: 'Wait 10 minutes, then ask the customer to confirm the code again.',
      });
    }
    if (!order.delivery_code || suppliedCode !== String(order.delivery_code)) {
      recentAttempt.count += 1;
      deliveryCodeAttempts.set(attemptKey, recentAttempt);
      return res.status(400).json({
        error: 'Incorrect delivery code',
        details: 'The code does not match. Ask the customer for the code shown on their order.',
      });
    }

    const requiresIdCheck = await orderRequiresIdCheck(supabase, id);
    let customerIdPhotoUrl = null;
    if (requiresIdCheck) {
      try {
        customerIdPhotoUrl = await saveCustomerIdPhoto(supabase, {
          orderId: id,
          dataUrl: req.body?.customer_id_photo,
        });
      } catch (photoError) {
        const status = photoError.status || 400;
        return res.status(status).json({
          error: status === 400 ? 'Customer ID required' : 'Could not save ID photo',
          details: photoError.message || 'Photograph the customer ID before completing this delivery.',
        });
      }
    }

    const deliveredPatch = {
      status: 'delivered',
      actual_delivery_time: new Date().toISOString(),
    };
    if (customerIdPhotoUrl) deliveredPatch.customer_id_photo_url = customerIdPhotoUrl;

    let { data: completed, error: updateError } = await supabase
      .from('orders')
      .update(deliveredPatch)
      .eq('id', id)
      .in('status', allowedBeforeDelivered)
      .select('id, order_number, status, delivery_fee, actual_delivery_time')
      .maybeSingle();

    let idPhotoSavedOnOrder = Boolean(customerIdPhotoUrl);
    if (updateError && customerIdPhotoUrl && /customer_id_photo_url/i.test(updateError.message || '')) {
      console.warn('orders.customer_id_photo_url is missing. Run supabase_migration_alcohol_id_check.sql');
      idPhotoSavedOnOrder = false;
      const retry = await supabase
        .from('orders')
        .update({
          status: 'delivered',
          actual_delivery_time: deliveredPatch.actual_delivery_time,
        })
        .eq('id', id)
        .in('status', allowedBeforeDelivered)
        .select('id, order_number, status, delivery_fee, actual_delivery_time')
        .maybeSingle();
      completed = retry.data;
      updateError = retry.error;
    }

    if (updateError) {
      console.error('courier complete update error:', updateError);
      throw new Error(updateError.message || 'Failed to complete order');
    }
    if (!completed) return res.status(409).json({ error: 'Order status changed', details: 'Refresh the order and try again.' });
    deliveryCodeAttempts.delete(attemptKey);

    const completionNotes = customerIdPhotoUrl
      ? idPhotoSavedOnOrder
        ? 'Courier completed delivery using customer handoff code. Customer ID photo collected for the alcohol age check.'
        : `Courier completed delivery using customer handoff code. Customer ID photo: ${customerIdPhotoUrl}`
      : 'Courier completed delivery using customer handoff code';
    const { error: historyError } = await supabase.from('order_status_history').insert({
      order_id: id,
      status: 'delivered',
      notes: completionNotes,
      changed_by: req.userId,
    });
    if (historyError) {
      console.error('order_status_history insert (delivery code completion) error:', historyError);
    }

    const payoutUsd = computeCourierDeliveryPayoutUsd(Number(order.delivery_fee) || 0);
    await recordCourierDeliveryEarnings({
      courierId: order.courier_id,
      orderId: id,
      amount: payoutUsd,
      orderNumber: order.order_number,
    });

    try {
      await insertUserNotification(supabase, {
        userId: order.customer_id,
        title: 'Delivery complete',
        message: ['Order #{number} was delivered successfully.', { number: order.order_number || '' }],
        type: 'delivery', referenceId: id, audience: 'customer',
        data: { orderId: id, orderNumber: order.order_number, status: 'delivered' },
      });
    } catch (notifyErr) {
      console.warn('[Push] Failed to notify customer of completed delivery:', notifyErr?.message);
    }

    return res.json({ order: completed });
  } catch (error) {
    console.error('post /courier/orders/:id/complete error:', error);
    return res.status(500).json({
      error: 'Failed to complete delivery',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/wallet-transactions — wallet transaction history
app.get('/users/me/wallet-transactions', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const requestedRole = req.query.role ? String(req.query.role).toLowerCase() : null;
    const validRoles = ['customer', 'merchant', 'courier'];
    if (requestedRole && !validRoles.includes(requestedRole)) {
      return res.status(400).json({
        error: 'Invalid role',
        details: `Role must be one of: ${validRoles.join(', ')}`,
      });
    }
    const transactions = await getWalletTransactionsForUser(req.userId, {
      limit,
      offset,
      userType: requestedRole,
    });
    // The wallet's actual balance (what can be withdrawn), for that role.
    const balance = requestedRole ? await getWalletBalance(req.userId, requestedRole) : undefined;
    return res.json({ transactions, ...(balance !== undefined ? { balance } : {}) });
  } catch (error) {
    console.error('get wallet-transactions error:', error);
    return res.status(500).json({
      error: 'Failed to load wallet transactions',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/payments — payment history (customers only; others get empty array)
app.get('/users/me/payments', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const payments = await getPaymentsForUser(req.userId, { limit, offset });
    return res.json({ payments });
  } catch (error) {
    console.error('get payments error:', error);
    return res.status(500).json({
      error: 'Failed to load payments',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /orders — create a new customer order for a single store
// Body: { items: [{ product_id, product_name, product_price, quantity, unit, weight_kg, subtotal }], store_id, payment_method: 'pesepay', delivery_notes? }
// POST /discount-codes/apply — preview a code's discount before placing the
// order (checkout screen). Does NOT redeem it yet — actual redemption
// happens at order creation, re-validated there to prevent double-spending
// a code across multiple submits from one preview.
app.post('/discount-codes/apply', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { code, delivery_fee } = req.body || {};
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: 'code is required' });
    }
    if (!Number.isFinite(Number(delivery_fee)) || Number(delivery_fee) < 0) {
      return res.status(400).json({ error: 'delivery_fee is required' });
    }
    const result = await validateDiscountCode({
      code,
      customerId: req.userId,
      deliveryFee: Number(delivery_fee),
    });
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }
    return res.json({
      valid: true,
      code: result.codeRow.code,
      discountType: result.discountType,
      value: result.value,
      discountAmount: result.discountAmount,
      appliesTo: 'delivery_fee',
    });
  } catch (error) {
    console.error('post /discount-codes/apply error:', error);
    return res.status(500).json({
      error: 'Failed to validate discount code',
      details: error.message || 'Please try again later',
    });
  }
});

// ─── Public promo landing (QR codes) ────────────────────────────────────────
// GET /discount-codes/:code/public — unauthenticated, read-only lookup behind
// the QR landing page at deliveryontime.co.zw/promo/<CODE>. Someone scanning
// an influencer's QR has no account yet, so this cannot require auth.
//
// Only ever returns what a poster already prints in the open: the code, what
// it takes off, and when it stops working. Never the redemption cap or how
// many uses are left — that's campaign data, and a public counter also hands
// scrapers a cheap way to watch a code drain.
//
// CORS is opened explicitly for this one route rather than going through the
// ALLOWED_ORIGINS whitelist: the marketing site is a separate Netlify origin
// from the dashboards, the response carries no credentials or personal data,
// and a promo poster is public by definition.
const promoLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req),
  handler: (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(429).json({ error: 'Too many requests', details: 'Please try again shortly.' });
  },
});

app.options('/discount-codes/:code/public', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
  return res.sendStatus(204);
});

app.get('/discount-codes/:code/public', promoLookupLimiter, async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!supabase) throw new Error('Server not configured');
    const code = String(req.params.code || '').trim();
    // Codes are `DOT-` + 8 chars from a fixed alphabet; reject anything else
    // before it reaches the database so this can't be used as a probe.
    if (!/^[A-Za-z0-9-]{4,32}$/.test(code)) {
      return res.status(404).json({ error: 'Not found', reason: 'unknown' });
    }

    const { data: codeRow, error } = await supabase
      .from('discount_codes')
      .select('code, discount_type, value, is_active, expires_at, max_redemptions, per_customer_limit')
      .ilike('code', code)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to look up discount code');

    if (!codeRow) return res.status(404).json({ error: 'Not found', reason: 'unknown' });

    const expired = codeRow.expires_at && new Date(codeRow.expires_at).getTime() < Date.now();
    if (expired) return res.status(410).json({ error: 'Gone', reason: 'expired' });

    // A multi-use code is auto-deactivated by redeem_discount_code() once its
    // last slot goes, so an inactive capped code reads as "all claimed" while
    // an uncapped one was switched off by an admin.
    if (!codeRow.is_active) {
      return res.status(410).json({
        error: 'Gone',
        reason: codeRow.max_redemptions != null ? 'fully_claimed' : 'inactive',
      });
    }

    return res.json({
      code: codeRow.code,
      discountType: codeRow.discount_type,
      value: Number(codeRow.value),
      appliesTo: 'delivery_fee',
      expiresAt: codeRow.expires_at,
      perCustomer: codeRow.per_customer_limit ?? 1,
    });
  } catch (error) {
    console.error('get /discount-codes/:code/public error:', error);
    return res.status(500).json({
      error: 'Failed to look up discount code',
      details: 'Please try again later',
    });
  }
});

app.post('/orders', requireAuth, (req, res) =>
  (req.body?.partner_order ? createOrderGroup(req, res) : createOrderHandler(req, res)));

// POST /orders with partner_order: { store_id, items } — one checkout across a
// store and one of its partner stores (same complex). Each store gets its own
// normal order (createOrderHandler, unchanged); both share a group_id; the
// customer pays once for both, and one courier collects from both stores.
async function createOrderGroup(req, res) {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { partner_order: partner, ...primaryBody } = req.body || {};
    if (!partner || !partner.store_id || !Array.isArray(partner.items) || partner.items.length === 0) {
      return res.status(400).json({ error: 'Invalid partner order', details: 'partner_order needs a store_id and items' });
    }
    if (!(await arePartnerStores(supabase, primaryBody.store_id, partner.store_id))) {
      return res.status(400).json({
        error: 'Stores not linked',
        details: 'These stores can no longer be ordered from together. Please order from one store at a time.',
      });
    }
    const groupId = crypto.randomUUID();
    const isWallet = primaryBody.payment_method === 'wallet';

    // Runs the normal single-store order flow and captures its response.
    const run = async (body, orderGroup) => {
      const sub = Object.create(req);
      sub.body = body;
      sub.orderGroup = orderGroup;
      const out = { statusCode: 200, body: null };
      const captured = {
        status(code) { out.statusCode = code; return captured; },
        json(payload) { out.body = payload; return captured; },
      };
      await createOrderHandler(sub, captured);
      return out;
    };

    const first = await run(primaryBody, { groupId, deferWallet: isWallet });
    if (first.statusCode >= 300) return res.status(first.statusCode).json(first.body);
    const firstOrder = first.body?.order;

    const second = await run(
      {
        store_id: partner.store_id,
        items: partner.items,
        payment_method: primaryBody.payment_method,
        delivery_notes: primaryBody.delivery_notes,
      },
      { groupId, extraStop: true, deferWallet: isWallet },
    );
    if (second.statusCode >= 300) {
      await cancelUnpaidGroupOrders([firstOrder]);
      return res.status(second.statusCode).json(second.body);
    }
    const secondOrder = second.body?.order;
    // One drop-off, one code: the customer gives the courier a single delivery code.
    if (firstOrder?.delivery_code && secondOrder?.id) {
      await supabase.from('orders').update({ delivery_code: firstOrder.delivery_code }).eq('id', secondOrder.id);
      secondOrder.delivery_code = firstOrder.delivery_code;
    }
    const total = Math.round((Number(firstOrder.total_amount) + Number(secondOrder.total_amount)) * 100) / 100;

    if (primaryBody.payment_method === 'cash') {
      const { data: names } = await supabase
        .from('stores')
        .select('id, store_name')
        .in('id', [firstOrder.store_id, secondOrder.store_id]);
      const nameOf = new Map((names || []).map((x) => [x.id, x.store_name]));
      alertDotTeamNewOrder(supabase, {
        orderId: firstOrder.id,
        orderNumber: firstOrder.order_number,
        storeName: [nameOf.get(firstOrder.store_id), nameOf.get(secondOrder.store_id)].filter(Boolean).join(' + '),
        totalAmount: Math.round((storeOrderAmount(firstOrder.subtotal) + storeOrderAmount(secondOrder.subtotal)) * 100) / 100,
        coveredOrderIds: [secondOrder.id],
      }).catch((err) => console.warn('[TeamOrderAlert] will retry:', err?.message));
    }

    if (isWallet) {
      try {
        const prevBalance = await getWalletBalance(req.userId, 'customer');
        if (prevBalance < total) {
          throw new Error(`Your wallet balance is $${prevBalance.toFixed(2)}, which doesn't cover this $${total.toFixed(2)} order.`);
        }
        const { error: debitError } = await supabase.from('wallet_transactions').insert({
          user_id: req.userId,
          user_type: 'customer',
          transaction_type: 'payment',
          amount: -total,
          balance_after: Math.round((prevBalance - total) * 100) / 100,
          description: `Order payment: ${firstOrder.order_number} + ${secondOrder.order_number}`,
          reference_id: firstOrder.id,
          status: 'completed',
        });
        if (debitError) throw new Error(debitError.message || 'Failed to debit wallet');
        const { data: walletPayment, error: walletPaymentError } = await supabase
          .from('payments')
          .insert({
            order_id: firstOrder.id,
            customer_id: req.userId,
            amount: total,
            currency: 'USD',
            payment_method: 'wallet',
            payment_provider: 'DOT Wallet',
            transaction_id: `WALLET-${firstOrder.id}`,
            status: 'completed',
          })
          .select('*')
          .single();
        if (walletPaymentError) throw new Error(walletPaymentError.message || 'Failed to record wallet payment');
        await finalizeOrderPaymentFromPesepay({ payment: walletPayment, paymentStatus: 'completed', transaction: null });
      } catch (walletErr) {
        console.error('group wallet payment error:', walletErr);
        await cancelUnpaidGroupOrders([firstOrder, secondOrder]);
        return res.status(400).json({ error: 'Wallet payment failed', details: walletErr.message || 'Please try another way to pay.' });
      }
    }

    const { data: fresh } = await supabase.from('orders').select('*').eq('group_id', groupId);
    const byId = new Map((fresh || []).map((o) => [o.id, o]));
    return res.status(201).json({
      order: byId.get(firstOrder.id) || firstOrder,
      partner_order: byId.get(secondOrder.id) || secondOrder,
      group_id: groupId,
      total_amount: total,
    });
  } catch (error) {
    console.error('post /orders (group) error:', error);
    return res.status(500).json({ error: 'Failed to place order', details: error.message || 'Please try again later' });
  }
}

/**
 * Before a payment starts: if the order's store (or its partner store) has
 * closed since the order was made, cancel the unpaid order and say so, rather
 * than take money for an order a closed store would receive. Returns true
 * when it has answered the request.
 */
async function refuseIfStoreClosed(res, ord) {
  let check;
  try {
    check = await checkOrderStoresOpen(supabase, ord.id);
  } catch (err) {
    console.warn('store open check before payment failed (payment goes ahead):', err?.message);
    return false;
  }
  if (!check.closed) return false;
  await cancelUnpaidGroupOrders(check.orders.length ? check.orders : [ord]);
  res.status(403).json({
    error: 'STORE_CLOSED',
    code: 'STORE_CLOSED',
    reason: check.closed.reason,
    details: storeClosedMessage(check.closed),
    orderCancelled: true,
  });
  return true;
}

/** Undo orders from a grouped checkout that could not be completed (never paid). */
async function cancelUnpaidGroupOrders(orders) {
  for (const o of orders.filter(Boolean)) {
    const { data: cancelled } = await supabase
      .from('orders')
      .update({ status: 'cancelled', payment_status: 'failed' })
      .eq('id', o.id)
      // A cash order is sent to the store at once, so it is 'pending' here.
      .eq('status', o.payment_method === 'cash' ? 'pending' : 'awaiting_payment')
      .select('id')
      .maybeSingle();
    // Give back a discount-code use claimed by this order.
    if (cancelled && o.discount_code) {
      await supabase.from('discount_code_redemptions').delete().eq('order_id', o.id);
    }
  }
}

// One store's order. createOrderGroup also calls this, with req.orderGroup =
// { groupId, extraStop, deferWallet }: extraStop is the partner store's order
// (delivery fee is the extra-stop fee, no discount code, no customer push);
// deferWallet leaves the wallet charge to createOrderGroup (once, for both).
async function createOrderHandler(req, res) {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { items, store_id, payment_method, delivery_notes, discount_code } = req.body || {};
    const group = req.orderGroup || null;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: 'Invalid items',
        details: 'Order must contain at least one item',
      });
    }

    if (!store_id) {
      return res.status(400).json({
        error: 'Missing store_id',
        details: 'store_id is required to place an order',
      });
    }

    const isEcocash = payment_method === 'ecocash';
    if (isEcocash && !ecocashConfigured()) {
      return res.status(400).json({
        error: 'EcoCash is not available',
        details: 'EcoCash payments are not set up yet. Please pay another way.',
      });
    }
    // Cash: the customer pays the rider at the door. DOT pays the store up
    // front, so the order goes to the store straight away.
    const isCash = payment_method === 'cash';
    if (payment_method !== 'wallet' && !isEcocash && !isCash && !isOnlineCheckoutMethod(payment_method)) {
      return res.status(400).json({
        error: 'Invalid payment_method',
        details: 'payment_method must be pesepay, smilepay, ecocash, wallet, or cash',
      });
    }

    // Ensure a customer row exists
    const { data: existingCustomer, error: customerError } = await supabase
      .from('customers')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();

    if (customerError) {
      console.error('create order ensure customer error:', customerError);
      throw new Error(customerError.message || 'Failed to ensure customer');
    }

    if (!existingCustomer) {
      const { error: insertCustomerError } = await supabase
        .from('customers')
        .insert({ id: req.userId })
        .select('id')
        .single();
      if (insertCustomerError) {
        console.error('create order insert customer error:', insertCustomerError);
        throw new Error(insertCustomerError.message || 'Failed to create customer');
      }
    }

    // Fetch store for pickup address/coordinates + hours / open flag
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select(
        'id, store_name, address_line1, city, latitude, longitude, is_active, is_open, operating_hours, merchant_id, delivery_radius_km, merchants!inner ( is_active, approval_status )',
      )
      .eq('id', store_id)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved')
      .maybeSingle();

    if (storeError) {
      console.error('create order store error:', storeError);
      throw new Error(storeError.message || 'Failed to load store');
    }

    if (!store) {
      return res.status(400).json({
        error: 'Invalid store',
        details: 'Store not found',
      });
    }

    // "Close all stores" from the admin dashboard (re-read at most every 15 s).
    await refreshPlatformClosure().catch(() => {});

    // A store with branches: the order goes to the nearest branch that is open
    // and delivers to the customer (chosen below, once the address is known).
    const storeBranches = (await loadBranchesByStore(supabase, [store.id])).get(store.id) || [];
    if (!storeBranches.length) {
      const orderEligibility = assertStoreAcceptingOrders(store);
      if (!orderEligibility.ok) {
        return res.status(orderEligibility.status).json(orderEligibility.body);
      }
    }

    if (
      store.latitude == null ||
      store.longitude == null ||
      !store.address_line1 ||
      !store.city
    ) {
      return res.status(400).json({
        error: 'Store location incomplete',
        details: 'Store must have a full address and coordinates to place an order',
      });
    }

    // Fetch default delivery address for customer
    const { data: addresses, error: addressesError } = await supabase
      .from('customer_addresses')
      .select('id, label, address_line1, city, latitude, longitude, is_default')
      .eq('customer_id', req.userId)
      .order('created_at', { ascending: false });

    if (addressesError) {
      console.error('create order addresses error:', addressesError);
      throw new Error(addressesError.message || 'Failed to load addresses');
    }

    const defAddr =
      (addresses || []).find((a) => a.is_default) || (addresses || [])[0] || null;

    if (
      !defAddr ||
      !defAddr.address_line1 ||
      !defAddr.city ||
      defAddr.latitude == null ||
      defAddr.longitude == null
    ) {
      return res.status(400).json({
        error: 'Missing delivery address',
        details: 'A default saved address with coordinates is required to place an order',
      });
    }

    // Where the rider collects the order: the store, or the branch taking it.
    let pickup = store;
    let branchFields = {};
    if (storeBranches.length) {
      const pick = chooseBranch(store, storeBranches, defAddr.latitude, defAddr.longitude);
      const branchEligibility = assertStoreAcceptingOrders({
        is_active: store.is_active,
        is_open: pick.location.is_open,
        operating_hours: pick.location.operating_hours,
      });
      if (!branchEligibility.ok) {
        return res.status(branchEligibility.status).json(branchEligibility.body);
      }
      const mainName = pick.location.branch_id ? null : await loadMainBranchName(supabase, store.id);
      pickup = {
        address_line1: pick.location.address_line1 || store.address_line1,
        city: pick.location.city || store.city,
        latitude: pick.location.latitude,
        longitude: pick.location.longitude,
        delivery_radius_km: pick.location.delivery_radius_km,
      };
      branchFields = { branch_id: pick.location.branch_id, branch_name: pick.location.name || mainName || null };
    }

    const deliveryAddress = `${defAddr.address_line1}, ${defAddr.city}`;

    // --- Authoritative server-side pricing ---------------------------------
    // Prices/subtotals in the request body are NEVER trusted for money math —
    // only product_id/quantity/unit/selected_options (i.e. *what* was
    // ordered) are taken from the client. Every price is re-derived here
    // from the current products/product_options rows, the exact same way
    // GET /stores/:id/menu computed what the customer was actually shown.
    if (items.some((it) => !it || !it.product_id)) {
      return res.status(400).json({
        error: 'Invalid items',
        details: 'Every item must reference a product_id',
      });
    }
    const productIds = [...new Set(items.map((it) => it.product_id))];
    const { data: orderProducts, error: orderProductsError } = await supabase
      .from('products')
      .select('id, store_id, name, price, unit, is_available, stock_quantity')
      .in('id', productIds);
    if (orderProductsError) {
      console.error('create order products lookup error:', orderProductsError);
      throw new Error(orderProductsError.message || 'Failed to load products');
    }
    const productById = new Map((orderProducts || []).map((p) => [p.id, p]));
    const optionGroupsByProduct = await fetchOptionGroupsForProducts(productIds);

    let subtotal = 0;
    const qtyByProduct = new Map();
    const pricedItems = [];
    for (const item of items) {
      const product = productById.get(item.product_id);
      if (!product || product.store_id !== store_id) {
        return res.status(400).json({
          error: 'Invalid item',
          details: 'One or more items are not available from this store. Please refresh your cart.',
        });
      }
      if (product.is_available === false) {
        return res.status(400).json({
          error: 'Item unavailable',
          details: `"${product.name}" is no longer available.`,
        });
      }

      const isKg = item.unit === 'kg';
      const rawQty = Number(item.quantity);
      const qty = isKg ? rawQty : Math.max(1, Math.floor(rawQty || 1));
      if (!Number.isFinite(rawQty) || rawQty <= 0) {
        return res.status(400).json({
          error: 'Invalid quantity',
          details: `Invalid quantity for "${product.name}".`,
        });
      }

      const groupsForProduct = optionGroupsByProduct[item.product_id] || [];
      const selectedOptionsInput = Array.isArray(item.selected_options)
        ? item.selected_options.filter((s) => s && String(s.group || '').trim() && String(s.option || '').trim())
        : [];
      let optionsAdjustment = 0;
      const selectedOptionsSnapshot = [];
      for (const sel of selectedOptionsInput) {
        const groupName = String(sel.group).trim();
        const optionName = String(sel.option).trim();
        const group = groupsForProduct.find((g) => g.name === groupName);
        const option = group?.options.find((o) => o.name === optionName && o.is_available !== false);
        if (!option) {
          return res.status(400).json({
            error: 'Invalid selection',
            details: `"${optionName}" is no longer available for "${product.name}". Please refresh your cart.`,
          });
        }
        const adj = applyPlatformMarkup(option.price_adjustment);
        optionsAdjustment += adj;
        selectedOptionsSnapshot.push({ group: groupName, option: optionName, price_adjustment: adj });
      }

      const unitPrice = Math.round((applyPlatformMarkup(product.price) + optionsAdjustment) * 100) / 100;
      const lineTotal = Math.round(unitPrice * qty * 100) / 100;
      subtotal = Math.round((subtotal + lineTotal) * 100) / 100;

      if (!isKg) {
        qtyByProduct.set(item.product_id, (qtyByProduct.get(item.product_id) || 0) + qty);
      }

      pricedItems.push({
        product_id: item.product_id,
        product_name: product.name,
        product_price: unitPrice,
        quantity: isKg ? 1 : qty,
        unit: isKg ? 'kg' : 'item',
        weight_kg: isKg ? qty : null,
        subtotal: lineTotal,
        selected_options: selectedOptionsSnapshot.length > 0 ? selectedOptionsSnapshot : null,
      });
    }

    // Stock is checked against combined quantity across all cart lines for
    // the same product (e.g. two lines of the same item with different
    // option picks), not per-line — matches how stock is decremented below.
    for (const [productId, totalQty] of qtyByProduct.entries()) {
      const product = productById.get(productId);
      if (product?.stock_quantity != null && totalQty > product.stock_quantity) {
        return res.status(400).json({
          error: 'Insufficient stock',
          details: `Only ${product.stock_quantity} of "${product.name}" left in stock.`,
        });
      }
    }
    // -------------------------------------------------------------------------

    const distanceKm = haversineKm(
      pickup.latitude, pickup.longitude,
      defAddr.latitude, defAddr.longitude,
    );

    // The store list already hides stores out of range; this stops an order
    // reaching one anyway (address changed after opening the store, a shared
    // store link). Unrestricted-browsing accounts see every store, so they
    // can order from any of them, same as the listing.
    const radiusKm = storeDeliveryRadiusKm(pickup);
    if (Number.isFinite(distanceKm) && distanceKm > radiusKm) {
      const { data: browsingProfile } = await supabase
        .from('user_profiles')
        .select('unrestricted_browsing')
        .eq('id', req.userId)
        .maybeSingle();
      if (!browsingProfile?.unrestricted_browsing) {
        return res.status(400).json({
          error: 'Out of delivery range',
          details: `${store.store_name || 'This store'} delivers up to ${radiusKm} km away. Your delivery address is ${Math.round(distanceKm * 10) / 10} km away.`,
        });
      }
    }

    // The partner store's order in a grouped checkout only adds the extra-stop fee.
    const deliveryFee = group?.extraStop ? extraStopFeeUsd() : calculateDeliveryFee(distanceKm);
    const tax = 0;

    // Discount code — re-validated here (not just trusted from an earlier
    // /discount-codes/apply preview call) so it can't be redeemed twice by
    // previewing once and submitting multiple orders.
    let discountResult = null;
    if (!group?.extraStop && discount_code && String(discount_code).trim()) {
      discountResult = await validateDiscountCode({
        code: discount_code,
        customerId: req.userId,
        deliveryFee,
      });
      if (!discountResult.valid) {
        return res.status(400).json({ error: discountResult.error });
      }
    }
    const discountAmount = discountResult?.discountAmount || 0;
    const customerDeliveryFee = Math.round((deliveryFee - discountAmount) * 100) / 100;
    const dotDeliverySubsidy = discountAmount;
    const totalAmount = Math.round((subtotal + customerDeliveryFee + tax) * 100) / 100;

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({
        error: 'Invalid total',
        details: 'Order total must be greater than 0',
      });
    }

    // Wallet payment: confirm the balance covers this order BEFORE claiming a
    // discount code slot or creating anything else — an order that can't be
    // paid for shouldn't have any side effects. The wallet is spend-only (no
    // partial/split payment): it either covers the whole order or it doesn't.
    if (payment_method === 'wallet' && !group?.deferWallet) {
      const currentBalance = await getWalletBalance(req.userId, 'customer');
      if (currentBalance < totalAmount) {
        return res.status(400).json({
          error: 'Insufficient wallet balance',
          details: `Your wallet balance is $${currentBalance.toFixed(2)}, which doesn't cover this $${totalAmount.toFixed(2)} order.`,
        });
      }
    }

    // Atomically claim the redemption slot BEFORE creating the order (order_id
    // is attached right after) — this is what actually closes the race the
    // preview-only validateDiscountCode() call above can't: two concurrent
    // checkouts with the same code near its limit will serialize here, and
    // whichever loses gets a clean "no longer valid" instead of both getting
    // the discount applied to their total while only one redemption sticks.
    let discountRedemptionId = null;
    if (discountResult?.valid) {
      const { data: redemption, error: redeemError } = await supabase.rpc('redeem_discount_code', {
        p_code_id: discountResult.codeRow.id,
        p_customer_id: req.userId,
        p_order_id: null,
        p_discount_amount: discountAmount,
      });
      if (redeemError) {
        console.error('discount code atomic redemption error:', redeemError);
        return res.status(400).json({
          error: 'This discount code just became unavailable — remove it and try again.',
        });
      }
      discountRedemptionId = Array.isArray(redemption) ? redemption[0]?.id : redemption?.id;
    }

    // Online checkout (Pesepay or Smile Cash) creates the order awaiting
    // payment. The client then opens whichever hosted page the active gateway
    // returns. Wallet orders are paid in this same request, below.
    // Cash orders skip online payment: the store sees them at once
    // (payment_status stays pending until DOT has the cash).
    let paymentStatus = 'pending';
    const orderStatus = isCash ? 'pending' : 'awaiting_payment';
    const cashSplit = isCash ? computeSubtotalSplit(subtotal) : null;

    // Generate simple order_number
    const orderNumber = `DOT-${Date.now().toString(36).toUpperCase()}`;
    const deliveryCode = String(crypto.randomInt(0, 10000)).padStart(4, '0');

    // Create order + items in a single transaction
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        delivery_code: deliveryCode,
        customer_id: req.userId,
        store_id,
        group_id: group?.groupId || null,
        status: orderStatus,
        subtotal: subtotal,
        // Full rider-facing delivery fee. Promo codes must never mutate this.
        delivery_fee: deliveryFee,
        // Customer-facing charge after DOT funds the promo-code reduction.
        customer_delivery_fee: customerDeliveryFee,
        dot_delivery_subsidy: dotDeliverySubsidy,
        tax,
        total_amount: totalAmount,
        payment_method,
        payment_status: paymentStatus,
        pickup_address: `${pickup.address_line1}, ${pickup.city}`,
        pickup_latitude: pickup.latitude,
        pickup_longitude: pickup.longitude,
        ...branchFields,
        delivery_address: deliveryAddress,
        delivery_latitude: defAddr.latitude,
        delivery_longitude: defAddr.longitude,
        delivery_notes,
        discount_code: discountResult?.codeRow?.code || null,
        discount_amount: discountAmount,
        discount_scope: discountResult ? 'delivery_fee' : null,
        ...(cashSplit
          ? {
              platform_commission_amount: cashSplit.platformCommission,
              merchant_earnings_amount: cashSplit.merchantEarnings,
            }
          : {}),
      })
      .select('*')
      .single();

    if (orderError) {
      console.error('create order insert order error:', orderError);
      if (discountRedemptionId) {
        // Free the redemption slot we atomically claimed above — the order
        // never happened, so this customer's use of the code shouldn't count.
        await supabase.from('discount_code_redemptions').delete().eq('id', discountRedemptionId);
      }
      throw new Error(orderError.message || 'Failed to create order');
    }

    if (discountRedemptionId) {
      const { error: redemptionLinkError } = await supabase
        .from('discount_code_redemptions')
        .update({ order_id: order.id })
        .eq('id', discountRedemptionId);
      if (redemptionLinkError) {
        console.error('discount code redemption order-link error:', redemptionLinkError);
      }
    }

    const orderItemsPayload = pricedItems.map((item) => ({ ...item, order_id: order.id }));

    const { error: itemsError } = await supabase
      .from('order_items')
      .insert(orderItemsPayload);

    if (itemsError) {
      console.error('create order insert items error:', itemsError);
      throw new Error(itemsError.message || 'Failed to create order items');
    }

    // The partner store's order in a grouped checkout sends no customer push.
    if (!group?.extraStop) try {
      await notifyCustomerOrderPlaced(supabase, {
        customerId: req.userId,
        orderId: order.id,
        orderNumber: order.order_number,
        storeName: store.store_name,
        // Wallet orders are already paid by the time this fires (finalized
        // below) — no "complete payment" prompt makes sense for them.
        awaitingPayment: orderStatus === 'awaiting_payment' && payment_method !== 'wallet',
        paymentMethod: payment_method || null,
        totalAmount: totalAmount || null,
      });
    } catch (notifyErr) {
      console.error('notifyCustomerOrderPlaced failed (non-fatal):', notifyErr);
    }

    // Notify the merchant that a new order has arrived
    if (store.merchant_id) {
      try {
        const itemCount = items.length;
        await insertUserNotification(supabase, {
          userId: store.merchant_id,
          title: 'New order received',
          message: [itemCount === 1 ? 'Order {number} — 1 item — ${amount}' : 'Order {number} — {count} items — ${amount}', { number: orderNumber, count: itemCount, amount: storeOrderAmount(order.subtotal ?? subtotal).toFixed(2) }],
          type: 'order',
          referenceId: order.id,
          audience: 'merchant',
          data: { orderId: order.id, orderNumber },
        });
      } catch (merchantNotifyErr) {
        console.error('merchant order notification failed (non-fatal):', merchantNotifyErr);
      }
    }

    // Inventory: decrement stock for tracked products (stock_quantity set).
    // At 0 the product auto-disables; the merchant is alerted at ≤5 and at 0.
    // Quantities were already checked against stock above — this just applies
    // the decrement (still clamped to 0 defensively in case a concurrent
    // order for the same last-in-stock item landed in between).
    try {
      const LOW_STOCK_THRESHOLD = 5;
      for (const [productId, qty] of qtyByProduct.entries()) {
        const product = productById.get(productId);
        if (product?.stock_quantity == null) continue;
        const newQty = Math.max(0, Number(product.stock_quantity) - qty);
        const upd = { stock_quantity: newQty };
        if (newQty === 0) upd.is_available = false;
        await supabase.from('products').update(upd).eq('id', productId);
        if (store.merchant_id && (newQty === 0 || newQty <= LOW_STOCK_THRESHOLD)) {
          await notifyMerchantStockLevel(supabase, {
            merchantId: store.merchant_id,
            productId,
            productName: product.name,
            stockQuantity: newQty,
            outOfStock: newQty === 0,
          });
        }
      }
    } catch (stockErr) {
      // Non-fatal: order stands even if stock tracking fails (e.g. column not migrated yet)
      console.warn('stock decrement failed (non-fatal):', stockErr?.message);
    }

    // Wallet payment: debit the balance and finalize the order right here —
    // this is the LAST step (after items/notifications/stock all succeeded),
    // not the first, mirroring how a Pesepay charge only finalizes the order
    // once its own success is confirmed. Reuses the exact same
    // finalizeOrderPaymentFromPesepay logic the Pesepay webhook uses, so
    // merchant earnings/commission and the merchant notification are
    // identical regardless of payment method — the only difference is what
    // triggers the finalize (a webhook vs. this synchronous debit).
    // Cash: alert the DOT team to pay the store (a grouped checkout sends one
    // alert for both stores, from createOrderGroup).
    if (isCash && !group) {
      alertDotTeamNewOrder(supabase, {
        orderId: order.id,
        orderNumber: order.order_number,
        storeName: store.store_name,
        totalAmount: storeOrderAmount(order.subtotal ?? subtotal),
      }).catch((err) => console.warn('[TeamOrderAlert] will retry:', err?.message));
    }

    let finalOrder = order;
    if (payment_method === 'wallet' && !group?.deferWallet) {
      try {
        const prevBalance = await getWalletBalance(req.userId, 'customer');
        if (prevBalance < totalAmount) {
          // Balance moved between the earlier check and now (e.g. a
          // concurrent order) — fail cleanly rather than go negative.
          throw new Error('Insufficient wallet balance');
        }
        const newBalance = Math.round((prevBalance - totalAmount) * 100) / 100;

        const { error: debitError } = await supabase.from('wallet_transactions').insert({
          user_id: req.userId,
          user_type: 'customer',
          transaction_type: 'payment',
          amount: -totalAmount,
          balance_after: newBalance,
          description: `Order payment: ${order.order_number}`,
          reference_id: order.id,
          status: 'completed',
        });
        if (debitError) throw new Error(debitError.message || 'Failed to debit wallet');

        const { data: walletPayment, error: walletPaymentError } = await supabase
          .from('payments')
          .insert({
            order_id: order.id,
            customer_id: req.userId,
            amount: totalAmount,
            currency: 'USD',
            payment_method: 'wallet',
            payment_provider: 'DOT Wallet',
            transaction_id: `WALLET-${order.id}`,
            status: 'completed',
          })
          .select('*')
          .single();
        if (walletPaymentError) throw new Error(walletPaymentError.message || 'Failed to record wallet payment');

        const finalizeResult = await finalizeOrderPaymentFromPesepay({
          payment: walletPayment,
          paymentStatus: 'completed',
          transaction: null,
        });
        if (finalizeResult?.order) finalOrder = finalizeResult.order;
      } catch (walletPayErr) {
        console.error('wallet order payment error:', walletPayErr);
        // The order row exists but is stuck awaiting_payment/pending —
        // cancel it outright rather than leave the customer with a phantom
        // unpaid order, since wallet is meant to be instant and all-or-nothing.
        await supabase.from('orders').update({ status: 'cancelled', payment_status: 'failed' }).eq('id', order.id);
        return res.status(400).json({
          error: 'Wallet payment failed',
          details: walletPayErr.message || 'Please try again or choose Pesepay.',
        });
      }
    }

    return res.status(201).json({ order: finalOrder });
  } catch (error) {
    console.error('post /orders error:', error);
    return res.status(500).json({
      error: 'Failed to place order',
      details: error.message || 'Please try again later',
    });
  }
}

// GET /merchant/dashboard-stats — real-time KPIs, revenue by day, best products, categories (from DB)
app.get('/merchant/dashboard-stats', requireAuth, async (req, res) => {
  try {
    const stats = await getMerchantDashboardStats(req.userId);
    return res.json(stats);
  } catch (error) {
    console.error('get /merchant/dashboard-stats error:', error);
    return res.status(500).json({
      error: 'Failed to load dashboard stats',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /merchant/onboarding-status — check if merchant has fully completed setup
app.get('/merchant/onboarding-status', requireAuth, async (req, res) => {
  try {
    // Use admin client throughout so RLS never blocks these lookups
    const { data: merchant, error: merchantError } = await supabaseAdmin
      .from('merchants')
      .select('id, business_name, business_type, is_active, approval_status, rejected_reason, store_setup_requested_at')
      .eq('id', req.userId)
      .maybeSingle();

    if (merchantError) {
      console.error('merchant status merchant error:', merchantError);
      throw new Error(merchantError.message || 'Failed to load merchant');
    }

    const isMerchant = !!merchant;
    const rejectedReason = merchant?.rejected_reason || null;

    // At least one store row exists for this merchant
    let hasStore = false;
    if (isMerchant) {
      const { data: stores, error: storesError } = await supabaseAdmin
        .from('stores')
        .select('id, address_line1, city, latitude, longitude, is_active')
        .eq('merchant_id', req.userId)
        .limit(5);

      if (!storesError && Array.isArray(stores) && stores.length > 0) {
        hasStore = true;
      }
    }

    // Documents optional — if merchant + store exist, they're considered onboarded
    let hasRequiredDocuments = false;
    if (isMerchant) {
      try {
        const { data: docs, error: docsError } = await supabaseAdmin
          .from('merchant_documents')
          .select('document_type')
          .eq('merchant_id', req.userId);

        if (!docsError && Array.isArray(docs) && docs.length > 0) {
          const types = docs.map((d) => d.document_type);
          hasRequiredDocuments = types.includes('owner_id') && types.includes('proof_of_address');
        }
      } catch (docsErr) {
        console.log('[merchant/onboarding-status] Documents check skipped:', docsErr.message);
      }
    }

    const state = merchantOnboardingState({
      isMerchant,
      hasStore,
      approvalStatus: merchant?.approval_status,
      storeSetupRequestedAt: merchant?.store_setup_requested_at,
    });

    return res.json({
      isMerchant,
      hasStore,
      hasRequiredDocuments,
      ...state,
      rejectedReason,
    });
  } catch (error) {
    console.error('get /merchant/onboarding-status error:', error);
    return res.status(500).json({
      error: 'Failed to load merchant onboarding status',
      details: error.message || 'Please try again later',
    });
  }
});

// ── DOT team managing merchants' stores ─────────────────────────────────────
// See src/merchantControl.js. Staff sign in with /admin/auth/login + /verify
// (src/adminAuth.js), then use these with their staff session token.

/** Staff session token -> req.controller, if that account may manage stores. */
async function requireMerchantController(req, res, next) {
  try {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    const staff = token ? await staffForSessionToken(token) : null;
    if (!staff) {
      return res.status(401).json({ error: 'Unauthorized', details: 'Sign in with your DOT team account.' });
    }
    if (!isMerchantController(staff)) {
      return res.status(403).json({ error: 'Forbidden', details: 'This account cannot manage merchants’ stores.' });
    }
    req.controller = staff;
    return next();
  } catch (error) {
    console.error('merchant-control auth error:', error);
    return res.status(500).json({ error: 'Something went wrong' });
  }
}

// An acting token stays valid only while the store is still managed by DOT and
// the staff session that created it is live. Checked at most once a minute.
const actingCheckCache = new Map();
async function actingStillAllowed(decoded) {
  const key = `${decoded.sub}:${decoded.act_session}`;
  const cached = actingCheckCache.get(key);
  if (cached && cached.until > Date.now()) return cached.ok;
  const [{ data: merchant }, { data: session }] = await Promise.all([
    supabase.from('merchants').select('managed_by_dot').eq('id', decoded.sub).maybeSingle(),
    supabase.from('admin_sessions').select('revoked_at, expires_at, mfa_pending').eq('id', decoded.act_session).maybeSingle(),
  ]);
  const ok =
    !!merchant?.managed_by_dot &&
    !!session &&
    !session.revoked_at &&
    !session.mfa_pending &&
    new Date(session.expires_at).getTime() > Date.now();
  actingCheckCache.set(key, { ok, until: Date.now() + 60 * 1000 });
  return ok;
}

/** Store name, logo and how many orders are waiting, per managed merchant. */
async function managedStoresSummary() {
  const { data: merchants, error } = await supabase
    .from('merchants')
    .select('id, business_name, user_profiles ( full_name, phone )')
    .eq('managed_by_dot', true)
    .order('business_name', { ascending: true });
  if (error) throw error;
  const ids = (merchants || []).map((m) => m.id);
  if (!ids.length) return [];

  const { data: stores } = await supabase
    .from('stores')
    .select('id, merchant_id, store_name, logo, is_open')
    .in('merchant_id', ids);
  const storesByMerchant = new Map();
  (stores || []).forEach((s) => {
    if (!storesByMerchant.has(s.merchant_id)) storesByMerchant.set(s.merchant_id, []);
    storesByMerchant.get(s.merchant_id).push(s);
  });

  const storeIds = (stores || []).map((s) => s.id);
  const waiting = new Map();
  if (storeIds.length) {
    const { data: orders } = await supabase
      .from('orders')
      .select('id, store_id, created_at')
      .in('store_id', storeIds)
      .in('status', NEW_ORDER_STATUSES)
      .order('created_at', { ascending: false })
      .limit(500);
    (orders || []).forEach((o) => {
      const entry = waiting.get(o.store_id) || { count: 0, latest: null };
      entry.count += 1;
      if (!entry.latest) entry.latest = o.created_at;
      waiting.set(o.store_id, entry);
    });
  }

  return (merchants || []).map((m) => {
    const own = storesByMerchant.get(m.id) || [];
    const counts = own.map((s) => waiting.get(s.id)).filter(Boolean);
    return {
      merchantId: m.id,
      name: own[0]?.store_name || m.business_name || m.user_profiles?.full_name || 'Store',
      logoUrl: own[0]?.logo || null,
      isOpen: own.some((s) => s.is_open !== false),
      ownerName: m.user_profiles?.full_name || null,
      ownerPhone: m.user_profiles?.phone || null,
      newOrders: counts.reduce((sum, c) => sum + c.count, 0),
      latestNewOrderAt: counts.map((c) => c.latest).sort().pop() || null,
    };
  });
}

// GET /merchant-control/stores — the stores DOT manages, with waiting-order counts.
// The dashboard polls this to alert about stores that aren't on screen.
app.get('/merchant-control/stores', requireMerchantController, async (req, res) => {
  try {
    return res.json({
      controller: { email: req.controller.email, name: req.controller.full_name || req.controller.username },
      stores: await managedStoresSummary(),
    });
  } catch (error) {
    console.error('get /merchant-control/stores error:', error);
    return res.status(500).json({ error: 'Failed to load managed stores' });
  }
});

// POST /merchant-control/act-as { merchantId } — switch into a managed store.
// Returns the same { user, session } a merchant gets when they sign in.
app.post('/merchant-control/act-as', requireMerchantController, async (req, res) => {
  try {
    const merchantId = String(req.body?.merchantId || '');
    const { data: merchant } = await supabase
      .from('merchants')
      .select('id, managed_by_dot')
      .eq('id', merchantId)
      .maybeSingle();
    if (!merchant?.managed_by_dot) {
      return res.status(403).json({ error: 'Not a managed store', details: 'Tick “Managed by DOT” for this merchant first.' });
    }
    const profile = await findProfileById(merchantId);
    if (!profile) return res.status(404).json({ error: 'Merchant account not found' });
    if (profile.is_suspended) {
      return res.status(403).json({ error: 'This merchant account is frozen.' });
    }
    const accessToken = createSupabaseAccessToken({
      userId: profile.id,
      phone: profile.phone,
      email: profile.email || '',
      sessionId: crypto.randomUUID(),
      supabaseUrl: process.env.SUPABASE_URL,
      jwtSecret: process.env.SUPABASE_JWT_SECRET,
      expiresInSeconds: ACTING_TOKEN_TTL_SECONDS,
      extraClaims: { act_by: req.controller.id, act_session: req.controller.sessionId },
    });
    await logAdminAction({
      req,
      user: req.controller,
      action: 'merchant_control.act_as',
      detail: { merchant_id: merchantId },
    }).catch(() => {});
    return res.json({
      user: {
        id: profile.id,
        phone: profile.phone,
        email: profile.email || null,
        full_name: profile.full_name || null,
        role: 'merchant',
      },
      session: { access_token: accessToken, refresh_token: null, token_type: 'bearer', expires_in: ACTING_TOKEN_TTL_SECONDS },
      actingAs: req.controller.email,
    });
  } catch (error) {
    console.error('post /merchant-control/act-as error:', error);
    return res.status(500).json({ error: 'Failed to open the store' });
  }
});

// POST /merchant-control/merchants — the DOT team creates a store for an owner:
// the owner's merchant account and the store in one step, already approved and
// managed by DOT. Only DOT team accounts reach this (requireMerchantController);
// merchants never see it.
//
// The owner can sign in themselves later with their phone number: with the PIN
// set here, or by asking for an emailed code to set one (needs the email).
app.post('/merchant-control/merchants', requireMerchantController, async (req, res) => {
  let createdUserId = null;
  try {
    const body = req.body || {};
    const phone = normalizeE164(body.phone);
    const ownerName = String(body.ownerName || '').trim();
    // DOT-created stores default to the DOT inbox, so their sign-in codes come to the team.
    const email = String(body.email || '').trim().toLowerCase() || controllerEmails()[0] || null;
    const sharedDotEmail = !!email && controllerEmails().includes(email);
    const pin = body.pin ? String(body.pin) : null;

    if (!ownerName) return res.status(400).json({ error: 'Enter the owner’s name.' });
    if (!phone) {
      return res.status(400).json({ error: 'Enter the owner’s phone number with its country code, e.g. +263 77 123 4567.' });
    }
    const phoneProblem = zimbabweNumberProblem(phone);
    if (phoneProblem) return res.status(400).json({ error: phoneProblem });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'That email address looks incomplete.' });
    }
    if (pin) {
      const problem = pinProblem(pin);
      if (problem) return res.status(400).json({ error: problem });
    }
    for (const [field, label] of [
      ['businessName', 'business name'],
      ['businessType', 'business type'],
      ['storeName', 'store name'],
      ['address', 'store address'],
    ]) {
      if (!String(body[field] || '').trim()) return res.status(400).json({ error: `Enter the ${label}.` });
    }
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return res.status(400).json({ error: 'Pick the store’s location on the map.' });
    }
    // Check the branches before anything is made.
    for (const [index, branch] of (Array.isArray(body.branches) ? body.branches : []).entries()) {
      try {
        normalizeBranchInput(branch);
      } catch (branchError) {
        return res.status(400).json({ error: `Branch ${index + 1}: ${branchError.message}` });
      }
    }

    if ((await checkPhoneRegistered(phone)).registered) {
      return res.status(409).json({
        error: 'This phone number already has a DOT account.',
        details: 'Ask the owner to sign up as a merchant with it, or use a different number.',
      });
    }
    // The DOT inbox may be on many stores; any other email belongs to one account.
    if (email && !sharedDotEmail) {
      const { data: emailTaken } = await supabase.from('user_profiles').select('id').eq('email', email).limit(1);
      if (emailTaken?.length) return res.status(409).json({ error: 'This email address is already in use.' });
    }

    // 1. The owner's merchant account (no password: they sign in with a PIN).
    let authResult = await supabaseAdmin.auth.admin.createUser({ phone, phone_confirm: true });
    if (authResult.error?.code === 'phone_exists') {
      // Orphaned auth record with no profile: clear it and start fresh.
      const orphan = await findAuthUserByPhone(phone);
      if (orphan) await supabaseAdmin.auth.admin.deleteUser(orphan.id);
      authResult = await supabaseAdmin.auth.admin.createUser({ phone, phone_confirm: true });
    }
    if (authResult.error) throw authResult.error;
    createdUserId = authResult.data.user.id;

    await ensureUserProfile({ userId: createdUserId, email, phone, fullName: ownerName, role: 'merchant' });
    if (pin) await setAccountPin(createdUserId, pin);

    // 2. The store.
    const store = await upsertMerchantOnboarding({
      userId: createdUserId,
      businessName: String(body.businessName).trim(),
      businessType: String(body.businessType).trim(),
      storeName: String(body.storeName).trim(),
      ownerName,
      phone,
      email,
      address: String(body.address).trim(),
      address_line2: body.address_line2 || null,
      city: String(body.city || '').trim() || null,
      country: body.country || 'Zimbabwe',
      latitude,
      longitude,
      description: body.description || null,
      delivery_radius_km: body.deliveryRadiusKm != null ? Number(body.deliveryRadiusKm) : undefined,
      storeLogoBase64: body.storeLogoBase64 || null,
    });

    // 3. Approved and run by DOT from the start.
    await approveMerchant(createdUserId);
    const { error: managedError } = await supabase
      .from('merchants')
      .update({ managed_by_dot: true })
      .eq('id', createdUserId);
    if (managedError) throw managedError;

    // 4. Its other branches, if the team added any. The store is already made,
    // so a branch that fails is reported rather than undoing the store.
    let branchWarning = null;
    // Payout accounts stay with the merchant (see merchantControl.js), so none are taken here.
    const branchList = Array.isArray(body.branches)
      ? body.branches.slice(0, 50).map(({ payout_method_type, payout_provider, payout_provider_code, payout_account_number, payout_account_name, ...rest }) => rest)
      : [];
    if (branchList.length && store?.storeId) {
      if (body.mainBranchName) {
        await supabase.from('stores').update({ main_branch_name: String(body.mainBranchName).trim().slice(0, 60) || null }).eq('id', store.storeId);
      }
      try {
        await insertBranches(supabase, store.storeId, branchList);
      } catch (branchError) {
        branchWarning = `The store was created, but its branches were not saved: ${branchError.message}. Add them under Branches in the store.`;
      }
    }

    await logAdminAction({
      req,
      user: req.controller,
      action: 'merchant_control.store_created',
      detail: { merchant_id: createdUserId, store_name: body.storeName, phone, branches: branchList.length },
    }).catch(() => {});

    return res.status(201).json({ success: true, merchantId: createdUserId, storeId: store?.storeId || null, branchWarning });
  } catch (error) {
    console.error('post /merchant-control/merchants error:', error);
    // Don't leave a half-made account behind (no store yet means nobody uses it).
    if (createdUserId) {
      const { data: madeStore } = await supabase.from('stores').select('id').eq('merchant_id', createdUserId).maybeSingle();
      if (!madeStore) {
        await supabase.from('merchants').delete().eq('id', createdUserId);
        await supabase.from('user_profiles').delete().eq('id', createdUserId);
        await supabaseAdmin.auth.admin.deleteUser(createdUserId).catch(() => {});
      }
    }
    return res.status(400).json({ error: 'Could not create the store', details: error.message || 'Please try again.' });
  }
});

// PATCH /admin/merchants/:id/managed { managed } — admin dashboard: tick or
// untick "Managed by DOT". Unticking ends DOT's access within a minute.
app.patch('/admin/merchants/:id/managed', requireAdmin, async (req, res) => {
  try {
    const managed = req.body?.managed === true;
    const { data, error } = await supabase
      .from('merchants')
      .update({ managed_by_dot: managed })
      .eq('id', req.params.id)
      .select('id, managed_by_dot')
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Merchant not found' });
    actingCheckCache.clear();
    return res.json({ success: true, managed_by_dot: data.managed_by_dot });
  } catch (error) {
    console.error('patch /admin/merchants/:id/managed error:', error);
    return res.status(500).json({ error: 'Failed to update merchant' });
  }
});

// POST /merchant/request-store-setup { note? } — skip onboarding and let the
// DOT team set the store up (admin dashboard: Merchants -> Set up store).
app.post('/merchant/request-store-setup', requireAuth, async (req, res) => {
  try {
    const note = String(req.body?.note || '').trim().slice(0, STORE_SETUP_NOTE_MAX) || null;
    const { data: merchant, error: lookupError } = await supabaseAdmin
      .from('merchants')
      .select('id, store_setup_requested_at')
      .eq('id', req.userId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!merchant) {
      return res.status(404).json({ error: 'No merchant account found', details: 'Sign up as a merchant first.' });
    }
    const { error: updateError } = await supabaseAdmin
      .from('merchants')
      .update({
        // Keep the first request time, so the team sees how long they've waited.
        store_setup_requested_at: merchant.store_setup_requested_at || new Date().toISOString(),
        store_setup_note: note,
      })
      .eq('id', req.userId);
    if (updateError) throw updateError;
    return res.json({ success: true });
  } catch (error) {
    console.error('post /merchant/request-store-setup error:', error);
    return res.status(500).json({ error: 'Failed to send your request', details: 'Please try again.' });
  }
});

// GET /courier/map — stores with coordinates + active courier positions for the live map
app.get('/courier/map', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: courier, error: courierError } = await supabase
      .from('couriers')
      .select('verification_status, is_verified')
      .eq('id', req.userId)
      .maybeSingle();
    if (courierError) throw courierError;
    const canViewMap = courier?.verification_status === 'approved' || courier?.is_verified === true;
    if (!canViewMap) {
      return res.status(403).json({
        error: 'Courier approval required',
        details: 'Your courier account must be approved before you can view the live map.',
      });
    }

    const [storesResult, couriersResult] = await Promise.all([
      supabase
        .from('stores')
        .select('id, store_name, logo, city, latitude, longitude, is_open, is_active')
        .eq('is_active', true)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null),
      supabase
        .from('orders')
        .select('id, courier_latitude, courier_longitude, courier_location_updated_at')
        .in('status', COURIER_ACTIVE_STATUSES)
        .not('courier_latitude', 'is', null)
        .not('courier_longitude', 'is', null),
    ]);

    return res.json({
      stores: storesResult.data || [],
      couriers: (couriersResult.data || []).map((o) => ({
        id: o.id,
        latitude: o.courier_latitude,
        longitude: o.courier_longitude,
        updatedAt: o.courier_location_updated_at,
      })),
    });
  } catch (error) {
    console.error('get /courier/map error:', error);
    return res.status(500).json({ error: 'Failed to load map data', details: error.message });
  }
});

// GET /courier/onboarding-status — check if courier profile is fully set up and verified
app.get('/courier/onboarding-status', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data: courier, error: courierError } = await supabase
      .from('couriers')
      .select(
        'id, city, national_id, date_of_birth, drivers_license_number, verification_status, is_verified, rejected_reason',
      )
      .eq('id', req.userId)
      .maybeSingle();

    if (courierError) {
      console.error('courier status courier error:', courierError);
      throw new Error(courierError.message || 'Failed to load courier');
    }

    // Consider profile step complete as soon as a courier row exists.
    // Field-level validation (national_id, dob, city) is enforced at save time.
    const hasProfile = !!courier;

    let hasVehicle = false;
    if (courier) {
      const { data: vehicles, error: vehiclesError } = await supabase
        .from('courier_vehicles')
        .select('id')
        .eq('courier_id', req.userId)
        .eq('is_active', true)
        .limit(1);

      if (vehiclesError) {
        console.error('courier status vehicles error:', vehiclesError);
        throw new Error(vehiclesError.message || 'Failed to load courier vehicles');
      }

      hasVehicle = Array.isArray(vehicles) && vehicles.length > 0;
    }

    const hasDriverLicense =
      !!courier &&
      !!courier.drivers_license_number;

    const payoutsEnabled = await courierPayoutsEnabled(req.userId);

    const REQUIRED_COURIER_DOCUMENTS = ['profile_photo', 'national_id', 'vehicle_photo', 'vehicle_registration', 'id_drivers_license'];
    let uploadedDocumentTypes = [];
    if (courier) {
      const { data: documents, error: documentsError } = await supabase
        .from('courier_documents')
        .select('document_type')
        .eq('courier_id', req.userId);
      if (documentsError) {
        console.error('courier status documents error:', documentsError);
        throw new Error(documentsError.message || 'Failed to load courier documents');
      }
      uploadedDocumentTypes = (documents || []).map((doc) => String(doc.document_type || '').trim().toLowerCase());
    }

    if (courier) {
      const { data: vehicleFiles } = await supabase
        .from('courier_vehicles')
        .select('vehicle_photo_url, registration_certificate_url')
        .eq('courier_id', req.userId)
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1);
      const savedFiles = [
        ['vehicle_photo', vehicleFiles?.[0]?.vehicle_photo_url],
        ['vehicle_registration', vehicleFiles?.[0]?.registration_certificate_url],
      ];
      for (const [documentType, documentUrl] of savedFiles) {
        if (!documentUrl || uploadedDocumentTypes.includes(documentType)) continue;
        try {
          await saveCourierDocument({ userId: req.userId, documentType, documentUrl });
        } catch (docError) {
          console.error('courier status document backfill error:', docError);
        }
        uploadedDocumentTypes.push(documentType);
      }
    }

    const missingDocuments = REQUIRED_COURIER_DOCUMENTS.filter((type) => !uploadedDocumentTypes.includes(type));
    const hasRequiredDocuments = missingDocuments.length === 0;

    let hasPayoutMethod = !payoutsEnabled ? true : false;
    if (courier && payoutsEnabled) {
      const { data: payoutMethods, error: payoutError } = await supabase
        .from('courier_payout_methods')
        .select('id')
        .eq('courier_id', req.userId)
        .limit(1);

      if (payoutError) {
        console.error('courier status payout error:', payoutError);
        throw new Error(payoutError.message || 'Failed to load payout methods');
      }

      hasPayoutMethod = Array.isArray(payoutMethods) && payoutMethods.length > 0;
    }

    const verificationStatus = courier?.verification_status || 'pending';
    const onboardingComplete =
      hasProfile && hasVehicle && hasDriverLicense && hasPayoutMethod && hasRequiredDocuments;
    const isApproved = verificationStatus === 'approved' || courier?.is_verified === true;
    const isRejected = verificationStatus === 'rejected';
    const rejectedReason = courier?.rejected_reason || null;

    return res.json({
      hasProfile,
      hasVehicle,
      hasDriverLicense,
      hasPayoutMethod,
      payoutsEnabled,
      hasRequiredDocuments,
      missingDocuments,
      verificationStatus,
      onboardingComplete,
      isApproved,
      isVerified: isApproved,
      isRejected,
      rejectedReason,
    });
  } catch (error) {
    console.error('get /courier/onboarding-status error:', error);
    return res.status(500).json({
      error: 'Failed to load courier onboarding status',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /courier/settings — current courier app settings
app.get('/courier/settings', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data, error } = await supabase
      .from('courier_settings')
      .select(
        'language, dark_mode, push_notifications, sound, vibration, preferred_map_app, auto_open_maps',
      )
      .eq('courier_id', req.userId)
      .maybeSingle();

    if (error) {
      console.error('get /courier/settings error:', error);
      throw new Error(error.message || 'Failed to load courier settings');
    }

    const settings = data || {};

    return res.json({
      language: settings.language || 'en',
      dark_mode: settings.dark_mode ?? false,
      push_notifications: settings.push_notifications ?? true,
      sound: settings.sound ?? true,
      vibration: settings.vibration ?? true,
      preferred_map_app: settings.preferred_map_app || 'default',
      auto_open_maps: settings.auto_open_maps ?? false,
    });
  } catch (error) {
    console.error('get /courier/settings error:', error);
    return res.status(500).json({
      error: 'Failed to load courier settings',
      details: error.message || 'Please try again later',
    });
  }
});

// PUT /courier/settings — update courier app settings
app.put('/courier/settings', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const {
      language,
      dark_mode,
      push_notifications,
      sound,
      vibration,
      preferred_map_app,
      auto_open_maps,
    } = req.body || {};

    const payload = {
      courier_id: req.userId,
    };

    if (language !== undefined) payload.language = language || 'en';
    if (dark_mode !== undefined) payload.dark_mode = !!dark_mode;
    if (push_notifications !== undefined) payload.push_notifications = !!push_notifications;
    if (sound !== undefined) payload.sound = !!sound;
    if (vibration !== undefined) payload.vibration = !!vibration;
    if (preferred_map_app !== undefined)
      payload.preferred_map_app = preferred_map_app || 'default';
    if (auto_open_maps !== undefined) payload.auto_open_maps = !!auto_open_maps;

    const { data, error } = await supabase
      .from('courier_settings')
      .upsert(payload, { onConflict: 'courier_id' })
      .select(
        'language, dark_mode, push_notifications, sound, vibration, preferred_map_app, auto_open_maps',
      )
      .maybeSingle();

    if (error) {
      console.error('put /courier/settings error:', error);
      throw new Error(error.message || 'Failed to save courier settings');
    }

    const settings = data || {};

    return res.json({
      language: settings.language || 'en',
      dark_mode: settings.dark_mode ?? false,
      push_notifications: settings.push_notifications ?? true,
      sound: settings.sound ?? true,
      vibration: settings.vibration ?? true,
      preferred_map_app: settings.preferred_map_app || 'default',
      auto_open_maps: settings.auto_open_maps ?? false,
    });
  } catch (error) {
    console.error('put /courier/settings error:', error);
    return res.status(500).json({
      error: 'Failed to save courier settings',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /courier/performance — summary metrics for current courier
// Query: ?period=day|week|month (default: day)
app.get('/courier/performance', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const courierId = req.userId;
    const periodParam = String(req.query.period || 'day').toLowerCase();
    const allowedPeriods = ['day', 'week', 'month'];
    const period = allowedPeriods.includes(periodParam) ? periodParam : 'day';

    const [
      { data: courierRow, error: courierError },
      { data: completedOrders, error: ordersError },
      { data: earningsRows, error: earningsError },
    ] = await Promise.all([
      supabase
        .from('couriers')
        .select('total_deliveries, total_earnings, created_at')
        .eq('id', courierId)
        .maybeSingle(),
      supabase
        .from('orders')
        .select('id, total_amount, created_at')
        .eq('courier_id', courierId)
        .eq('status', 'delivered'),
      supabase
        .from('wallet_transactions')
        .select('amount, created_at')
        .eq('user_id', courierId)
        .eq('user_type', 'courier')
        .eq('transaction_type', 'earnings'),
    ]);

    if (courierError) {
      console.error('courier performance courier error:', courierError);
      throw new Error(courierError.message || 'Failed to load courier');
    }
    if (ordersError) {
      console.error('courier performance orders error:', ordersError);
      throw new Error(ordersError.message || 'Failed to load orders');
    }
    if (earningsError) {
      console.error('courier performance earnings error:', earningsError);
      throw new Error(earningsError.message || 'Failed to load earnings');
    }

    const totalDeliveries = courierRow?.total_deliveries ?? (completedOrders?.length || 0);
    const totalEarnings = Number(
      courierRow?.total_earnings ??
        (earningsRows || []).reduce((sum, r) => sum + Number(r.amount || 0), 0),
    );

    // Date range based on period
    const now = new Date();
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);

    if (period === 'week') {
      start.setDate(start.getDate() - 6); // last 7 days including today
    } else if (period === 'month') {
      start.setDate(start.getDate() - 29); // last 30 days including today
    }

    const startIso = start.toISOString();
    const end = new Date(now);
    end.setUTCHours(23, 59, 59, 999);
    const endIso = end.toISOString();

    const { data: periodOrders, error: periodOrdersError } = await supabase
      .from('orders')
      .select('id, total_amount, created_at')
      .eq('courier_id', courierId)
      .eq('status', 'delivered')
      .gte('created_at', startIso)
      .lte('created_at', endIso);

    if (periodOrdersError) {
      console.error('courier performance period orders error:', periodOrdersError);
      throw new Error(periodOrdersError.message || 'Failed to load period orders');
    }

    const periodOrdersCount = periodOrders?.length || 0;
    const periodEarnings = (periodOrders || []).reduce(
      (sum, o) => sum + Number(o.total_amount || 0),
      0,
    );

    const response = {
      period,
      periodEarnings,
      periodOrdersCount,
      totalDeliveries,
      totalEarnings,
      currency: 'USD',
      // Placeholders for now; can be enhanced later with real distance/fees
      mileageKm: null,
      perKmRate: null,
      receivedFares: periodEarnings,
      serviceFeesAndTaxes: 0,
      generatedAt: new Date().toISOString(),
      range: {
        start: startIso,
        end: endIso,
      },
    };

    return res.json(response);
  } catch (error) {
    console.error('get /courier/performance error:', error);
    return res.status(500).json({
      error: 'Failed to load courier performance',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/wallet-balance-24h — earnings from jobs/orders in the last
// 24 hours. Balances shown in the app reset on this rolling window since
// distributions are run daily.
app.get('/users/me/wallet-balance-24h', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const requestedRole = req.query.role ? String(req.query.role).toLowerCase() : null;
    const validRoles = ['customer', 'merchant', 'courier'];
    if (!requestedRole || !validRoles.includes(requestedRole)) {
      return res.status(400).json({
        error: 'Invalid role',
        details: `role is required and must be one of: ${validRoles.join(', ')} — a dual-role account's balances are kept separate.`,
      });
    }
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('amount, transaction_type')
      .eq('user_id', req.userId)
      .eq('user_type', requestedRole)
      .gte('created_at', since);
    if (error) throw new Error(error.message || 'Failed to load wallet ledger');

    const balance = (data || [])
      .filter((t) => Number(t.amount) > 0 && String(t.transaction_type || '') !== 'withdrawal')
      .reduce((sum, t) => sum + Number(t.amount), 0);

    return res.json({ balance: Math.round(balance * 100) / 100, windowHours: 24 });
  } catch (error) {
    console.error('get /users/me/wallet-balance-24h error:', error);
    return res.status(500).json({
      error: 'Failed to load balance',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /wallet/withdraw — merchant/courier requests a payout of their in-app
// wallet balance. The amount is debited immediately (so it can't be spent
// twice while the request sits pending). It appears on the dashboard's
// Withdrawals page, where an admin or accountant pays it to the user's account.
app.post('/wallet/withdraw', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { amount, role } = req.body || {};
    const branchId = role === 'merchant' && req.body?.branchId ? String(req.body.branchId) : null;
    const validRoles = ['merchant', 'courier'];
    const requestedRole = validRoles.includes(role) ? role : null;
    if (!requestedRole) {
      // Customer wallet balance is spend-only (top-ups and refunds alike) —
      // it funds orders in the app, never cash. Merchant/courier balances
      // are real earnings and stay withdrawable.
      if (role === 'customer') {
        return res.status(400).json({
          error: 'Not withdrawable',
          details: 'Wallet balance can only be spent on orders in the app, not withdrawn as cash.',
        });
      }
      return res.status(400).json({ error: 'Invalid role', details: `role must be one of: ${validRoles.join(', ')}` });
    }
    const amt = Math.round(Number(amount) * 100) / 100;
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    }
    if (amt < MIN_WITHDRAWAL_USD) {
      return res.status(400).json({
        error: 'Below minimum',
        details: `The minimum withdrawal is $${MIN_WITHDRAWAL_USD.toFixed(2)}.`,
      });
    }
    if (requestedRole === 'courier' && !(await courierPayoutsEnabled(req.userId))) {
      return res.status(403).json({
        error: 'Payouts are off',
        details: NO_DESTINATION_DETAILS.paid_by_dot,
      });
    }

    // Staff can only pay a request that says where the money goes.
    const destination = await payoutDestinationFor(supabase, req.userId, requestedRole, branchId);
    if (!destination || destination.kind === 'blocked') {
      return res.status(400).json({
        error: 'No payout account',
        details: NO_DESTINATION_DETAILS[destination?.reason] || NO_DESTINATION_DETAILS.no_payout_method,
      });
    }

    const { data: pendingExisting } = await supabase
      .from('withdrawal_requests')
      .select('id')
      .eq('user_id', req.userId)
      .eq('status', 'pending')
      .maybeSingle();
    if (pendingExisting) {
      return res.status(409).json({
        error: 'Withdrawal already pending',
        details: 'You already have a withdrawal request being reviewed.',
      });
    }

    const currentBalance = await getWalletBalance(req.userId, requestedRole);
    if (amt > currentBalance) {
      return res.status(400).json({
        error: 'Insufficient balance',
        details: `Your wallet balance is $${currentBalance.toFixed(2)}.`,
      });
    }

    const { data: request, error: requestError } = await supabase
      .from('withdrawal_requests')
      .insert({ user_id: req.userId, role: requestedRole, amount: amt, status: 'pending', ...(branchId ? { branch_id: branchId } : {}) })
      .select('*')
      .single();
    if (requestError) throw new Error(requestError.message || 'Failed to create withdrawal request');

    const newBalance = Math.round((currentBalance - amt) * 100) / 100;
    const { error: debitError } = await supabase.from('wallet_transactions').insert({
      user_id: req.userId,
      user_type: requestedRole,
      transaction_type: 'withdrawal',
      amount: -amt,
      balance_after: newBalance,
      description: 'Withdrawal requested',
      reference_id: request.id,
      status: 'pending',
    });
    if (debitError) {
      // Roll back the request so the user isn't left with a phantom pending
      // withdrawal that never actually reserved any funds.
      await supabase.from('withdrawal_requests').delete().eq('id', request.id);
      throw new Error(debitError.message || 'Failed to debit wallet');
    }

    return res.status(201).json({ request });
  } catch (error) {
    console.error('post /wallet/withdraw error:', error);
    return res.status(500).json({
      error: 'Failed to request withdrawal',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /wallet/withdrawals — current user's own withdrawal request history
app.get('/wallet/withdrawals', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data, error } = await supabase
      .from('withdrawal_requests')
      .select('*')
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message || 'Failed to load withdrawal requests');
    return res.json({ requests: data || [] });
  } catch (error) {
    console.error('get /wallet/withdrawals error:', error);
    return res.status(500).json({
      error: 'Failed to load withdrawal requests',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/notifications — notifications for current user (filter by ?role=customer|merchant|courier)
app.get('/users/me/notifications', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const requestedRole = req.query.role ? String(req.query.role).toLowerCase() : null;

    // Validate role if provided
    const validRoles = ['customer', 'merchant', 'courier'];
    if (requestedRole && !validRoles.includes(requestedRole)) {
      return res.status(400).json({
        error: 'Invalid role',
        details: `Role must be one of: ${validRoles.join(', ')}`
      });
    }

    let query = supabase
      .from('notifications')
      .select('id, title, message, type, reference_id, is_read, created_at, data')
      .eq('user_id', req.userId);

    // Audience lives inside the data jsonb (set by insertUserNotification).
    // Only this role's rows and explicit all-role broadcasts are returned.
    // Untagged legacy rows are intentionally excluded to prevent role leakage.
    if (requestedRole) {
      query = query.or(
        `data->>audience.eq.${requestedRole},data->>audience.eq.all`,
      );
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('get notifications error:', error);
      throw new Error(error.message || 'Failed to load notifications');
    }

    return res.json({ notifications: data || [] });
  } catch (error) {
    console.error('get /users/me/notifications error:', error);
    return res.status(500).json({
      error: 'Failed to load notifications',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/notifications — create a notification for the current user
app.post('/users/me/notifications', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { title, message, type = 'system', referenceId } = req.body || {};

    if (!title || !message) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'title and message are required',
      });
    }

    const allowedTypes = ['order', 'delivery', 'payment', 'system', 'promotion'];
    if (!allowedTypes.includes(type)) {
      return res.status(400).json({
        error: 'Invalid notification type',
        details: `type must be one of: ${allowedTypes.join(', ')}`,
      });
    }

    const insert = {
      user_id: req.userId,
      title: String(title).trim(),
      message: String(message).trim(),
      type,
      reference_id: referenceId || null,
    };

    const { data, error } = await supabase
      .from('notifications')
      .insert(insert)
      .select('id, title, message, type, reference_id, is_read, created_at')
      .single();

    if (error) {
      console.error('create notification error:', error);
      throw new Error(error.message || 'Failed to create notification');
    }

    return res.status(201).json(data);
  } catch (error) {
    console.error('post /users/me/notifications error:', error);
    return res.status(500).json({
      error: 'Failed to create notification',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/notifications/:id/read — mark a single notification as read
app.post('/users/me/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data, error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', req.userId)
      .select('id, title, message, type, reference_id, is_read, created_at')
      .single();

    if (error) {
      console.error('mark notification read error:', error);
      throw new Error(error.message || 'Failed to mark notification as read');
    }

    return res.json(data);
  } catch (error) {
    console.error('post /users/me/notifications/:id/read error:', error);
    return res.status(500).json({
      error: 'Failed to mark notification as read',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/notifications/read-all — mark all notifications as read
app.post('/users/me/notifications/read-all', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', req.userId)
      .eq('is_read', false);

    if (error) {
      console.error('mark all notifications read error:', error);
      throw new Error(error.message || 'Failed to mark notifications as read');
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('post /users/me/notifications/read-all error:', error);
    return res.status(500).json({
      error: 'Failed to mark notifications as read',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /users/me/notifications — clear all notifications for the current user
app.delete('/users/me/notifications', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', req.userId);

    if (error) {
      console.error('clear notifications error:', error);
      throw new Error(error.message || 'Failed to clear notifications');
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('delete /users/me/notifications error:', error);
    return res.status(500).json({
      error: 'Failed to clear notifications',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/addresses — saved delivery addresses for the current customer
app.get('/users/me/addresses', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data, error } = await supabase
      .from('customer_addresses')
      .select('id, label, address_line1, city, latitude, longitude, is_default, created_at, updated_at')
      .eq('customer_id', req.userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('get addresses error:', error);
      throw new Error(error.message || 'Failed to load addresses');
    }

    return res.json({ addresses: data || [] });
  } catch (error) {
    console.error('get /users/me/addresses error:', error);
    return res.status(500).json({
      error: 'Failed to load addresses',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/addresses — create a new saved address for the current customer
app.post('/users/me/addresses', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { label, address, city, latitude, longitude } = req.body || {};

    if (!label || !address) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'label and address are required',
      });
    }

    // Ensure the customer row exists — customer_addresses has an FK to
    // customers, and users who never hit another customer feature first
    // would fail the insert with a foreign-key violation.
    const { error: ensureErr } = await supabase
      .from('customers')
      .upsert({ id: req.userId }, { onConflict: 'id' });
    if (ensureErr) {
      console.error('addresses: ensure customer row:', ensureErr.message);
      return res.status(409).json({
        error: 'Could not set up your customer account',
        details: 'Please sign out and sign in again. If it keeps happening, contact support.',
      });
    }

    const insert = {
      customer_id: req.userId,
      label: String(label).trim(),
      address_line1: String(address).trim(),
      city: city ? String(city).trim() : 'Harare',
      latitude:
        latitude != null && latitude !== '' && Number.isFinite(Number(latitude)) ? Number(latitude) : null,
      longitude:
        longitude != null && longitude !== '' && Number.isFinite(Number(longitude)) ? Number(longitude) : null,
    };

    const { data, error } = await supabase
      .from('customer_addresses')
      .insert(insert)
      .select('id, label, address_line1, city, latitude, longitude, is_default, created_at, updated_at')
      .single();

    if (error) {
      console.error('create address error:', error);
      throw new Error(error.message || 'Failed to create address');
    }

    return res.status(201).json(data);
  } catch (error) {
    console.error('post /users/me/addresses error:', error);
    return res.status(500).json({
      error: 'Failed to create address',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /users/me/addresses/:id — delete a saved address for the current customer
app.delete('/users/me/addresses/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { error } = await supabase
      .from('customer_addresses')
      .delete()
      .eq('id', id)
      .eq('customer_id', req.userId);

    if (error) {
      console.error('delete address error:', error);
      throw new Error(error.message || 'Failed to delete address');
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('delete /users/me/addresses error:', error);
    return res.status(500).json({
      error: 'Failed to delete address',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/addresses/:id/default — mark one address as default (and unset others)
app.post('/users/me/addresses/:id/default', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    // Unset other defaults for this user
    const { error: clearError } = await supabase
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', req.userId);

    if (clearError) {
      console.error('clear default address error:', clearError);
      throw new Error(clearError.message || 'Failed to clear default address');
    }

    // Set selected address as default
    const { data, error } = await supabase
      .from('customer_addresses')
      .update({ is_default: true })
      .eq('id', id)
      .eq('customer_id', req.userId)
      .select('id, label, address_line1, city, is_default, created_at, updated_at')
      .single();

    if (error) {
      console.error('set default address error:', error);
      throw new Error(error.message || 'Failed to set default address');
    }

    return res.json(data);
  } catch (error) {
    console.error('post /users/me/addresses/:id/default error:', error);
    return res.status(500).json({
      error: 'Failed to set default address',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /payments/pesepay/start — initiate a Pesepay hosted-redirect payment for an order (auth required)
app.post('/payments/pesepay/start', requireAuth, async (req, res) => {
  try {
    const { orderId, amount } = req.body || {};

    if (!orderId) {
      return res.status(400).json({ error: 'Missing orderId' });
    }
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    }

    // Validate order belongs to user and is awaiting payment
    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('id, customer_id, order_number, status, payment_method, payment_status, total_amount, group_id')
      .eq('id', orderId)
      .maybeSingle();

    if (ordErr || !ord) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (ord.customer_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (ord.payment_method !== 'pesepay' || ord.status !== 'awaiting_payment') {
      return res.status(400).json({ error: 'Order is not awaiting Pesepay payment' });
    }
    if (await refuseIfStoreClosed(res, ord)) return;
    // A grouped order (two partner stores, one checkout) is paid for as a whole.
    const expected = await groupPayableTotal(supabase, ord);
    if (!Number.isFinite(expected) || Math.abs(expected - Number(amount)) > 0.02) {
      return res.status(400).json({ error: 'Amount mismatch', details: 'amount must match the order total' });
    }

    // Guard: if a previous Pesepay payment exists for this order, reconcile with Pesepay before
    // allowing a new charge. Prevents double-billing when the webhook was delayed or missed.
    const { data: existingPay } = await supabase
      .from('payments')
      .select('transaction_id, status')
      .eq('order_id', orderId)
      .eq('payment_method', 'pesepay')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPay?.transaction_id) {
      try {
        const reconciled = await checkPesepayStatus(existingPay.transaction_id);
        const reconciledPaymentStatus = String(reconciled?.order?.payment_status || '').toLowerCase();
        if (['paid', 'completed'].includes(reconciledPaymentStatus)) {
          return res.status(409).json({
            error: 'Order already paid',
            alreadyPaid: true,
            paymentStatus: reconciledPaymentStatus,
          });
        }
      } catch (reconcileErr) {
        // Non-fatal: could not reach Pesepay to reconcile. Allow the new attempt to proceed.
        console.warn('[Pesepay] Pre-start reconciliation failed (non-fatal):', reconcileErr?.message);
      }
    }

    // Get customer profile for the hosted page (informational)
    const profile = await getProfile(req.userId);

    const apiBase = (process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 4000}`);
    const callbackBase = apiBase.replace(/\/$/, '');
    if (/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(callbackBase)) {
      return res.status(400).json({
        error: 'Invalid payment callback URL',
        details:
          'Set PUBLIC_API_BASE_URL (or API_BASE_URL) to the public HTTPS URL of this backend so Pesepay can reach /payments/pesepay/callback. localhost cannot receive provider webhooks.',
      });
    }
    const reference = `DOT-${ord.order_number || orderId.slice(0, 8)}-${Date.now()}`;
    const resultUrl = `${callbackBase}/payments/pesepay/callback`;
    const returnUrl = `${callbackBase}/payments/pesepay/return?orderId=${encodeURIComponent(orderId)}`;

    const result = await createPesepayTransaction({
      userId: req.userId,
      orderId: ord.id,
      amount: Number(amount),
      currencyCode: 'USD',
      reasonForPayment: `DOT order ${ord.order_number || orderId} payment`,
      merchantReference: reference,
      resultUrl,
      returnUrl,
      customer: {
        phoneNumber: profile?.phone || '',
        email: profile?.email || '',
        name: profile?.full_name || 'GUEST',
      },
    });

    return res.json({
      paymentUrl: result.redirectUrl,
      pollUrl: result.pollUrl,
      referenceNumber: result.referenceNumber,
      reference,
    });
  } catch (error) {
    console.error('Pesepay start error:', error);
    console.error('Pesepay start error details:', error.response?.data || error.message);
    const providerStatus = Number(error?.status || error?.response?.status) || 500;
    return res.status(providerStatus >= 400 && providerStatus < 500 ? 502 : 500).json({
      error: 'Failed to start Pesepay payment',
      details: error.response?.data?.message || error.response?.data?.error || error.message || 'Please try again later',
      providerStatus: providerStatus !== 500 ? providerStatus : undefined,
    });
  }
});

// POST /payments/pesepay/direct — direct (no-WebView) payment using a saved payment method code.
// Customer receives a USSD/push prompt; no hosted redirect page is shown.
// Falls back to /payments/pesepay/start (hosted checkout) when paymentMethodCode is unavailable.
app.post('/payments/pesepay/direct', requireAuth, async (req, res) => {
  try {
    const { orderId, amount, paymentMethodCode } = req.body || {};

    if (!orderId) return res.status(400).json({ error: 'Missing orderId' });
    if (!amount || amount <= 0) return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    if (!paymentMethodCode) return res.status(400).json({ error: 'Missing paymentMethodCode', details: 'paymentMethodCode is required for direct payment' });

    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('id, customer_id, order_number, status, payment_method, payment_status, total_amount, group_id')
      .eq('id', orderId)
      .maybeSingle();

    if (ordErr || !ord) return res.status(404).json({ error: 'Order not found' });
    if (ord.customer_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });
    if (ord.payment_method !== 'pesepay' || ord.status !== 'awaiting_payment') {
      return res.status(400).json({ error: 'Order is not awaiting Pesepay payment' });
    }
    if (await refuseIfStoreClosed(res, ord)) return;
    // A grouped order (two partner stores, one checkout) is paid for as a whole.
    const expected = await groupPayableTotal(supabase, ord);
    if (!Number.isFinite(expected) || Math.abs(expected - Number(amount)) > 0.02) {
      return res.status(400).json({ error: 'Amount mismatch', details: 'amount must match the order total' });
    }

    // Same reconciliation guard as /payments/pesepay/start — without it, a
    // customer whose webhook is delayed and who backs out and retries could
    // trigger a second real charge for the same order.
    const { data: existingPay } = await supabase
      .from('payments')
      .select('transaction_id, status')
      .eq('order_id', orderId)
      .eq('payment_method', 'pesepay')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPay?.transaction_id) {
      try {
        const reconciled = await checkPesepayStatus(existingPay.transaction_id);
        const reconciledPaymentStatus = String(reconciled?.order?.payment_status || '').toLowerCase();
        if (['paid', 'completed'].includes(reconciledPaymentStatus)) {
          return res.status(409).json({
            error: 'Order already paid',
            alreadyPaid: true,
            paymentStatus: reconciledPaymentStatus,
          });
        }
      } catch (reconcileErr) {
        console.warn('[Pesepay] Pre-direct reconciliation failed (non-fatal):', reconcileErr?.message);
      }
    }

    const apiBase = (process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || '').replace(/\/$/, '');
    if (/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(apiBase) || !apiBase) {
      return res.status(400).json({
        error: 'Invalid callback URL',
        details: 'Set PUBLIC_API_BASE_URL (or API_BASE_URL) to the public HTTPS URL of this backend so Pesepay can reach /payments/pesepay/callback.',
      });
    }

    const profile = await getProfile(req.userId);
    const reference = `DOT-${ord.order_number || orderId.slice(0, 8)}-${Date.now()}`;
    const resultUrl = `${apiBase}/payments/pesepay/callback`;

    const result = await makeDirectPesepayPayment({
      userId: req.userId,
      orderId: ord.id,
      amount: Number(amount),
      currencyCode: 'USD',
      reasonForPayment: `DOT order ${ord.order_number || orderId}`,
      merchantReference: reference,
      resultUrl,
      paymentMethodCode,
      customer: {
        phoneNumber: profile?.phone || '',
        email: profile?.email || '',
        name: profile?.full_name || 'GUEST',
      },
    });

    return res.json({
      referenceNumber: result.referenceNumber,
      status: result.status,
    });
  } catch (error) {
    console.error('Pesepay direct payment error:', error);
    return res.status(500).json({
      error: 'Failed to initiate direct payment',
      details: error.response?.data?.message || error.response?.data?.error || error.message || 'Please try again',
    });
  }
});

// ── EcoCash (direct) ────────────────────────────────────────────────────────
// See src/ecocashService.js. The order is created with payment_method
// 'ecocash' (awaiting_payment); /start sends the customer the EcoCash prompt;
// the app polls /status until EcoCash says it's charged or failed.

/**
 * Ask EcoCash where a charge stands, store it, and settle the order once it's
 * paid (same step as card payments). Returns our payment status.
 */
async function syncEcocashPayment(payment) {
  if (!payment || ['completed', 'failed', 'refunded'].includes(payment.status)) return payment?.status;
  const endUserId = payment.metadata?.endUserId;
  if (!endUserId || !payment.transaction_id) return payment.status;
  let body;
  try {
    body = await lookupEcocash({ endUserId, clientCorrelator: payment.transaction_id });
  } catch (err) {
    // Not found yet, or EcoCash unreachable: leave it pending and ask again later.
    console.warn('[EcoCash] lookup failed (will retry):', err?.response?.status, err?.message);
    return payment.status;
  }
  const status = mapEcocashStatus(body);
  if (status === 'pending') return status;
  const { data: claimed } = await supabase
    .from('payments')
    .update({ status, metadata: { ...(payment.metadata || {}), lookup: body } })
    .eq('id', payment.id)
    .eq('status', payment.status)
    .select('*')
    .maybeSingle();
  // Another poll or the callback got here first and settled it.
  if (!claimed) return status;
  await finalizeOrderPaymentFromPesepay({ payment: claimed, paymentStatus: status, transaction: body });
  return status;
}

async function latestEcocashPayment(orderId) {
  const { data } = await supabase
    .from('payments')
    .select('*')
    .eq('order_id', orderId)
    .eq('payment_method', 'ecocash')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data || null;
}

// GET /payments/ecocash/available — whether checkout should offer EcoCash.
app.get('/payments/ecocash/available', (req, res) => {
  res.json({ enabled: ecocashConfigured() });
});

// POST /payments/ecocash/start { orderId, phone } — send the EcoCash prompt.
app.post('/payments/ecocash/start', requireAuth, async (req, res) => {
  try {
    if (!ecocashConfigured()) {
      return res.status(503).json({
        error: 'EcoCash is not available',
        details: 'EcoCash payments are not set up yet. Please pay another way.',
      });
    }
    const { orderId, phone } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'Missing orderId' });
    const endUserId = ecocashEndUserId(phone);
    if (!endUserId) {
      return res.status(400).json({
        error: 'Not an EcoCash number',
        details: 'Enter the EcoCash number to pay from (it starts with 077 or 078).',
      });
    }

    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('id, customer_id, order_number, status, payment_method, payment_status, total_amount, group_id')
      .eq('id', orderId)
      .maybeSingle();
    if (ordErr || !ord) return res.status(404).json({ error: 'Order not found' });
    if (ord.customer_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });
    if (ord.payment_status === 'paid') {
      return res.status(409).json({ error: 'Order already paid', alreadyPaid: true });
    }
    if (ord.payment_method !== 'ecocash' || ord.status !== 'awaiting_payment') {
      return res.status(400).json({ error: 'Order is not awaiting EcoCash payment' });
    }
    if (await refuseIfStoreClosed(res, ord)) return;
    // A grouped order (two partner stores, one checkout) is paid for as a whole.
    const amount = await groupPayableTotal(supabase, ord);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Invalid order total' });
    }

    // A previous prompt may still go through: settle it before sending another,
    // so a retry can never charge the customer twice.
    const previous = await latestEcocashPayment(ord.id);
    if (previous) {
      const previousStatus = await syncEcocashPayment(previous);
      if (previousStatus === 'completed') {
        return res.status(409).json({ error: 'Order already paid', alreadyPaid: true });
      }
      const ageMs = Date.now() - new Date(previous.created_at).getTime();
      if (previousStatus === 'pending' && ageMs < 90 * 1000) {
        return res.status(409).json({
          error: 'Payment already requested',
          details: 'Check your phone for the EcoCash prompt and enter your PIN.',
          pending: true,
        });
      }
      if (previousStatus === 'pending') {
        // Abandoned prompt: stop polling it so the new one is the only live attempt.
        await supabase.from('payments').update({ status: 'failed' }).eq('id', previous.id).eq('status', 'pending');
      }
    }

    const clientCorrelator = newClientCorrelator();
    const apiBase = (process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || '').replace(/\/$/, '');
    const notifyUrl = /^https:\/\//.test(apiBase) ? `${apiBase}/payments/ecocash/notify` : undefined;

    const { data: payment, error: insertError } = await supabase
      .from('payments')
      .insert({
        order_id: ord.id,
        customer_id: req.userId,
        amount,
        currency: process.env.ECOCASH_CURRENCY || 'USD',
        payment_method: 'ecocash',
        payment_provider: 'EcoCash',
        transaction_id: clientCorrelator,
        status: 'pending',
        metadata: { endUserId },
      })
      .select('*')
      .single();
    if (insertError) throw insertError;

    let body;
    try {
      body = await chargeEcocash({
        clientCorrelator,
        endUserId,
        amount,
        description: `DOT order ${ord.order_number || ord.id.slice(0, 8)}`,
        notifyUrl,
      });
    } catch (chargeErr) {
      console.error('[EcoCash] charge failed:', chargeErr?.response?.status, JSON.stringify(chargeErr?.response?.data || chargeErr?.message));
      await supabase
        .from('payments')
        .update({ status: 'failed', metadata: { endUserId, error: chargeErr?.response?.data || chargeErr?.message } })
        .eq('id', payment.id);
      const status = chargeErr?.response?.status;
      return res.status(status === 422 || status === 400 ? 402 : 502).json({
        error: 'EcoCash payment not started',
        details: ecocashErrorMessage(chargeErr),
      });
    }

    const status = mapEcocashStatus(body);
    const { data: updated } = await supabase
      .from('payments')
      .update({ metadata: { endUserId, charge: body } })
      .eq('id', payment.id)
      .select('*')
      .single();
    if (status !== 'pending') {
      // Some responses are already final (e.g. sandbox charges immediately).
      const { data: claimed } = await supabase
        .from('payments')
        .update({ status })
        .eq('id', payment.id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (claimed) await finalizeOrderPaymentFromPesepay({ payment: claimed, paymentStatus: status, transaction: body });
    }

    return res.json({ status, paymentId: (updated || payment).id });
  } catch (error) {
    console.error('[EcoCash] start error:', error);
    return res.status(500).json({ error: 'Failed to start EcoCash payment', details: 'Please try again.' });
  }
});

// GET /payments/ecocash/status/:orderId — the app polls this while the customer approves.
app.get('/payments/ecocash/status/:orderId', requireAuth, async (req, res) => {
  try {
    const { data: ord } = await supabase
      .from('orders')
      .select('id, customer_id, status, payment_status')
      .eq('id', req.params.orderId)
      .maybeSingle();
    if (!ord) return res.status(404).json({ error: 'Order not found' });
    if (ord.customer_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });
    if (ord.payment_status === 'paid') return res.json({ status: 'completed', orderStatus: ord.status });
    if (ord.payment_status === 'refunded') return res.json({ status: 'refunded', orderStatus: ord.status });

    const payment = await latestEcocashPayment(ord.id);
    if (!payment) return res.json({ status: 'none', orderStatus: ord.status });
    const status = await syncEcocashPayment(payment);
    // Paid after the store closed: the order was cancelled and the money put in the wallet.
    const { data: after } = await supabase.from('orders').select('status, payment_status').eq('id', ord.id).maybeSingle();
    if (after?.payment_status === 'refunded') return res.json({ status: 'refunded', orderStatus: after.status });
    return res.json({ status, orderStatus: after?.status || ord.status });
  } catch (error) {
    console.error('[EcoCash] status error:', error);
    return res.status(500).json({ error: 'Failed to check EcoCash payment' });
  }
});

// POST /payments/ecocash/notify — EcoCash's callback (notifyUrl). Its body only
// tells us which charge to look up; the outcome always comes from EcoCash's
// lookup call, so a forged callback can't mark an order paid.
app.post('/payments/ecocash/notify', async (req, res) => {
  try {
    const clientCorrelator = String(req.body?.clientCorrelator || req.body?.referenceCode || '').trim();
    if (clientCorrelator) {
      const { data: payment } = await supabase
        .from('payments')
        .select('*')
        .eq('payment_method', 'ecocash')
        .eq('transaction_id', clientCorrelator)
        .maybeSingle();
      if (payment) await syncEcocashPayment(payment);
    }
  } catch (error) {
    console.error('[EcoCash] notify error:', error);
  }
  // Always acknowledge, so EcoCash doesn't keep retrying; the app's polling
  // settles the payment either way.
  return res.json({ received: true });
});

// GET /payments/pesepay/payment-methods?currencyCode=USD — payment methods (and their
// codes) Pesepay offers for a currency. Codes feed PESEPAY_*_METHOD_CODE env vars.
app.get('/payments/pesepay/payment-methods', requireAuth, async (req, res) => {
  try {
    const currencyCode = String(req.query?.currencyCode || 'USD').toUpperCase();
    const methods = await listPesepayPaymentMethods(currencyCode);
    return res.json({ currencyCode, paymentMethods: methods });
  } catch (error) {
    console.error('get /payments/pesepay/payment-methods error:', error);
    return res.status(502).json({
      error: 'Failed to load Pesepay payment methods',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /payments/pesepay/currencies — currencies the Pesepay account can collect in
app.get('/payments/pesepay/currencies', requireAuth, async (req, res) => {
  try {
    const currencies = await listPesepayActiveCurrencies();
    return res.json({ currencies });
  } catch (error) {
    console.error('get /payments/pesepay/currencies error:', error);
    return res.status(502).json({
      error: 'Failed to load Pesepay currencies',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /payments/pesepay/return — browser redirect after Pesepay hosted page; forwards to app deep link.
// Sandbox: finalise payment BEFORE sending the HTML so the DB is already updated when the app's
//          first poll fires (avoids a race between the async finalization and immediate polling).
// Production: send HTML immediately, reconcile in background via check-payment.
app.get('/payments/pesepay/return', async (req, res) => {
  const scheme = process.env.APP_PAYMENT_DEEP_LINK_SCHEME || 'dotdeliveryontime';
  const q = new URLSearchParams(req.query || {});
  const target = `${scheme}://payment-return?${q.toString()}`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Returning to app</title>
<meta http-equiv="refresh" content="0;url=${target.replace(/"/g, '&quot;')}">
<script>window.location.replace(${JSON.stringify(target)});</script></head>
<body><p>Returning to the app…</p></body></html>`;

  const orderId = req.query?.orderId;
  const isTopup = req.query?.topup === '1';
  const topupUserId = req.query?.userId;
  const isSandbox = String(process.env.PESEPAY_ENV || '').toLowerCase() === 'sandbox';

  // Wallet top-ups have no orderId — look up the most recent pending top-up
  // payment for this user instead (mirrors the orderId lookup below).
  if (isTopup && topupUserId && isSandbox) {
    try {
      const { data: pay } = await supabase
        .from('payments')
        .select('transaction_id')
        .eq('customer_id', topupUserId)
        .is('order_id', null)
        .eq('payment_method', 'pesepay')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (pay?.transaction_id) {
        const result = await sandboxFinalizePaymentFromReturn(pay.transaction_id);
        console.log(`[Pesepay] return: sandbox finalized top-up for user ${topupUserId}, status=${result?.payment?.status}`);
      } else {
        console.warn(`[Pesepay] return: no pending top-up payment for user ${topupUserId}`);
      }
    } catch (err) {
      console.warn(`[Pesepay] return: sandbox top-up finalization error for user ${topupUserId}:`, err?.message || err);
    }
  } else if (isTopup && topupUserId && !isSandbox) {
    // Production: reconcile in the background, same as the order path below.
    supabase
      .from('payments')
      .select('transaction_id')
      .eq('customer_id', topupUserId)
      .is('order_id', null)
      .eq('payment_method', 'pesepay')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data: pay }) => {
        if (!pay?.transaction_id) {
          console.warn(`[Pesepay] return: no pending top-up payment for user ${topupUserId}`);
          return;
        }
        return checkPesepayStatus(pay.transaction_id);
      })
      .catch((err) => {
        console.warn(`[Pesepay] return: top-up reconcile error for user ${topupUserId}:`, err?.message || err);
      });
  }

  if (orderId && isSandbox) {
    // Sandbox: await finalization before sending HTML so DB is ready when app polls.
    // check-payment is broken in sandbox (confirmed encryption bug) so we synthesise a
    // SUCCESSFUL callback using our own encryption, which works correctly.
    try {
      const { data: pay } = await supabase
        .from('payments')
        .select('transaction_id')
        .eq('order_id', orderId)
        .eq('payment_method', 'pesepay')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (pay?.transaction_id) {
        const result = await sandboxFinalizePaymentFromReturn(pay.transaction_id);
        console.log(`[Pesepay] return: sandbox finalized order ${orderId}, status=${result?.order?.payment_status}`);
      } else {
        console.warn(`[Pesepay] return: no payment row for order ${orderId}`);
      }
    } catch (err) {
      console.warn(`[Pesepay] return: sandbox finalization error for order ${orderId}:`, err?.message || err);
    }
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(html);

  if (orderId && !isSandbox) {
    // Production: reconcile with Pesepay in background after the browser is already redirecting.
    supabase
      .from('payments')
      .select('transaction_id')
      .eq('order_id', orderId)
      .eq('payment_method', 'pesepay')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(async ({ data: pay }) => {
        if (!pay?.transaction_id) {
          console.warn(`[Pesepay] return: no payment row for order ${orderId}`);
          return;
        }
        console.log(`[Pesepay] return: triggering reconcile for order ${orderId}, ref=${pay.transaction_id}`);
        return checkPesepayStatus(pay.transaction_id);
      })
      .then((result) => {
        if (result) {
          console.log(`[Pesepay] return: done for order ${orderId}, status=${result?.order?.payment_status}`);
        }
      })
      .catch((err) => {
        console.warn(`[Pesepay] return: error for order ${orderId}:`, err?.message || err);
      });
  }
});

// POST /payments/pesepay/callback — Pesepay server-to-server result webhook (no auth).
// Body is { payload: '<AES-encrypted-transaction>' }.
app.post('/payments/pesepay/callback', async (req, res) => {
  try {
    await handlePesepayCallback(req.body || {});
    return res.json({ ok: true });
  } catch (error) {
    console.error('Pesepay callback error:', error);
    return res.status(500).json({
      error: 'Failed to process Pesepay callback',
      details: error.message || 'Please try again later',
    });
  }
});

// In-process tracker: prevents concurrent Pesepay check-payment calls for the same order.
// Stores { inFlight: bool, lastChecked: ms }
const _pesepayReconcileTracker = new Map();

// GET /payments/pesepay/status?orderId=... — payment confirmation signal for the app.
// Strategy:
//  1. Read current order status from DB (fast, always done).
//  2. If not yet confirmed: race a Pesepay check-payment call against a 6-second timeout.
//     Only one call per order runs at a time (in-flight guard) with an 8-second cooldown
//     between attempts so we don't hammer Pesepay while the app polls every 2.5 seconds.
//  3. If the Pesepay call completes within 6 seconds AND shows SUCCESSFUL, return confirmed
//     in the same response. Otherwise return current DB state — the DB will be updated in
//     the background and the next poll picks it up.
app.get('/payments/pesepay/status', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.query || {};
    if (!orderId) {
      return res.status(400).json({ error: 'Missing orderId' });
    }

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, customer_id, status, payment_method, payment_status, order_number')
      .eq('id', orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.customer_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const isPesepay = String(order.payment_method || '').toLowerCase() === 'pesepay';
    let paymentStatus = String(order.payment_status || '').toLowerCase();
    const alreadyTerminal = ['paid', 'completed', 'failed', 'cancelled'].includes(paymentStatus);

    // In sandbox: check-payment has a confirmed encryption bug and always fails.
    // Skip it here — the /return handler already finalised the payment via synthetic callback.
    // In production: call check-payment as normal (bounded by cooldown + timeout).
    const statusIsSandbox = String(process.env.PESEPAY_ENV || '').toLowerCase() === 'sandbox';

    if (isPesepay && !alreadyTerminal && !statusIsSandbox) {
      const tracker = _pesepayReconcileTracker.get(orderId) || {};
      const now = Date.now();
      const COOLDOWN_MS = 8000; // don't call Pesepay more than once per 8 seconds per order

      if (!tracker.inFlight && (!tracker.lastChecked || now - tracker.lastChecked > COOLDOWN_MS)) {
        _pesepayReconcileTracker.set(orderId, { inFlight: true, lastChecked: now });

        // Look up the stored Pesepay reference number
        const { data: pay } = await supabase
          .from('payments')
          .select('transaction_id')
          .eq('order_id', order.id)
          .eq('payment_method', 'pesepay')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (pay?.transaction_id) {
          const TIMEOUT_MS = 6000;
          let reconcileUpdatedStatus = null;

          try {
            const reconciled = await Promise.race([
              checkPesepayStatus(pay.transaction_id),
              new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Pesepay reconcile timeout')), TIMEOUT_MS),
              ),
            ]);
            reconcileUpdatedStatus = String(reconciled?.order?.payment_status || '').toLowerCase();
            console.log(`[Pesepay] reconciled order ${orderId}: pesepay=${reconciled?.transaction?.transactionStatus} → local=${reconcileUpdatedStatus || 'no change'}`);
          } catch (err) {
            console.warn(`[Pesepay] reconcile for order ${orderId}:`, err?.message || err);
          } finally {
            _pesepayReconcileTracker.set(orderId, { inFlight: false, lastChecked: Date.now() });
          }

          // If reconciliation confirmed or failed the payment, use the live status in this response
          if (reconcileUpdatedStatus && reconcileUpdatedStatus !== paymentStatus) {
            paymentStatus = reconcileUpdatedStatus;
          }
        } else {
          _pesepayReconcileTracker.set(orderId, { inFlight: false, lastChecked: now });
          console.warn(`[Pesepay] no payment row found for order ${orderId} — payment initiation may have failed`);
        }
      }
    }

    const paid = isPesepay && ['paid', 'completed'].includes(paymentStatus);
    // Refunded: paid after the store closed, so cancelled and put in the wallet.
    const refunded = paymentStatus === 'refunded';
    const failed = refunded || ['failed', 'cancelled', 'canceled'].includes(paymentStatus);

    return res.json({
      orderId: order.id,
      orderNumber: order.order_number || null,
      paymentMethod: order.payment_method,
      paymentStatus,
      orderStatus: order.status,
      confirmed: paid,
      failed,
      refunded,
    });
  } catch (error) {
    console.error('get /payments/pesepay/status error:', error);
    return res.status(500).json({
      error: 'Failed to load payment status',
      details: error.message || 'Please try again later',
    });
  }
});

function publicPaymentApiBase() {
  const apiBase = String(process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || '').replace(/\/$/, '');
  if (!apiBase || /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(apiBase)) return null;
  return apiBase;
}

function paymentReturnHtml(query) {
  const scheme = process.env.APP_PAYMENT_DEEP_LINK_SCHEME || 'dotdeliveryontime';
  const q = new URLSearchParams(query || {});
  const target = `${scheme}://payment-return?${q.toString()}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Returning to app</title>
<meta http-equiv="refresh" content="0;url=${target.replace(/"/g, '&quot;')}">
<script>window.location.replace(${JSON.stringify(target)});</script></head>
<body><p>Returning to the app…</p></body></html>`;
}

// GET /payments/gateway — the hosted checkout the installed app should open.
// The app reads this on checkout, so flipping the admin setting changes every
// install that includes this build. No further store upload is required.
app.get('/payments/gateway', requireAuth, (req, res) => {
  const payload = checkoutGatewayPayload();
  return res.json({
    gateway: payload.gateway,
    preferred: payload.preferred,
    backup: payload.backup,
    usingBackup: payload.usingBackup,
    label: payload.label,
    subtitle: payload.subtitle,
    configured: payload.configured,
  });
});

const _smilePayReconcileTracker = new Map();

// POST /payments/smilepay/start — ZB Smile & Pay hosted checkout for an order.
app.post('/payments/smilepay/start', requireAuth, async (req, res) => {
  try {
    const { orderId, amount } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'Missing orderId' });
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    }
    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('id, customer_id, order_number, status, payment_method, payment_status, total_amount, group_id')
      .eq('id', orderId)
      .maybeSingle();
    if (ordErr || !ord) return res.status(404).json({ error: 'Order not found' });
    if (ord.customer_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });
    if (ord.payment_method !== 'smilepay' || ord.status !== 'awaiting_payment') {
      return res.status(400).json({ error: 'Order is not awaiting Smile Cash payment' });
    }
    if (await refuseIfStoreClosed(res, ord)) return;
    if (['paid', 'completed'].includes(String(ord.payment_status || '').toLowerCase())) {
      return res.status(409).json({ error: 'Order already paid', alreadyPaid: true });
    }
    // A grouped order (two partner stores, one checkout) is paid for as a whole.
    const expected = await groupPayableTotal(supabase, ord);
    if (!Number.isFinite(expected) || Math.abs(expected - Number(amount)) > 0.02) {
      return res.status(400).json({ error: 'Amount mismatch', details: 'amount must match the order total' });
    }

    const callbackBase = publicPaymentApiBase();
    if (!callbackBase) {
      return res.status(400).json({
        error: 'Invalid payment callback URL',
        details: 'Set PUBLIC_API_BASE_URL to the public HTTPS URL of this backend so Smile Cash can reach /payments/smilepay/callback.',
      });
    }

    const profile = await getProfile(req.userId);
    const customer = {
      phoneNumber: profile?.phone || '',
      email: profile?.email || '',
      name: profile?.full_name || 'Customer',
    };
    const reference = `DOT-${ord.order_number || orderId.slice(0, 8)}-${Date.now()}`;

    if (getSmilePayConfig().configured) {
      try {
        const result = await createSmilePayCheckout({
          userId: req.userId,
          orderId: ord.id,
          amount: Number(amount),
          currencyCode: 'USD',
          orderReference: reference,
          itemName: `DOT order ${ord.order_number || orderId}`,
          resultUrl: `${callbackBase}/payments/smilepay/callback`,
          returnUrl: `${callbackBase}/payments/smilepay/return?orderId=${encodeURIComponent(orderId)}`,
          customer,
        });
        if (result.alreadyPaid) {
          return res.status(409).json({ error: 'Order already paid', alreadyPaid: true });
        }
        return res.json({
          gateway: 'smilepay',
          fellBack: false,
          paymentUrl: result.paymentUrl,
          orderReference: result.orderReference,
        });
      } catch (smileError) {
        console.warn('[SmilePay] start failed, trying Pesepay backup:', smileError?.message || smileError);
      }
    } else {
      console.warn('[SmilePay] not configured, using Pesepay backup');
    }

    const pesepay = getPesepayConfig();
    if (!pesepay.integrationKey || !pesepay.encryptionKey) {
      return res.status(503).json({
        error: 'No payment gateway available',
        details: 'Smile Cash did not start and Pesepay is not configured.',
      });
    }

    const { error: switchError } = await supabase
      .from('orders')
      .update({ payment_method: 'pesepay' })
      .eq('id', ord.id)
      .eq('customer_id', req.userId);
    if (switchError) throw new Error(switchError.message || 'Failed to switch this order to Pesepay');

    const fallback = await createPesepayTransaction({
      userId: req.userId,
      orderId: ord.id,
      amount: Number(amount),
      currencyCode: 'USD',
      reasonForPayment: `DOT order ${ord.order_number || orderId} payment`,
      merchantReference: reference,
      resultUrl: `${callbackBase}/payments/pesepay/callback`,
      returnUrl: `${callbackBase}/payments/pesepay/return?orderId=${encodeURIComponent(orderId)}`,
      customer,
    });
    return res.json({
      gateway: 'pesepay',
      fellBack: true,
      paymentUrl: fallback.redirectUrl,
      referenceNumber: fallback.referenceNumber,
      reference,
    });
  } catch (error) {
    console.error('Smile Cash start error:', error);
    const providerStatus = Number(error?.status) || 500;
    return res.status(providerStatus >= 400 && providerStatus < 500 ? 502 : 500).json({
      error: 'Failed to start payment',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /payments/smilepay/status?orderId=... — confirm a Smile Cash order.
app.get('/payments/smilepay/status', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.query || {};
    if (!orderId) return res.status(400).json({ error: 'Missing orderId' });

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, customer_id, status, payment_method, payment_status, order_number')
      .eq('id', orderId)
      .maybeSingle();
    if (orderErr || !order) return res.status(404).json({ error: 'Order not found' });
    if (order.customer_id !== req.userId) return res.status(403).json({ error: 'Forbidden' });

    const isSmilePay = String(order.payment_method || '').toLowerCase() === 'smilepay';
    let paymentStatus = String(order.payment_status || '').toLowerCase();
    const alreadyTerminal = ['paid', 'completed', 'failed', 'cancelled'].includes(paymentStatus);

    if (isSmilePay && !alreadyTerminal && getSmilePayConfig().configured) {
      const tracker = _smilePayReconcileTracker.get(orderId) || {};
      const now = Date.now();
      if (!tracker.inFlight && (!tracker.lastChecked || now - tracker.lastChecked > 8000)) {
        _smilePayReconcileTracker.set(orderId, { inFlight: true, lastChecked: now });
        try {
          const reconciled = await Promise.race([
            reconcileSmilePayOrder(orderId),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Smile Cash reconcile timeout')), 6000)),
          ]);
          const live = String(reconciled?.paymentStatus || '').toLowerCase();
          const orderLive = String(reconciled?.order?.payment_status || '').toLowerCase();
          if (live === 'completed' || orderLive === 'paid' || orderLive === 'completed') {
            paymentStatus = 'paid';
          } else if (live === 'failed' || orderLive === 'failed' || orderLive === 'cancelled') {
            paymentStatus = 'failed';
          }
        } catch (error) {
          console.warn(`[SmilePay] reconcile for order ${orderId}:`, error?.message || error);
        } finally {
          _smilePayReconcileTracker.set(orderId, { inFlight: false, lastChecked: Date.now() });
        }
      }
    }

    const paid = isSmilePay && ['paid', 'completed'].includes(paymentStatus);
    // Refunded: paid after the store closed, so cancelled and put in the wallet.
    const refunded = isSmilePay && paymentStatus === 'refunded';
    const failed = refunded || (isSmilePay && ['failed', 'cancelled', 'canceled'].includes(paymentStatus));
    return res.json({
      orderId: order.id,
      orderNumber: order.order_number || null,
      paymentMethod: order.payment_method,
      paymentStatus,
      orderStatus: order.status,
      confirmed: paid,
      failed,
      refunded,
    });
  } catch (error) {
    console.error('get /payments/smilepay/status error:', error);
    return res.status(500).json({
      error: 'Failed to load payment status',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /payments/smilepay/return — browser redirect after the ZB hosted page.
app.get('/payments/smilepay/return', async (req, res) => {
  const orderId = req.query?.orderId;
  if (orderId) {
    try {
      await reconcileSmilePayOrder(orderId);
    } catch (error) {
      console.warn(`[SmilePay] return reconcile for order ${orderId}:`, error?.message || error);
    }
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(paymentReturnHtml(req.query || {}));
});

// POST /payments/smilepay/callback — unsigned hint from ZB. Status is re-checked
// with the API key before an order is marked paid.
app.post('/payments/smilepay/callback', async (req, res) => {
  try {
    const orderReference = req.body?.orderReference || req.body?.reference || req.body?.order_reference;
    if (!orderReference) {
      return res.status(400).json({ error: 'Missing orderReference' });
    }
    await applySmilePayStatus(orderReference);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Smile Cash callback error:', error);
    return res.status(500).json({
      error: 'Failed to process Smile Cash callback',
      details: error.message || 'Please try again later',
    });
  }
});

// ─── Wallet top-up ──────────────────────────────────────────────────────────
// The D.O.T wallet is one-way: Pesepay funds a customer's wallet balance,
// which can then be spent on orders (see the `payment_method === 'wallet'`
// branch of POST /orders below), but is never converted back to cash or
// withdrawn as the funds that were topped up — same model as buying credits.
// A top-up is just a Pesepay payment with no order_id attached; the existing
// webhook handler (handlePesepayCallback → "Wallet top-up (no order row)"
// branch in paymentService.js) already knows how to credit the wallet when
// one of these completes — this only adds the endpoints to start/poll one.

// POST /payments/wallet/topup/start { amount } — begin a Pesepay top-up
app.post('/payments/wallet/topup/start', requireAuth, async (req, res) => {
  try {
    const { amount } = req.body || {};
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    }
    if (amt > 5000) {
      return res.status(400).json({ error: 'Invalid amount', details: 'Top-ups are capped at $5,000 per request.' });
    }

    const profile = await getProfile(req.userId);

    const apiBase = (process.env.PUBLIC_API_BASE_URL || process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 4000}`);
    const callbackBase = apiBase.replace(/\/$/, '');
    if (/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(callbackBase)) {
      return res.status(400).json({
        error: 'Invalid payment callback URL',
        details: 'Set PUBLIC_API_BASE_URL (or API_BASE_URL) to the public HTTPS URL of this backend so Pesepay can reach /payments/pesepay/callback.',
      });
    }
    const reference = `DOT-TOPUP-${req.userId.slice(0, 8)}-${Date.now()}`;
    const resultUrl = `${callbackBase}/payments/pesepay/callback`;
    // No orderId on the return trip — the app tells top-up and order returns
    // apart by the presence of `topup=1`.
    const returnUrl = `${callbackBase}/payments/pesepay/return?topup=1&userId=${encodeURIComponent(req.userId)}`;

    const result = await createPesepayTransaction({
      userId: req.userId,
      orderId: null,
      amount: amt,
      currencyCode: 'USD',
      reasonForPayment: 'DOT wallet top-up',
      merchantReference: reference,
      resultUrl,
      returnUrl,
      customer: {
        phoneNumber: profile?.phone || '',
        email: profile?.email || '',
        name: profile?.full_name || 'GUEST',
      },
    });

    return res.json({
      paymentUrl: result.redirectUrl,
      pollUrl: result.pollUrl,
      referenceNumber: result.referenceNumber,
      reference,
    });
  } catch (error) {
    console.error('wallet topup start error:', error);
    console.error('wallet topup start error details:', error.response?.data || error.message);
    return res.status(500).json({
      error: 'Failed to start top-up',
      details: error.response?.data?.message || error.response?.data?.error || error.message || 'Please try again later',
    });
  }
});

// In-process tracker mirroring _pesepayReconcileTracker above, keyed by
// payment reference instead of orderId since a top-up has no order.
const _topupReconcileTracker = new Map();

// GET /payments/wallet/topup/status?reference=... — top-up confirmation + fresh balance
app.get('/payments/wallet/topup/status', requireAuth, async (req, res) => {
  try {
    const { reference } = req.query || {};
    if (!reference) {
      return res.status(400).json({ error: 'Missing reference' });
    }

    const { data: payment, error: payErr } = await supabase
      .from('payments')
      .select('id, customer_id, order_id, amount, status, transaction_id')
      .eq('transaction_id', reference)
      .maybeSingle();

    if (payErr || !payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }
    if (payment.customer_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (payment.order_id) {
      return res.status(400).json({ error: 'Not a wallet top-up payment' });
    }

    let paymentStatus = String(payment.status || '').toLowerCase();
    const alreadyTerminal = ['completed', 'failed', 'refunded'].includes(paymentStatus);
    const statusIsSandbox = String(process.env.PESEPAY_ENV || '').toLowerCase() === 'sandbox';

    if (!alreadyTerminal && !statusIsSandbox) {
      const tracker = _topupReconcileTracker.get(reference) || {};
      const now = Date.now();
      const COOLDOWN_MS = 8000;

      if (!tracker.inFlight && (!tracker.lastChecked || now - tracker.lastChecked > COOLDOWN_MS)) {
        _topupReconcileTracker.set(reference, { inFlight: true, lastChecked: now });
        try {
          const reconciled = await Promise.race([
            checkPesepayStatus(reference),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Pesepay reconcile timeout')), 6000)),
          ]);
          const reconciledStatus = String(reconciled?.payment?.status || '').toLowerCase();
          if (reconciledStatus) paymentStatus = reconciledStatus;
        } catch (err) {
          console.warn(`[Pesepay] topup reconcile for ${reference}:`, err?.message || err);
        } finally {
          _topupReconcileTracker.set(reference, { inFlight: false, lastChecked: Date.now() });
        }
      }
    }

    // Top-ups only ever affect the customer wallet.
    const freshBalance = await getWalletBalance(req.userId, 'customer');

    return res.json({
      status: paymentStatus,
      confirmed: paymentStatus === 'completed',
      failed: ['failed', 'cancelled', 'canceled'].includes(paymentStatus),
      balance: freshBalance,
    });
  } catch (error) {
    console.error('get /payments/wallet/topup/status error:', error);
    return res.status(500).json({
      error: 'Failed to load top-up status',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/payment-methods — payment methods saved for the current customer
app.get('/users/me/payment-methods', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    // Ensure user has a customer row (multi-role: merchant+customer may have just switched)
    const { error: upsertErr } = await supabase.from('customers').upsert({ id: req.userId }, { onConflict: 'id' });
    if (upsertErr) {
      console.warn('payment-methods: ensure customer row:', upsertErr.message);
    }

    const { data, error } = await supabase
      .from('customer_payment_methods')
      .select('id, type, provider, last_four_digits, expiry_date, phone_country_code, phone_number, is_default, is_active, created_at, updated_at')
      .eq('customer_id', req.userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('get payment-methods error:', error);
      const detailParts = [
        error.message,
        error.code && `code=${error.code}`,
        error.details,
        error.hint && `hint=${error.hint}`,
      ].filter(Boolean);
      const details = detailParts.length ? detailParts.join(' | ') : 'Database error';
      return res.status(500).json({
        error: 'Failed to load payment methods',
        details,
      });
    }

    return res.json({ paymentMethods: data || [] });
  } catch (error) {
    console.error('get /users/me/payment-methods error:', error);
    return res.status(500).json({
      error: 'Failed to load payment methods',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/payment-methods — create a new payment method for the current customer
app.post('/users/me/payment-methods', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const {
      type,
      provider,
      lastFourDigits,
      expiryDate,
      phoneCountryCode,
      phoneNumber,
    } = req.body || {};

    if (!type || !provider) {
      return res.status(400).json({
        error: 'Missing required fields',
        details: 'type and provider are required',
      });
    }

    const insert = {
      customer_id: req.userId,
      type: String(type).trim(),
      provider: String(provider).trim(),
      last_four_digits: lastFourDigits ? String(lastFourDigits).trim() : null,
      expiry_date: expiryDate ? String(expiryDate).trim() : null,
      phone_country_code: phoneCountryCode ? String(phoneCountryCode).trim() : null,
      phone_number: phoneNumber ? String(phoneNumber).trim() : null,
    };

    const { data, error } = await supabase
      .from('customer_payment_methods')
      .insert(insert)
      .select('id, type, provider, last_four_digits, expiry_date, phone_country_code, phone_number, is_default, is_active, created_at, updated_at')
      .single();

    if (error) {
      console.error('create payment-method error:', error);
      throw new Error(error.message || 'Failed to create payment method');
    }

    return res.status(201).json(data);
  } catch (error) {
    console.error('post /users/me/payment-methods error:', error);
    return res.status(500).json({
      error: 'Failed to create payment method',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /users/me/payment-methods/:id — update a payment method for the current customer
app.patch('/users/me/payment-methods/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const {
      type,
      provider,
      lastFourDigits,
      expiryDate,
      phoneCountryCode,
      phoneNumber,
    } = req.body || {};

    const updateData = {};
    if (type !== undefined) updateData.type = String(type).trim();
    if (provider !== undefined) updateData.provider = String(provider).trim();
    if (lastFourDigits !== undefined) updateData.last_four_digits = lastFourDigits ? String(lastFourDigits).trim() : null;
    if (expiryDate !== undefined) updateData.expiry_date = expiryDate ? String(expiryDate).trim() : null;
    if (phoneCountryCode !== undefined) updateData.phone_country_code = phoneCountryCode ? String(phoneCountryCode).trim() : null;
    if (phoneNumber !== undefined) updateData.phone_number = phoneNumber ? String(phoneNumber).trim() : null;

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        error: 'No fields to update',
        details: 'Provide fields to update for the payment method',
      });
    }

    const { data, error } = await supabase
      .from('customer_payment_methods')
      .update(updateData)
      .eq('id', id)
      .eq('customer_id', req.userId)
      .select('id, type, provider, last_four_digits, expiry_date, phone_country_code, phone_number, is_default, is_active, created_at, updated_at')
      .single();

    if (error) {
      console.error('update payment-method error:', error);
      throw new Error(error.message || 'Failed to update payment method');
    }

    return res.json(data);
  } catch (error) {
    console.error('patch /users/me/payment-methods/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update payment method',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /users/me/payment-methods/:id — delete a payment method for the current customer
app.delete('/users/me/payment-methods/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { error } = await supabase
      .from('customer_payment_methods')
      .delete()
      .eq('id', id)
      .eq('customer_id', req.userId);

    if (error) {
      console.error('delete payment-method error:', error);
      throw new Error(error.message || 'Failed to delete payment method');
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('delete /users/me/payment-methods/:id error:', error);
    return res.status(500).json({
      error: 'Failed to delete payment method',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/payment-methods/:id/default — mark one payment method as default
app.post('/users/me/payment-methods/:id/default', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    // Clear existing defaults
    const { error: clearError } = await supabase
      .from('customer_payment_methods')
      .update({ is_default: false })
      .eq('customer_id', req.userId);

    if (clearError) {
      console.error('clear default payment-method error:', clearError);
      throw new Error(clearError.message || 'Failed to clear default payment method');
    }

    // Set selected as default
    const { data, error } = await supabase
      .from('customer_payment_methods')
      .update({ is_default: true })
      .eq('id', id)
      .eq('customer_id', req.userId)
      .select('id, type, provider, last_four_digits, expiry_date, phone_country_code, phone_number, is_default, is_active, created_at, updated_at')
      .single();

    if (error) {
      console.error('set default payment-method error:', error);
      throw new Error(error.message || 'Failed to set default payment method');
    }

    return res.json(data);
  } catch (error) {
    console.error('post /users/me/payment-methods/:id/default error:', error);
    return res.status(500).json({
      error: 'Failed to set default payment method',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /users/me/favorites — favorite stores for the current customer
app.get('/users/me/favorites', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const { data, error } = await supabase
      .from('customer_favorites')
      .select(
        `
          id,
          store_id,
          created_at,
          stores (
            id,
            store_name,
            logo,
            rating,
            total_reviews,
            city
          )
        `,
      )
      .eq('customer_id', req.userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('get favorites error:', error);
      throw new Error(error.message || 'Failed to load favorites');
    }

    return res.json({ favorites: data || [] });
  } catch (error) {
    console.error('get /users/me/favorites error:', error);
    return res.status(500).json({
      error: 'Failed to load favorites',
      details: error.message || 'Please try again later',
    });
  }
});

// POST /users/me/favorites — add a favorite store for the current customer
app.post('/users/me/favorites', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { store_id } = req.body || {};

    if (!store_id) {
      return res.status(400).json({
        error: 'Missing required field',
        details: 'store_id is required',
      });
    }

    // Ensure a customer row exists for this user (mirrors other customer features)
    const { data: customerExisting, error: customerError } = await supabase
      .from('customers')
      .select('id')
      .eq('id', req.userId)
      .maybeSingle();

    if (customerError) {
      console.error('favorites ensure customer error:', customerError);
      throw new Error(customerError.message || 'Failed to ensure customer');
    }

    if (!customerExisting) {
      const { error: insertCustomerError } = await supabase
        .from('customers')
        .insert({ id: req.userId })
        .select('id')
        .single();
      if (insertCustomerError) {
        console.error('favorites create customer error:', insertCustomerError);
        throw new Error(insertCustomerError.message || 'Failed to create customer');
      }
    }

    const { data, error } = await supabase
      .from('customer_favorites')
      .insert({
        customer_id: req.userId,
        store_id,
      })
      .select('id, store_id, created_at')
      .single();

    if (error) {
      // Ignore unique-constraint duplicate: treat as success
      const isUniqueViolation =
        error.code === '23505' || (error.message || '').toLowerCase().includes('unique');
      if (isUniqueViolation) {
        return res.status(200).json({
          id: null,
          store_id,
          created_at: new Date().toISOString(),
          already_exists: true,
        });
      }

      console.error('create favorite error:', error);
      throw new Error(error.message || 'Failed to create favorite');
    }

    return res.status(201).json(data);
  } catch (error) {
    console.error('post /users/me/favorites error:', error);
    return res.status(500).json({
      error: 'Failed to create favorite',
      details: error.message || 'Please try again later',
    });
  }
});

// DELETE /users/me/favorites/:id — remove a favorite store for the current customer
app.delete('/users/me/favorites/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { error } = await supabase
      .from('customer_favorites')
      .delete()
      .eq('id', id)
      .eq('customer_id', req.userId);

    if (error) {
      console.error('delete favorite error:', error);
      throw new Error(error.message || 'Failed to delete favorite');
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('delete /users/me/favorites/:id error:', error);
    return res.status(500).json({
      error: 'Failed to delete favorite',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /users/profile — update full_name, email, and optionally profile photo (auth required)
// Body: { full_name?, email?, profile_photo_base64? } (base64 data URL or raw base64 string)
app.patch('/users/profile', requireAuth, async (req, res) => {
  try {
    const { full_name, email, profile_photo_base64 } = req.body;
    const updates = {};
    if (full_name !== undefined) updates.full_name = full_name || null;
    if (email !== undefined) updates.email = email || null;

    let profilePhotoUrl = null;
    if (profile_photo_base64) {
      const base64Data = profile_photo_base64.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const contentType = profile_photo_base64.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
      profilePhotoUrl = await uploadProfilePhoto(req.userId, buffer, contentType);
      updates.profile_photo = profilePhotoUrl;
    }

    const profile = await updateProfile(req.userId, updates);
    if (profilePhotoUrl) {
      try {
        await recordCourierProfilePhotoDocument(req.userId, profilePhotoUrl);
      } catch (e) {
        console.error('courier profile photo document sync:', e?.message || e);
      }
    }
    return res.json(profile);
  } catch (error) {
    console.error('update profile error:', error);
    return res.status(500).json({
      error: 'Failed to update profile',
      details: error.message || 'Please try again later',
    });
  }
});

// ========== Admin Dashboard API (require ADMIN_API_KEY) ==========

app.get('/admin/session', requireAdmin, (req, res) => {
  return res.json({
    role: req.dashboardRole,
    sections: DASHBOARD_SECTIONS[req.dashboardRole] || [],
  });
});

// POST /admin/create-user { phone, name, role, password }
// Creates a new user directly (bypasses OTP) — admin use only.
app.post('/admin/create-user', requireAdmin, async (req, res) => {
  try {
    const { phone, name, role, password } = req.body;
    const missing = ['phone', 'role', 'password'].filter(f => !req.body[f]);
    if (missing.length) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }
    const validRoles = ['customer', 'merchant', 'courier'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: `Invalid role. Must be one of: ${validRoles.join(', ')}` });
    }

    // Check if phone is already registered
    const existing = await checkPhoneRegistered(phone);
    let userId;
    if (existing.registered) {
      return res.status(409).json({ error: 'A user with this phone number already exists.' });
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      phone,
      password,
      phone_confirm: true,
    });
    if (authError) {
      if (authError.code === 'phone_exists') {
        const match = await findAuthUserByPhone(phone);
        if (match) {
          await supabaseAdmin.auth.admin.deleteUser(match.id);
        }
        const { data: retryData, error: retryError } = await supabaseAdmin.auth.admin.createUser({
          phone,
          password,
          phone_confirm: true,
        });
        if (retryError) throw retryError;
        userId = retryData.user.id;
      } else {
        throw authError;
      }
    } else {
      userId = authData.user.id;
    }

    await ensureUserProfile({ userId, email: null, phone, fullName: name || '', role, password });

    return res.status(201).json({ success: true, userId, phone, name: name || '', role });
  } catch (error) {
    console.error('admin/create-user error:', error);
    return res.status(500).json({ error: 'Failed to create user', details: error.message });
  }
});

app.get('/admin/stats', requireAdmin, async (req, res) => {
  try {
    const stats = await getAdminStats();
    return res.json(stats);
  } catch (error) {
    console.error('admin/stats error:', error);
    return res.status(500).json({ error: 'Failed to load stats', details: error.message || 'Try again later' });
  }
});

app.get('/admin/stats/charts', requireAdmin, async (req, res) => {
  try {
    const charts = await getAdminStatsCharts();
    return res.json(charts);
  } catch (error) {
    console.error('admin/stats/charts error:', error);
    return res.status(500).json({ error: 'Failed to load chart data', details: error.message || 'Try again later' });
  }
});

app.get('/admin/users', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const role = req.query.role || undefined;
    const search = req.query.search || undefined;
    const result = await getAdminUsers({ limit, offset, role, search });
    return res.json(result);
  } catch (error) {
    console.error('admin/users error:', error);
    return res.status(500).json({ error: 'Failed to load users', details: error.message || 'Try again later' });
  }
});

// DELETE /admin/users/:id, DELETE /admin/stores/:id and GET /admin/delete-preview:
// permanent deletes with everything linked, orders included (src/adminDelete.js).
registerAdminDeleteRoutes(app, requireAdmin);

// PATCH /admin/users/:id/suspend — suspend or unsuspend a user
/**
 * POST /admin/users/:id/wallet-credit — put promotional balance into a
 * customer's DOT wallet.
 *
 * Body: { amount, reason? }
 *
 * Admin only. The role matrix already refuses every non-GET under /admin/users
 * for accountant and sales_marketing, so this needs no extra gate — but it is
 * money, so it is worth saying out loud that that is what is holding the door.
 *
 * The insert goes through credit_customer_wallet() rather than reading the
 * balance here and writing it back. This wallet stores a running balance, so
 * read-then-write loses money if anything else touches the same wallet in
 * between — and checkout writes to the same table, so an admin crediting an
 * account while the customer is paying is a real sequence, not a theoretical
 * one.
 */
app.post('/admin/users/:id/wallet-credit', requireAdmin, async (req, res) => {
  try {
    const { amount, reason } = req.body || {};
    const result = await creditCustomerWallet({ userId: req.params.id, amount, reason });

    try {
      await insertUserNotification(supabase, {
        userId: req.params.id,
        title: 'Credit added to your wallet',
        message: [result.note ? '${amount} has been added to your DOT wallet. {note}' : '${amount} has been added to your DOT wallet.', { amount: result.amount.toFixed(2), note: result.note }],
        type: 'payment',
        audience: 'customer',
        data: { type: 'promo_credit', amount: result.amount },
      });
    } catch (notifyErr) {
      // The money is already in. Failing the call here would invite a retry
      // that credits them a second time.
      console.error('promo credit notification failed (non-fatal):', notifyErr);
    }

    // A durable record in the Render logs. Dashboard auth is a shared role key,
    // so there is no individual to attribute this to — the role and the calling
    // address are the most that can honestly be captured. Named accounts would
    // change that; see src/adminAuth.js, currently unwired.
    console.log('[promo-credit] %s', JSON.stringify({
      at: new Date().toISOString(),
      by_role: req.dashboardRole || 'unknown',
      ip: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null,
      customer_id: req.params.id,
      customer: result.customer.name || result.customer.phone || null,
      amount: result.amount,
      reason: result.note || null,
      balance_after: result.newBalance,
      transaction_id: result.transaction?.id || null,
    }));

    return res.json(result);
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message, details: error.details });
    }
    console.error('post /admin/users/:id/wallet-credit error:', error);
    return res.status(500).json({
      error: 'Failed to credit wallet',
      details: error.message || 'Please try again later',
    });
  }
});

/**
 * POST /admin/users/:id/wallet-debit — take balance out of one wallet.
 *
 * Body: { amount, reason?, wallet } where wallet is customer, merchant, or courier.
 * Refuses an amount larger than the current balance.
 */
app.post('/admin/users/:id/wallet-debit', requireAdmin, async (req, res) => {
  try {
    const { amount, reason, wallet } = req.body || {};
    const result = await debitUserWallet({ userId: req.params.id, amount, reason, wallet });

    try {
      await insertUserNotification(supabase, {
        userId: req.params.id,
        title: 'Amount deducted from your wallet',
        message: [result.note ? '${amount} was deducted from your {wallet} wallet. {note}' : '${amount} was deducted from your {wallet} wallet.', { amount: result.amount.toFixed(2), wallet: [result.wallet], note: result.note }],
        type: 'payment',
        audience: result.wallet,
        data: { type: 'admin_debit', amount: result.amount, wallet: result.wallet },
      });
    } catch (notifyErr) {
      console.error('wallet debit notification failed (non-fatal):', notifyErr);
    }

    console.log('[wallet-debit] %s', JSON.stringify({
      at: new Date().toISOString(),
      by_role: req.dashboardRole || 'unknown',
      ip: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null,
      user_id: req.params.id,
      user: result.customer.name || result.customer.phone || null,
      wallet: result.wallet,
      amount: result.amount,
      reason: result.note || null,
      balance_after: result.newBalance,
      transaction_id: result.transaction?.id || null,
    }));

    return res.json(result);
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message, details: error.details });
    }
    console.error('post /admin/users/:id/wallet-debit error:', error);
    return res.status(500).json({
      error: 'Failed to deduct from wallet',
      details: error.message || 'Please try again later',
    });
  }
});

app.patch('/admin/users/:id/suspend', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { suspend } = req.body;
    if (!id) return res.status(400).json({ error: 'User ID required' });
    const { error } = await supabase
      .from('user_profiles')
      .update({ is_suspended: !!suspend })
      .eq('id', id);
    if (error) throw error;
    return res.json({ success: true, is_suspended: !!suspend });
  } catch (error) {
    console.error('admin suspend user error:', error);
    return res.status(500).json({ error: 'Failed to update user', details: error.message || 'Try again later' });
  }
});

/**
 * Reads the shared list filters off a query string.
 *
 * `to` is widened to the end of that day. A date input yields 2026-09-02, which
 * as a timestamp means midnight — so "up to the 2nd" would silently exclude
 * everything that happened on the 2nd, which is the whole day the operator was
 * asking about.
 */
function orderListFilters(query) {
  const to = query.to
    ? (/^\d{4}-\d{2}-\d{2}$/.test(query.to) ? `${query.to}T23:59:59.999` : query.to)
    : undefined;
  return {
    status: query.status || undefined,
    storeId: query.store_id || undefined,
    from: query.from || undefined,
    to,
    sort: query.sort || undefined,
    dir: query.dir === 'asc' ? 'asc' : 'desc',
  };
}

app.get('/admin/orders', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminOrders({ limit, offset, ...orderListFilters(req.query) });
    return res.json(result);
  } catch (error) {
    console.error('admin/orders error:', error);
    return res.status(500).json({ error: 'Failed to load orders', details: error.message || 'Try again later' });
  }
});

/**
 * GET /admin/orders/export — the filtered orders as a CSV download.
 *
 * Exports what the filters select, not the page being viewed: an export that
 * only covered the visible 25 rows would be quietly wrong every time someone
 * exported a month.
 */
app.get('/admin/orders/export', requireAdmin, async (req, res) => {
  try {
    const { orders, total, truncated } = await getAdminOrdersForExport(orderListFilters(req.query));
    const stamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dot-orders-${stamp}.csv"`);
    // Lets the dashboard warn that the file is short of the full match.
    res.setHeader('X-Total-Rows', String(total));
    res.setHeader('X-Truncated', truncated ? 'true' : 'false');
    res.setHeader('Access-Control-Expose-Headers', 'X-Total-Rows, X-Truncated');

    if (truncated) {
      console.warn(`admin/orders/export: ${total} rows matched, capped at ${ORDER_EXPORT_MAX}`);
    }
    // BOM so Excel reads it as UTF-8; without it accented names arrive mangled.
    return res.send('\uFEFF' + ordersToCsv(orders));
  } catch (error) {
    console.error('admin/orders/export error:', error);
    return res.status(500).json({ error: 'Failed to export orders', details: error.message || 'Try again later' });
  }
});

// POST /admin/orders/:id/refund — manual admin-issued refund to the
// customer's wallet. The normal cancel flow (POST /orders/:id/cancel)
// already auto-refunds paid orders the customer cancels themselves before
// the merchant accepts — this is the manual override for everything else:
// re-issuing a refund that failed, a partial refund for a wrong/missing
// item, or refunding an order an admin reviewed after seeing it was
// cancelled some other way. List cancelled orders first via
// GET /admin/orders?status=cancelled to find what needs a look.
app.post('/admin/orders/:id/refund', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { amount, reason } = req.body || {};

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id, order_number, customer_id, total_amount, payment_status, status')
      .eq('id', id)
      .maybeSingle();
    if (orderError) throw new Error(orderError.message || 'Failed to load order');
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const orderTotal = Number(order.total_amount) || 0;
    const refundAmount = amount != null ? Math.round(Number(amount) * 100) / 100 : orderTotal;
    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      return res.status(400).json({ error: 'Invalid amount', details: 'amount must be > 0' });
    }

    const prevBalance = await getWalletBalance(order.customer_id, 'customer');
    const newBalance = Math.round((prevBalance + refundAmount) * 100) / 100;

    const { data: refundTx, error: refundError } = await supabase
      .from('wallet_transactions')
      .insert({
        user_id: order.customer_id,
        user_type: 'customer',
        transaction_type: 'refund',
        amount: refundAmount,
        balance_after: newBalance,
        description: reason
          ? `Admin refund: order ${order.order_number} — ${reason}`
          : `Admin refund: order ${order.order_number}`,
        reference_id: order.id,
        status: 'completed',
      })
      .select('*')
      .single();
    if (refundError) throw new Error(refundError.message || 'Failed to issue refund');

    // Only flip payment_status for a full refund — a partial refund (e.g.
    // one missing item) shouldn't make an otherwise-fulfilled order look
    // fully reversed.
    const isFullRefund = refundAmount >= orderTotal - 0.01;
    if (isFullRefund && order.payment_status !== 'refunded') {
      await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', order.id);
    }

    try {
      await insertUserNotification(supabase, {
        userId: order.customer_id,
        title: 'Refund issued',
        message: ["You've been refunded ${amount} for order {number}.", { amount: refundAmount.toFixed(2), number: order.order_number }],
        type: 'payment',
        referenceId: order.id,
        audience: 'customer',
        data: { type: 'admin_refund', orderId: order.id, amount: refundAmount },
      });
    } catch (notifyErr) {
      console.error('admin refund notification failed (non-fatal):', notifyErr);
    }

    return res.json({ refund: refundTx, newBalance, fullRefund: isFullRefund });
  } catch (error) {
    console.error('post /admin/orders/:id/refund error:', error);
    return res.status(500).json({
      error: 'Failed to issue refund',
      details: error.message || 'Please try again later',
    });
  }
});

app.get('/admin/deliveries', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminDeliveries({ limit, offset });
    return res.json(result);
  } catch (error) {
    console.error('admin/deliveries error:', error);
    return res.status(500).json({ error: 'Failed to load deliveries', details: error.message || 'Try again later' });
  }
});

app.get('/admin/payments', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminPayments({ limit, offset });
    return res.json(result);
  } catch (error) {
    console.error('admin/payments error:', error);
    return res.status(500).json({ error: 'Failed to load payments', details: error.message || 'Try again later' });
  }
});

app.get('/admin/stores', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminStores({ limit, offset });
    return res.json(result);
  } catch (error) {
    console.error('admin/stores error:', error);
    return res.status(500).json({ error: 'Failed to load stores', details: error.message || 'Try again later' });
  }
});

app.get('/admin/merchants', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminMerchants({ limit, offset });
    return res.json(result);
  } catch (error) {
    console.error('admin/merchants error:', error);
    return res.status(500).json({ error: 'Failed to load merchants', details: error.message || 'Try again later' });
  }
});

// PATCH /admin/merchants/:id — set merchant is_verified (admin only)
app.patch('/admin/merchants/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { is_verified } = req.body || {};
    if (typeof is_verified !== 'boolean') {
      return res.status(400).json({ error: 'Bad request', details: 'Body must include is_verified (boolean)' });
    }
    const { data, error } = await supabase
      .from('merchants')
      .update({ is_verified })
      .eq('id', id)
      .select('id, business_name, is_verified')
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to update merchant');
    if (!data) return res.status(404).json({ error: 'Merchant not found' });
    return res.json(data);
  } catch (error) {
    console.error('PATCH admin/merchants error:', error);
    return res.status(500).json({ error: error.message || 'Failed to update merchant' });
  }
});

// POST /admin/couriers/internal — DOT staff create a rider account themselves.
// The rider logs in with the phone and password given here. Job payouts stay
// off because DOT pays them, not each delivery.
app.post('/admin/couriers/internal', requireAdmin, async (req, res) => {
  try {
    const courier = await createInternalCourier(req.body || {});
    return res.status(201).json({ courier });
  } catch (error) {
    console.error('admin/couriers/internal error:', error);
    return res.status(error.status || 500).json({
      error: error.message || 'Failed to create internal rider',
    });
  }
});

// POST /admin/couriers/:id/pin { pin } — set a new sign-in PIN for one of
// DOT's own couriers (e.g. the rider forgot it). Their account email is the
// DOT inbox, so this saves passing a reset code on to them.
app.post('/admin/couriers/:id/pin', requireAdmin, async (req, res) => {
  try {
    const problem = pinProblem(req.body?.pin);
    if (problem) return res.status(400).json({ error: problem });
    const { data: courier, error } = await supabase
      .from('couriers')
      .select('id, payouts_enabled')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!courier) return res.status(404).json({ error: 'Courier not found' });
    if (courier.payouts_enabled !== false) {
      return res.status(403).json({
        error: 'Only DOT couriers',
        details: 'Other couriers reset their own PIN from the sign-in screen.',
      });
    }
    await setAccountPin(courier.id, String(req.body.pin));
    return res.json({ success: true });
  } catch (error) {
    console.error('admin/couriers/:id/pin error:', error);
    return res.status(500).json({ error: 'Failed to set the PIN' });
  }
});

app.get('/admin/couriers', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = await getAdminCouriers({ limit, offset });
    return res.json(result);
  } catch (error) {
    console.error('admin/couriers error:', error);
    return res.status(500).json({ error: 'Failed to load couriers', details: error.message || 'Try again later' });
  }
});

registerBroadcastRoutes(app, requireAdmin);
registerScheduledNotificationRoutes(app, requireAdmin);
registerPlatformSettingsRoutes(app, requireAdmin);
setTeamAlertSupabase(supabase);
registerTeamAlertRoutes(app, requireAdmin);
registerCashOrderRoutes(app, requireAdmin, () => supabase);
registerDeliveryCodeRoutes(app, requireAdmin);
registerVariantLibraryRoutes(app, { requireAdmin, requireAuth });
registerStoreBranchRoutes(app, { supabase, requireAuth, requireAdmin });

// POST /admin/discount-codes — create a code.
// The code itself is generated by the server; admins only configure its rules.
// Body: { discount_type: 'percent'|'fixed', value, max_redemptions?, per_customer_limit?, expires_at? }
app.post('/admin/discount-codes', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const {
      discount_type,
      value,
      max_redemptions = null,
      per_customer_limit = 1,
      expires_at = null,
    } = req.body || {};

    if (!['percent', 'fixed'].includes(discount_type)) {
      return res.status(400).json({ error: "discount_type must be 'percent' or 'fixed'" });
    }
    const numValue = Number(value);
    if (!Number.isFinite(numValue) || numValue <= 0) {
      return res.status(400).json({ error: 'value must be a positive number' });
    }
    if (discount_type === 'percent' && numValue > 100) {
      return res.status(400).json({ error: 'A percent code cannot exceed 100' });
    }

    let data = null;
    let error = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await supabase
        .from('discount_codes')
        .insert({
          code: generateDiscountCode(),
          discount_type,
          value: numValue,
          max_redemptions: max_redemptions != null ? Number(max_redemptions) : null,
          per_customer_limit: Math.max(1, parseInt(per_customer_limit, 10) || 1),
          expires_at: expires_at || null,
        })
        .select('*')
        .single();
      data = result.data;
      error = result.error;
      if (!error || error.code !== '23505') break;
    }

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'That code already exists' });
      }
      throw new Error(error.message || 'Failed to create discount code');
    }
    return res.status(201).json({ discountCode: data });
  } catch (error) {
    console.error('post /admin/discount-codes error:', error);
    return res.status(500).json({
      error: 'Failed to create discount code',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /admin/discount-codes — list all codes with their redemption counts.
app.get('/admin/discount-codes', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: codes, error } = await supabase
      .from('discount_codes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load discount codes');

    const { data: redemptions, error: redemptionsError } = await supabase
      .from('discount_code_redemptions')
      .select('code_id');
    if (redemptionsError) throw new Error(redemptionsError.message || 'Failed to load redemptions');

    const countByCode = {};
    for (const r of redemptions || []) {
      countByCode[r.code_id] = (countByCode[r.code_id] || 0) + 1;
    }

    const withCounts = (codes || []).map((c) => ({ ...c, times_redeemed: countByCode[c.id] || 0 }));
    return res.json({ discountCodes: withCounts });
  } catch (error) {
    console.error('get /admin/discount-codes error:', error);
    return res.status(500).json({
      error: 'Failed to load discount codes',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /admin/discount-codes/:id/redemptions — paper trail: who used this code, on which order, when
app.get('/admin/discount-codes/:id/redemptions', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: redemptions, error } = await supabase
      .from('discount_code_redemptions')
      .select('id, customer_id, order_id, discount_amount, redeemed_at, orders ( order_number )')
      .eq('code_id', id)
      .order('redeemed_at', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load redemptions');

    const customerIds = [...new Set((redemptions || []).map((r) => r.customer_id).filter(Boolean))];
    let profilesById = {};
    if (customerIds.length > 0) {
      const { data: profiles } = await supabase
        .from('user_profiles')
        .select('id, full_name, phone')
        .in('id', customerIds);
      profilesById = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    }

    const shaped = (redemptions || []).map((r) => {
      const profile = profilesById[r.customer_id] || null;
      return {
        id: r.id,
        discount_amount: r.discount_amount,
        redeemed_at: r.redeemed_at,
        order_number: r.orders?.order_number || null,
        customer: profile
          ? { id: profile.id, full_name: profile.full_name || null, phone: profile.phone || null }
          : { id: r.customer_id, full_name: null, phone: null },
      };
    });

    return res.json({ redemptions: shaped });
  } catch (error) {
    console.error('get /admin/discount-codes/:id/redemptions error:', error);
    return res.status(500).json({
      error: 'Failed to load redemption history',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /admin/discount-codes/:id — update or deactivate a code.
app.patch('/admin/discount-codes/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { is_active, max_redemptions, per_customer_limit, expires_at } = req.body || {};

    const update = {};
    if (is_active !== undefined) update.is_active = !!is_active;
    if (max_redemptions !== undefined) update.max_redemptions = max_redemptions != null ? Number(max_redemptions) : null;
    if (per_customer_limit !== undefined) update.per_customer_limit = Math.max(1, parseInt(per_customer_limit, 10) || 1);
    if (expires_at !== undefined) update.expires_at = expires_at || null;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    const { data, error } = await supabase
      .from('discount_codes')
      .update(update)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to update discount code');
    if (!data) return res.status(404).json({ error: 'Discount code not found' });
    return res.json({ discountCode: data });
  } catch (error) {
    console.error('patch /admin/discount-codes/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update discount code',
      details: error.message || 'Please try again later',
    });
  }
});

// GET /admin/withdrawals/pending-count — the number on the dashboard's
// Withdrawals menu item, polled every 30s, so it skips the account lookups.
app.get('/admin/withdrawals/pending-count', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { count, error } = await supabase
      .from('withdrawal_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (error) throw new Error(error.message || 'Failed to count withdrawal requests');
    return res.json({ count: count || 0 });
  } catch (error) {
    console.error('get /admin/withdrawals/pending-count error:', error);
    return res.status(500).json({ error: 'Failed to count withdrawal requests' });
  }
});

// GET /admin/withdrawals — review queue for withdrawal requests (?status=pending|approved|rejected|paid)
app.get('/admin/withdrawals', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const status = req.query.status ? String(req.query.status) : null;
    let query = supabase
      .from('withdrawal_requests')
      .select('*, user_profiles ( full_name, phone, email )')
      .order('created_at', { ascending: false })
      .limit(200);
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw new Error(error.message || 'Failed to load withdrawal requests');

    // Where to send each open request. Looked up live rather than stored, so
    // it follows an account the user corrects while the request is waiting.
    const requests = data || [];
    const destinations = new Map();
    await Promise.all(
      [...new Set(requests.filter((r) => ['pending', 'approved'].includes(r.status)).map((r) => `${r.user_id}:${r.role}:${r.branch_id || ''}`))]
        .map(async (key) => {
          const [userId, role, branchId] = key.split(':');
          destinations.set(key, await payoutDestinationFor(supabase, userId, role, branchId || null));
        }),
    );
    for (const r of requests) r.payout_destination = destinations.get(`${r.user_id}:${r.role}:${r.branch_id || ''}`) || null;

    return res.json({ requests });
  } catch (error) {
    console.error('get /admin/withdrawals error:', error);
    return res.status(500).json({
      error: 'Failed to load withdrawal requests',
      details: error.message || 'Please try again later',
    });
  }
});

// PATCH /admin/withdrawals/:id — approve/reject/mark-paid, by an admin or
// accountant. pending → approved | rejected | paid, approved → paid | rejected.
// Rejecting refunds the reserved amount back to the user's wallet;
// approve/paid record that staff sent (or will send) the money outside the app.
app.patch('/admin/withdrawals/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { status, admin_note } = req.body || {};
    const validStatuses = ['approved', 'rejected', 'paid'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status', details: `status must be one of: ${validStatuses.join(', ')}` });
    }

    const { data: reqRow, error: reqError } = await supabase
      .from('withdrawal_requests')
      .select('id, user_id, role, amount, status')
      .eq('id', id)
      .maybeSingle();
    if (reqError) throw new Error(reqError.message || 'Failed to load withdrawal request');
    if (!reqRow) return res.status(404).json({ error: 'Withdrawal request not found' });

    const fromStatuses = status === 'approved' ? ['pending'] : ['pending', 'approved'];
    const { data: updated, error: updateError } = await supabase
      .from('withdrawal_requests')
      .update({ status, admin_note: admin_note || null, processed_at: new Date().toISOString() })
      .eq('id', id)
      .in('status', fromStatuses)
      .select('*')
      .maybeSingle();
    if (updateError) throw new Error(updateError.message || 'Failed to update withdrawal request');
    if (!updated) {
      return res.status(409).json({ error: 'Already processed', details: 'This request was already reviewed.' });
    }

    if (status === 'rejected') {
      const prevBalance = await getWalletBalance(reqRow.user_id, reqRow.role);
      const newBalance = Math.round((prevBalance + Number(reqRow.amount)) * 100) / 100;
      await supabase.from('wallet_transactions').insert({
        user_id: reqRow.user_id,
        user_type: reqRow.role,
        transaction_type: 'refund',
        amount: Number(reqRow.amount),
        balance_after: newBalance,
        description: 'Withdrawal request declined — funds returned to wallet',
        reference_id: reqRow.id,
        status: 'completed',
      });
    }

    try {
      const titleByStatus = {
        approved: 'Withdrawal approved',
        rejected: 'Withdrawal declined',
        paid: 'Withdrawal paid',
      };
      const bodyByStatus = {
        approved: ['Your withdrawal of ${amount} was approved and is being processed.', { amount: Number(reqRow.amount).toFixed(2) }],
        rejected: admin_note
          ? ['Your withdrawal of ${amount} was declined: {note}. The amount has been returned to your wallet.', { amount: Number(reqRow.amount).toFixed(2), note: admin_note }]
          : ['Your withdrawal of ${amount} was declined. The amount has been returned to your wallet.', { amount: Number(reqRow.amount).toFixed(2) }],
        paid: ['Your withdrawal of ${amount} has been paid out.', { amount: Number(reqRow.amount).toFixed(2) }],
      };
      await insertUserNotification(supabase, {
        userId: reqRow.user_id,
        title: titleByStatus[status],
        message: bodyByStatus[status],
        type: 'payment',
        referenceId: reqRow.id,
        audience: reqRow.role,
        data: { type: 'withdrawal_status', withdrawalId: reqRow.id, status },
      });
    } catch (notifyErr) {
      console.error('withdrawal status notification failed (non-fatal):', notifyErr);
    }

    if (status === 'paid' && quickbooksService.isConfigured()) {
      quickbooksService.syncWithdrawal(updated).catch((err) => {
        console.error('QuickBooks withdrawal sync failed (non-fatal):', err.message);
      });
    }

    return res.json({ request: updated });
  } catch (error) {
    console.error('patch /admin/withdrawals/:id error:', error);
    return res.status(500).json({
      error: 'Failed to update withdrawal request',
      details: error.message || 'Please try again later',
    });
  }
});

// ─── QuickBooks Online integration ──────────────────────────────────────────
// One QuickBooks company connection for the whole business. Only the admin
// and accountant dashboard accounts can see or manage it — the sales
// dashboard account has no access to any /admin/quickbooks/* route.

// GET /admin/quickbooks/status — connection info (admin/accountant only)
app.get('/admin/quickbooks/status', requireAdmin, async (req, res) => {
  try {
    if (!quickbooksService.isConfigured()) {
      return res.json({ configured: false, connected: false });
    }
    const status = await quickbooksService.getConnectionStatus();
    return res.json({ configured: true, ...status });
  } catch (error) {
    console.error('get /admin/quickbooks/status error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks status', details: error.message });
  }
});

// GET /admin/quickbooks/connect — returns Intuit's consent-screen URL (admin/accountant).
// Returns JSON rather than a 302 because a plain browser navigation can't carry the
// x-admin-key header this route needs; the frontend fetches this, then navigates itself.
app.get('/admin/quickbooks/connect', requireAdmin, (req, res) => {
  if (!quickbooksService.isConfigured()) {
    return res.status(503).json({ error: 'QuickBooks not configured', details: 'Set QUICKBOOKS_CLIENT_ID/SECRET/REDIRECT_URI on the server' });
  }
  const url = quickbooksService.getAuthorizeUrl(req.dashboardRole);
  return res.json({ url });
});

// GET /admin/quickbooks/callback — Intuit redirects the browser here directly (no x-admin-key header
// is sent by the browser on this hop, so this route authenticates via the signed `state` param instead).
app.get('/admin/quickbooks/callback', async (req, res) => {
  const dashboardUrl = process.env.ADMIN_DASHBOARD_URL || (allowedOrigins[0] || '');
  try {
    const { code, realmId, state, error: intuitError } = req.query;
    if (intuitError) throw new Error(`QuickBooks declined the connection: ${intuitError}`);
    if (!code || !realmId || !state) throw new Error('Missing code/realmId/state from QuickBooks redirect');
    await quickbooksService.handleCallback({ code: String(code), realmId: String(realmId), state: String(state) });
    return res.redirect(`${dashboardUrl}/quickbooks?connected=1`);
  } catch (error) {
    console.error('get /admin/quickbooks/callback error:', error);
    return res.redirect(`${dashboardUrl}/quickbooks?error=${encodeURIComponent(error.message || 'connection_failed')}`);
  }
});

// POST /admin/quickbooks/disconnect
app.post('/admin/quickbooks/disconnect', requireAdmin, async (req, res) => {
  try {
    await quickbooksService.disconnect();
    return res.json({ success: true });
  } catch (error) {
    console.error('post /admin/quickbooks/disconnect error:', error);
    return res.status(500).json({ error: 'Failed to disconnect QuickBooks', details: error.message });
  }
});

// GET /admin/quickbooks/accounts — chart of accounts, for mapping dropdowns
app.get('/admin/quickbooks/accounts', requireAdmin, async (req, res) => {
  try {
    const accounts = await quickbooksService.listAccounts();
    return res.json({ accounts });
  } catch (error) {
    console.error('get /admin/quickbooks/accounts error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks accounts', details: error.message });
  }
});

// GET /admin/quickbooks/items — sales items, for mapping dropdowns
app.get('/admin/quickbooks/items', requireAdmin, async (req, res) => {
  try {
    const items = await quickbooksService.listItems();
    return res.json({ items });
  } catch (error) {
    console.error('get /admin/quickbooks/items error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks items', details: error.message });
  }
});

// GET /admin/quickbooks/customers?q=... — search QuickBooks customers, for the default-customer mapping
app.get('/admin/quickbooks/customers', requireAdmin, async (req, res) => {
  try {
    const customers = await quickbooksService.listCustomers(req.query.q ? String(req.query.q) : null);
    return res.json({ customers });
  } catch (error) {
    console.error('get /admin/quickbooks/customers error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks customers', details: error.message });
  }
});

// POST /admin/quickbooks/customers — create a QuickBooks customer (e.g. one umbrella "App Customers" record)
app.post('/admin/quickbooks/customers', requireAdmin, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'name is required' });
    const customer = await quickbooksService.createDefaultCustomer(name);
    return res.status(201).json({ customer });
  } catch (error) {
    console.error('post /admin/quickbooks/customers error:', error);
    return res.status(500).json({ error: 'Failed to create QuickBooks customer', details: error.message });
  }
});

// GET /admin/quickbooks/mappings
app.get('/admin/quickbooks/mappings', requireAdmin, async (req, res) => {
  try {
    const mappings = await quickbooksService.getMappings();
    return res.json({ mappings });
  } catch (error) {
    console.error('get /admin/quickbooks/mappings error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks mappings', details: error.message });
  }
});

// POST /admin/quickbooks/mappings — { sales_item: {id,name}, delivery_item: {...}, ... }
app.post('/admin/quickbooks/mappings', requireAdmin, async (req, res) => {
  try {
    await quickbooksService.saveMappings(req.body || {});
    const mappings = await quickbooksService.getMappings();
    return res.json({ mappings });
  } catch (error) {
    console.error('post /admin/quickbooks/mappings error:', error);
    return res.status(500).json({ error: 'Failed to save QuickBooks mappings', details: error.message });
  }
});

// GET /admin/quickbooks/sync-log — recent sync attempts (orders + withdrawals)
app.get('/admin/quickbooks/sync-log', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const log = await quickbooksService.getSyncLog({ limit });
    return res.json({ log });
  } catch (error) {
    console.error('get /admin/quickbooks/sync-log error:', error);
    return res.status(500).json({ error: 'Failed to load QuickBooks sync log', details: error.message });
  }
});

// POST /admin/quickbooks/sync/backfill — sweep recent paid orders + paid withdrawals not yet synced
app.post('/admin/quickbooks/sync/backfill', requireAdmin, async (req, res) => {
  try {
    const days = Math.min(parseInt(req.body?.days, 10) || 30, 90);
    const result = await quickbooksService.backfillSync({ days });
    return res.json(result);
  } catch (error) {
    console.error('post /admin/quickbooks/sync/backfill error:', error);
    return res.status(500).json({ error: 'Backfill sync failed', details: error.message });
  }
});

// GET /admin/payout-details — everything needed to run distributions through
// Pesepay (or any rail): each merchant/courier with earnings, their current
// wallet balance, and their saved payout destination.
app.get('/admin/payout-details', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    // Latest running balance per user from the wallet ledger
    const { data: txs, error: txError } = await supabase
      .from('wallet_transactions')
      .select('user_id, user_type, balance_after, created_at')
      .in('user_type', ['merchant', 'courier'])
      .order('created_at', { ascending: false })
      .limit(5000);
    if (txError) throw new Error(txError.message || 'Failed to load wallet ledger');

    // Keyed by "userId:role", not just userId — a single account can hold
    // both a merchant and a courier balance at once, and those are two
    // separate recipients for a payout run, not one combined figure.
    const balances = new Map(); // "userId:role" -> balance
    for (const tx of txs || []) {
      const key = `${tx.user_id}:${tx.user_type}`;
      if (!balances.has(key)) {
        balances.set(key, Number(tx.balance_after) || 0);
      }
    }

    // Default payout destinations for both roles
    const [{ data: merchantMethods }, { data: courierMethods }] = await Promise.all([
      supabase
        .from('merchant_payout_methods')
        .select('merchant_id, method_type, provider, provider_code, account_number, account_name, is_verified')
        .eq('is_default', true),
      supabase
        .from('courier_payout_methods')
        .select('courier_id, method_type, provider, provider_code, account_number, account_name')
        .eq('is_default', true),
    ]);

    const payoutByKey = new Map(); // "userId:role" -> payout method
    for (const m of merchantMethods || []) {
      payoutByKey.set(`${m.merchant_id}:merchant`, m);
    }
    for (const c of courierMethods || []) {
      payoutByKey.set(`${c.courier_id}:courier`, c);
    }

    // Every (user, role) pair with a balance or a payout method on file
    const recipientKeys = [...new Set([...balances.keys(), ...payoutByKey.keys()])];
    if (recipientKeys.length === 0) return res.json({ recipients: [] });
    const userIds = [...new Set(recipientKeys.map((k) => k.slice(0, k.lastIndexOf(':'))))];

    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, full_name, phone')
      .in('id', userIds);
    const profileById = new Map((profiles || []).map((p) => [p.id, p]));

    // Store names for merchant rows
    const { data: storeRows } = await supabase
      .from('stores')
      .select('merchant_id, store_name')
      .in('merchant_id', userIds);
    const storeByMerchant = new Map((storeRows || []).map((s) => [s.merchant_id, s.store_name]));

    const recipients = recipientKeys.map((key) => {
      const sep = key.lastIndexOf(':');
      const id = key.slice(0, sep);
      const role = key.slice(sep + 1);
      const pm = payoutByKey.get(key);
      const profile = profileById.get(id);
      const balance = balances.get(key) || 0;
      // Any commission (WEEKLY_COMMISSION_RATE, now 0%) is already deducted per-order in
      // computeSubtotalSplit() before this balance is ever credited — do not
      // subtract it again here. `balance` is the true payable amount.
      return {
        user_id: id,
        role,
        name: profile?.full_name || null,
        phone: profile?.phone || null,
        store_name: role === 'merchant' ? storeByMerchant.get(id) || null : null,
        balance,
        payable: balance,
        needs_payout_setup: !pm,
        payout: pm
          ? {
              method_type: pm.method_type,
              provider: pm.provider,
              provider_code: pm.provider_code || null,
              account_number: pm.account_number,
              account_name: pm.account_name,
            }
          : null,
      };
    });

    // Highest balances first — the ones a distribution run cares about
    recipients.sort((a, b) => b.balance - a.balance);

    return res.json({ recipients });
  } catch (error) {
    console.error('get /admin/payout-details error:', error);
    return res.status(500).json({
      error: 'Failed to load payout details',
      details: error.message || 'Please try again later',
    });
  }
});

app.get('/admin/documents/pending', requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const offset = parseInt(req.query.offset, 10) || 0;
    const { documents, total } = await getAdminPendingDocuments({ limit, offset });
    return res.json({ documents, total });
  } catch (error) {
    console.error('admin/documents/pending error:', error);
    return res
      .status(500)
      .json({ error: 'Failed to load pending documents', details: error.message || 'Try again later' });
  }
});

// "Approve Users" tab helpers
// List all pending couriers and merchants
app.get('/admin/users/pending', requireAdmin, async (req, res) => {
  try {
    const result = await getAdminPendingUsers();
    return res.json(result);
  } catch (error) {
    console.error('admin/users/pending error:', error);
    return res.status(500).json({ error: 'Failed to load pending users', details: error.message || 'Try again later' });
  }
});

// Approve a courier by ID (marks verified + approves their pending documents)
app.post('/admin/couriers/:id/approve', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const courier = await approveCourier(id);
    return res.json({ courier });
  } catch (error) {
    console.error('admin/couriers/:id/approve error:', error);
    return res.status(500).json({ error: 'Failed to approve courier', details: error.message || 'Try again later' });
  }
});

// Approve a merchant by ID (marks verified + active)
app.post('/admin/merchants/:id/approve', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const merchant = await approveMerchant(id);
    return res.json({ merchant });
  } catch (error) {
    console.error('admin/merchants/:id/approve error:', error);
    return res.status(500).json({ error: 'Failed to approve merchant', details: error.message || 'Try again later' });
  }
});

// Reject a merchant by ID
app.post('/admin/merchants/:id/reject', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const merchant = await rejectMerchant(id, reason);
    return res.json({ merchant });
  } catch (error) {
    console.error('admin/merchants/:id/reject error:', error);
    return res.status(error.status || 500).json({ error: 'Failed to reject merchant', details: error.message || 'Try again later' });
  }
});

// POST /admin/merchants/:id/onboarding — DOT staff set up (or finish setting up) a store on
// behalf of a merchant who has an account but no time/ability to do it themselves. Same body
// shape and DB-write logic as the merchant's own POST /merchants/onboarding, just admin-gated
// and targeting an explicit merchant id instead of the caller's own token subject.
app.post('/admin/merchants/:id/onboarding', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('id, role')
      .eq('id', id)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message || 'Failed to look up account');
    if (!profile) return res.status(404).json({ error: 'Account not found' });
    if (profile.role !== 'merchant') {
      return res.status(400).json({ error: 'Not a merchant account', details: 'This account is not registered as a merchant' });
    }

    const {
      businessName, businessType, storeName, ownerName, phone, email,
      address, address_line2, city, state_province, postal_code, country,
      latitude, longitude, description, operating_hours, is_open, delivery_radius_km,
      business_registration_number, tax_id,
      storeLogoBase64, storeBannerBase64, ownerIdBase64, businessCertificateBase64, proofOfAddressBase64,
    } = req.body || {};

    const data = await upsertMerchantOnboarding({
      userId: id,
      businessName, businessType, storeName, ownerName, phone, email,
      address, address_line2, city, state_province, postal_code, country,
      latitude, longitude, description, operating_hours, is_open, delivery_radius_km,
      business_registration_number, tax_id,
      storeLogoBase64, storeBannerBase64, ownerIdBase64, businessCertificateBase64, proofOfAddressBase64,
    });

    return res.status(201).json(data);
  } catch (error) {
    console.error('admin/merchants/:id/onboarding error:', error);
    return res.status(400).json({ error: error.message || 'Failed to set up store', details: error.message });
  }
});

// Reject a courier by ID
app.post('/admin/couriers/:id/reject', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const courier = await rejectCourier(id, reason);
    return res.json({ courier });
  } catch (error) {
    console.error('admin/couriers/:id/reject error:', error);
    return res.status(error.status || 500).json({ error: 'Failed to reject courier', details: error.message || 'Try again later' });
  }
});

// Detailed view of a single courier (profile + vehicles + documents)
app.get('/admin/couriers/:id/detail', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const detail = await getAdminCourierDetail(id);
    return res.json(detail);
  } catch (error) {
    console.error('admin/couriers/:id/detail error:', error);
    return res.status(500).json({ error: 'Failed to load courier', details: error.message || 'Try again later' });
  }
});

// Detailed view of a single merchant (profile + stores + documents)
app.get('/admin/merchants/:id/detail', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const detail = await getAdminMerchantDetail(id);
    return res.json(detail);
  } catch (error) {
    console.error('admin/merchants/:id/detail error:', error);
    return res.status(500).json({ error: 'Failed to load merchant', details: error.message || 'Try again later' });
  }
});

// Load reviews for a set of stores and/or couriers and attach reviewer name/phone + order number.
// Pass storeIds for merchant/store reviews, courierIds for delivery reviews (exactly one should be set).
// Returns newest-first: [{ id, rating, comment, created_at, store_id, courier_id, order_number, customer: { id, full_name, phone } }]
async function fetchReviews({ storeIds, courierIds }) {
  const ids = storeIds || courierIds;
  const column = storeIds ? 'store_id' : 'courier_id';
  if (!supabase || !Array.isArray(ids) || ids.length === 0) return [];

  const { data: reviews, error } = await supabase
    .from('reviews')
    .select('id, rating, comment, created_at, store_id, courier_id, customer_id, order_id, orders ( order_number )')
    .in(column, ids)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message || 'Failed to load reviews');

  const customerIds = [...new Set((reviews || []).map((r) => r.customer_id).filter(Boolean))];
  let profilesById = {};
  if (customerIds.length > 0) {
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, full_name, phone')
      .in('id', customerIds);
    profilesById = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
  }

  return (reviews || []).map((r) => {
    const profile = profilesById[r.customer_id] || null;
    return {
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      store_id: r.store_id,
      courier_id: r.courier_id,
      order_number: r.orders?.order_number || null,
      customer: profile
        ? { id: profile.id, full_name: profile.full_name || null, phone: profile.phone || null }
        : { id: r.customer_id, full_name: null, phone: null },
    };
  });
}

// Back-compat alias used by the merchant/admin store-review routes below.
const fetchStoreReviews = (storeIds) => fetchReviews({ storeIds });

function summarizeReviews(reviews) {
  const total = reviews.length;
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const r of reviews) {
    const rating = Math.min(5, Math.max(1, Number(r.rating) || 0));
    counts[rating] += 1;
    sum += rating;
  }
  return {
    total,
    average: total > 0 ? Math.round((sum / total) * 10) / 10 : null,
    counts,
  };
}

// GET /merchant/reviews — reviews for the logged-in merchant's stores (with reviewer name)
app.get('/merchant/reviews', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: stores, error: storesError } = await supabase
      .from('stores')
      .select('id, store_name')
      .eq('merchant_id', req.userId);
    if (storesError) throw new Error(storesError.message || 'Failed to load stores');

    const storeIds = (stores || []).map((s) => s.id);
    const storeNameById = Object.fromEntries((stores || []).map((s) => [s.id, s.store_name]));
    const reviews = (await fetchStoreReviews(storeIds)).map((r) => ({
      ...r,
      store_name: storeNameById[r.store_id] || null,
    }));

    return res.json({ reviews, summary: summarizeReviews(reviews) });
  } catch (error) {
    console.error('get /merchant/reviews error:', error);
    return res.status(500).json({ error: 'Failed to load reviews', details: error.message || 'Please try again later' });
  }
});

// ─── Merchant-to-merchant product list sharing (multi-branch chains) ────────
// One merchant (e.g. a restaurant branch) can offer to share their product
// list with another merchant. Once accepted, the recipient can import
// (copy) products they don't already have — a one-time copy, not a live
// sync — as many times as they like; already-present items (by name) are
// skipped automatically.

// GET /merchant/search-merchants?q=... — find another merchant's store to share with/from (excludes own stores)
app.get('/merchant/search-merchants', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ stores: [] });

    const { data, error } = await supabase
      .from('stores')
      .select('id, store_name, city, merchant_id, merchants!inner ( business_name, is_active, approval_status )')
      .neq('merchant_id', req.userId)
      .eq('is_active', true)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved')
      .ilike('store_name', `%${q}%`)
      .limit(20);

    if (error) throw new Error(error.message || 'Search failed');

    const stores = (data || []).map((s) => ({
      store_id: s.id,
      store_name: s.store_name,
      city: s.city,
      merchant_id: s.merchant_id,
      business_name: s.merchants?.business_name || null,
    }));
    return res.json({ stores });
  } catch (error) {
    console.error('get /merchant/search-merchants error:', error);
    return res.status(500).json({ error: 'Search failed', details: error.message || 'Please try again later' });
  }
});

// POST /merchant/share-links — offer to share a store's product list with another merchant's store
app.post('/merchant/share-links', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { from_store_id, to_store_id } = req.body || {};
    if (!from_store_id || !to_store_id) {
      return res.status(400).json({ error: 'Missing fields', details: 'from_store_id and to_store_id are required' });
    }

    const { data: fromStore, error: fromError } = await supabase
      .from('stores')
      .select('id, store_name, merchant_id')
      .eq('id', from_store_id)
      .maybeSingle();
    if (fromError || !fromStore || fromStore.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'from_store_id must be one of your own stores' });
    }

    const { data: toStore, error: toError } = await supabase
      .from('stores')
      .select('id, store_name, merchant_id')
      .eq('id', to_store_id)
      .maybeSingle();
    if (toError || !toStore) {
      return res.status(404).json({ error: 'Store not found' });
    }
    if (toStore.merchant_id === req.userId) {
      return res.status(400).json({ error: 'Invalid recipient', details: 'You cannot share with your own store' });
    }

    const { data: senderMerchant } = await supabase
      .from('merchants')
      .select('business_name')
      .eq('id', req.userId)
      .maybeSingle();

    const { data: created, error: insertError } = await supabase
      .from('merchant_share_links')
      .insert({
        from_merchant_id: req.userId,
        from_store_id,
        to_merchant_id: toStore.merchant_id,
      })
      .select('id, status, created_at')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        return res.status(409).json({ error: 'Already shared', details: 'A pending or active share already exists with this store' });
      }
      console.error('post /merchant/share-links error:', insertError);
      throw new Error(insertError.message || 'Failed to create share request');
    }

    try {
      await insertUserNotification(supabase, {
        userId: toStore.merchant_id,
        title: 'Product list share request',
        message: ['{from} wants to share their product list with {to}. Accept to import their menu items.', { from: senderMerchant?.business_name || fromStore.store_name, to: toStore.store_name }],
        type: 'system',
        referenceId: created.id,
        audience: 'merchant',
        data: { kind: 'merchant_share_request', shareLinkId: created.id },
      });
    } catch (notifyErr) {
      console.error('share-link notification failed (non-fatal):', notifyErr);
    }

    return res.status(201).json(created);
  } catch (error) {
    console.error('post /merchant/share-links error:', error);
    return res.status(500).json({ error: 'Failed to create share request', details: error.message || 'Please try again later' });
  }
});

// GET /merchant/share-links — this merchant's incoming + outgoing share requests/links
app.get('/merchant/share-links', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');

    const selectCols =
      'id, status, created_at, responded_at, from_merchant_id, from_store_id, to_merchant_id, from_store:stores!merchant_share_links_from_store_id_fkey ( store_name )';

    const [{ data: incoming, error: inError }, { data: outgoing, error: outError }] = await Promise.all([
      supabase.from('merchant_share_links').select(selectCols).eq('to_merchant_id', req.userId).order('created_at', { ascending: false }),
      supabase.from('merchant_share_links').select(selectCols).eq('from_merchant_id', req.userId).order('created_at', { ascending: false }),
    ]);
    if (inError) throw new Error(inError.message || 'Failed to load incoming share links');
    if (outError) throw new Error(outError.message || 'Failed to load outgoing share links');

    const merchantIds = [
      ...new Set([
        ...(incoming || []).map((r) => r.from_merchant_id),
        ...(outgoing || []).map((r) => r.to_merchant_id),
      ]),
    ];
    let businessNameById = {};
    if (merchantIds.length > 0) {
      const { data: merchants } = await supabase.from('merchants').select('id, business_name').in('id', merchantIds);
      businessNameById = Object.fromEntries((merchants || []).map((m) => [m.id, m.business_name]));
    }

    const shapeIncoming = (r) => ({
      id: r.id,
      status: r.status,
      created_at: r.created_at,
      responded_at: r.responded_at,
      from_merchant_id: r.from_merchant_id,
      from_store_id: r.from_store_id,
      from_store_name: r.from_store?.store_name || null,
      from_business_name: businessNameById[r.from_merchant_id] || null,
    });
    const shapeOutgoing = (r) => ({
      id: r.id,
      status: r.status,
      created_at: r.created_at,
      responded_at: r.responded_at,
      to_merchant_id: r.to_merchant_id,
      from_store_id: r.from_store_id,
      from_store_name: r.from_store?.store_name || null,
      to_business_name: businessNameById[r.to_merchant_id] || null,
    });

    return res.json({
      incoming: (incoming || []).map(shapeIncoming),
      outgoing: (outgoing || []).map(shapeOutgoing),
    });
  } catch (error) {
    console.error('get /merchant/share-links error:', error);
    return res.status(500).json({ error: 'Failed to load share links', details: error.message || 'Please try again later' });
  }
});

// Load + ownership-check a share link the current user is party to. `side` is 'to' (recipient) or 'from' (sender) or 'either'.
async function loadShareLinkForUser(linkId, userId, side = 'either') {
  const { data: link, error } = await supabase
    .from('merchant_share_links')
    .select('id, status, from_merchant_id, from_store_id, to_merchant_id, stores:stores!merchant_share_links_from_store_id_fkey ( store_name )')
    .eq('id', linkId)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Failed to load share link');
  if (!link) return { link: null, allowed: false };
  const isRecipient = link.to_merchant_id === userId;
  const isSender = link.from_merchant_id === userId;
  const allowed = side === 'to' ? isRecipient : side === 'from' ? isSender : isRecipient || isSender;
  return { link, allowed, isRecipient, isSender };
}

// POST /merchant/share-links/:id/accept — recipient accepts a pending share offer
app.post('/merchant/share-links/:id/accept', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { link, allowed } = await loadShareLinkForUser(req.params.id, req.userId, 'to');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (!allowed) return res.status(403).json({ error: 'Forbidden' });
    if (link.status !== 'pending') {
      return res.status(400).json({ error: 'Already responded', details: `This request is already ${link.status}` });
    }

    const { data: updated, error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'accepted', responded_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, status, responded_at')
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to accept share request');

    try {
      await insertUserNotification(supabase, {
        userId: link.from_merchant_id,
        title: 'Share request accepted',
        message: 'Your product list share offer was accepted. They can now import your items anytime.',
        type: 'system',
        referenceId: link.id,
        audience: 'merchant',
        data: { kind: 'merchant_share_accepted', shareLinkId: link.id },
      });
    } catch (notifyErr) {
      console.error('share-link accept notification failed (non-fatal):', notifyErr);
    }

    return res.json(updated);
  } catch (error) {
    console.error('post /merchant/share-links/:id/accept error:', error);
    return res.status(500).json({ error: 'Failed to accept share request', details: error.message || 'Please try again later' });
  }
});

// POST /merchant/share-links/:id/decline — recipient declines a pending share offer
app.post('/merchant/share-links/:id/decline', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { link, allowed } = await loadShareLinkForUser(req.params.id, req.userId, 'to');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (!allowed) return res.status(403).json({ error: 'Forbidden' });
    if (link.status !== 'pending') {
      return res.status(400).json({ error: 'Already responded', details: `This request is already ${link.status}` });
    }

    const { data: updated, error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'declined', responded_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, status, responded_at')
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to decline share request');
    return res.json(updated);
  } catch (error) {
    console.error('post /merchant/share-links/:id/decline error:', error);
    return res.status(500).json({ error: 'Failed to decline share request', details: error.message || 'Please try again later' });
  }
});

// DELETE /merchant/share-links/:id — sender cancels a pending offer, or either side unlinks an accepted share
app.delete('/merchant/share-links/:id', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { link, allowed } = await loadShareLinkForUser(req.params.id, req.userId, 'either');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (!allowed) return res.status(403).json({ error: 'Forbidden' });

    const { error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'cancelled', responded_at: new Date().toISOString() })
      .eq('id', req.params.id);
    if (updateError) throw new Error(updateError.message || 'Failed to remove share link');
    return res.json({ success: true });
  } catch (error) {
    console.error('delete /merchant/share-links/:id error:', error);
    return res.status(500).json({ error: 'Failed to remove share link', details: error.message || 'Please try again later' });
  }
});

// GET /merchant/share-links/:id/importable?target_store_id=... — products from the shared store the recipient doesn't already have
app.get('/merchant/share-links/:id/importable', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const targetStoreId = String(req.query.target_store_id || '');
    if (!targetStoreId) return res.status(400).json({ error: 'target_store_id is required' });

    const { link, allowed } = await loadShareLinkForUser(req.params.id, req.userId, 'to');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (!allowed) return res.status(403).json({ error: 'Forbidden' });
    if (link.status !== 'accepted') {
      return res.status(400).json({ error: 'Not accepted', details: 'This share request has not been accepted yet' });
    }

    const { data: targetStore, error: targetError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', targetStoreId)
      .maybeSingle();
    if (targetError || !targetStore || targetStore.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'target_store_id must be one of your own stores' });
    }

    const [{ data: sourceProducts, error: sourceError }, { data: existingProducts, error: existingError }] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, description, price, unit, image_url, is_featured, product_categories ( name )')
        .eq('store_id', link.from_store_id),
      supabase.from('products').select('name').eq('store_id', targetStoreId),
    ]);
    if (sourceError) throw new Error(sourceError.message || 'Failed to load shared products');
    if (existingError) throw new Error(existingError.message || 'Failed to load your products');

    const existingNames = new Set((existingProducts || []).map((p) => String(p.name).trim().toLowerCase()));
    const importable = (sourceProducts || []).filter((p) => !existingNames.has(String(p.name).trim().toLowerCase()));

    const groupsMap = await fetchOptionGroupsForProducts(importable.map((p) => p.id));
    const products = importable.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      unit: p.unit,
      image_url: p.image_url,
      is_featured: p.is_featured,
      category_name:
        (Array.isArray(p.product_categories) ? p.product_categories[0]?.name : p.product_categories?.name) || null,
      option_groups: groupsMap[p.id] || [],
    }));

    return res.json({ products, from_store_name: link.stores?.store_name || null });
  } catch (error) {
    console.error('get /merchant/share-links/:id/importable error:', error);
    return res.status(500).json({ error: 'Failed to load importable products', details: error.message || 'Please try again later' });
  }
});

// POST /merchant/share-links/:id/import — copy selected products (with variants) into the recipient's chosen store
app.post('/merchant/share-links/:id/import', requireAuth, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { target_store_id, product_ids } = req.body || {};
    if (!target_store_id || !Array.isArray(product_ids) || product_ids.length === 0) {
      return res.status(400).json({ error: 'Missing fields', details: 'target_store_id and product_ids[] are required' });
    }

    const { link, allowed } = await loadShareLinkForUser(req.params.id, req.userId, 'to');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (!allowed) return res.status(403).json({ error: 'Forbidden' });
    if (link.status !== 'accepted') {
      return res.status(400).json({ error: 'Not accepted', details: 'This share request has not been accepted yet' });
    }

    const { data: targetStore, error: targetError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', target_store_id)
      .maybeSingle();
    if (targetError || !targetStore || targetStore.merchant_id !== req.userId) {
      return res.status(403).json({ error: 'Forbidden', details: 'target_store_id must be one of your own stores' });
    }

    const { data: sourceProducts, error: sourceError } = await supabase
      .from('products')
      .select('id, name, description, price, unit, image_url, is_featured, product_categories ( name )')
      .eq('store_id', link.from_store_id)
      .in('id', product_ids);
    if (sourceError) throw new Error(sourceError.message || 'Failed to load shared products');

    const { data: existingProducts } = await supabase.from('products').select('name').eq('store_id', target_store_id);
    const existingNames = new Set((existingProducts || []).map((p) => String(p.name).trim().toLowerCase()));

    const groupsMap = await fetchOptionGroupsForProducts((sourceProducts || []).map((p) => p.id));

    const categoryCache = {};
    const resolveCategoryId = async (catName) => {
      if (!catName) return null;
      const key = catName.trim().toLowerCase();
      if (categoryCache[key] !== undefined) return categoryCache[key];
      const { data: existingCat } = await supabase
        .from('product_categories')
        .select('id')
        .eq('store_id', target_store_id)
        .ilike('name', catName.trim())
        .maybeSingle();
      if (existingCat) {
        categoryCache[key] = existingCat.id;
        return existingCat.id;
      }
      const { data: createdCat, error: catError } = await supabase
        .from('product_categories')
        .insert({ store_id: target_store_id, name: catName.trim() })
        .select('id')
        .single();
      if (catError) throw new Error(catError.message || 'Failed to create category');
      categoryCache[key] = createdCat.id;
      return createdCat.id;
    };

    const imported = [];
    const skipped = [];
    for (const p of sourceProducts || []) {
      if (existingNames.has(String(p.name).trim().toLowerCase())) {
        skipped.push(p.name);
        continue;
      }
      const categoryName =
        (Array.isArray(p.product_categories) ? p.product_categories[0]?.name : p.product_categories?.name) || null;
      const categoryId = await resolveCategoryId(categoryName);

      const { data: createdProduct, error: createError } = await supabase
        .from('products')
        .insert({
          store_id: target_store_id,
          category_id: categoryId,
          name: p.name,
          description: p.description,
          price: p.price,
          unit: p.unit === 'kg' ? 'kg' : 'item',
          image_url: p.image_url,
          is_available: true,
          is_featured: !!p.is_featured,
        })
        .select('id, name')
        .single();
      if (createError) {
        console.error('share import product insert error:', createError);
        continue;
      }

      const groups = groupsMap[p.id] || [];
      if (groups.length > 0) {
        await replaceProductOptionGroups(createdProduct.id, groups);
      }
      imported.push({ id: createdProduct.id, name: createdProduct.name });
    }

    return res.json({ imported, skipped });
  } catch (error) {
    console.error('post /merchant/share-links/:id/import error:', error);
    return res.status(500).json({ error: 'Failed to import products', details: error.message || 'Please try again later' });
  }
});

// ─── Admin: manage product-list sharing on any store's behalf ────────────────
// Mirrors the /merchant/share-links endpoints above, scoped by an explicit
// store id instead of the caller's own merchant id, so admin/marketing can do
// everything a store owner could here too.

// GET /admin/search-merchants?q=...&exclude_store_id=... — find a store to share with/from
app.get('/admin/search-merchants', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ stores: [] });
    const excludeStoreId = req.query.exclude_store_id ? String(req.query.exclude_store_id) : null;

    let query = supabase
      .from('stores')
      .select('id, store_name, city, merchant_id, merchants!inner ( business_name, is_active, approval_status )')
      .eq('is_active', true)
      .eq('merchants.is_active', true)
      .eq('merchants.approval_status', 'approved')
      .ilike('store_name', `%${q}%`)
      .limit(20);
    if (excludeStoreId) query = query.neq('id', excludeStoreId);

    const { data, error } = await query;
    if (error) throw new Error(error.message || 'Search failed');

    const stores = (data || []).map((s) => ({
      store_id: s.id,
      store_name: s.store_name,
      city: s.city,
      merchant_id: s.merchant_id,
      business_name: s.merchants?.business_name || null,
    }));
    return res.json({ stores });
  } catch (error) {
    console.error('get /admin/search-merchants error:', error);
    return res.status(500).json({ error: 'Search failed', details: error.message || 'Please try again later' });
  }
});

// GET /admin/stores/:storeId/share-links — this store's merchant's incoming + outgoing share requests/links
app.get('/admin/stores/:storeId/share-links', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, merchant_id')
      .eq('id', storeId)
      .maybeSingle();
    if (storeError || !store) return res.status(404).json({ error: 'Store not found' });

    const selectCols =
      'id, status, created_at, responded_at, from_merchant_id, from_store_id, to_merchant_id, from_store:stores!merchant_share_links_from_store_id_fkey ( store_name )';

    const [{ data: incoming, error: inError }, { data: outgoing, error: outError }] = await Promise.all([
      supabase.from('merchant_share_links').select(selectCols).eq('to_merchant_id', store.merchant_id).order('created_at', { ascending: false }),
      supabase.from('merchant_share_links').select(selectCols).eq('from_merchant_id', store.merchant_id).order('created_at', { ascending: false }),
    ]);
    if (inError) throw new Error(inError.message || 'Failed to load incoming share links');
    if (outError) throw new Error(outError.message || 'Failed to load outgoing share links');

    const merchantIds = [
      ...new Set([
        ...(incoming || []).map((r) => r.from_merchant_id),
        ...(outgoing || []).map((r) => r.to_merchant_id),
      ]),
    ];
    let businessNameById = {};
    if (merchantIds.length > 0) {
      const { data: merchants } = await supabase.from('merchants').select('id, business_name').in('id', merchantIds);
      businessNameById = Object.fromEntries((merchants || []).map((m) => [m.id, m.business_name]));
    }

    const shapeIncoming = (r) => ({
      id: r.id,
      status: r.status,
      created_at: r.created_at,
      responded_at: r.responded_at,
      from_merchant_id: r.from_merchant_id,
      from_store_id: r.from_store_id,
      from_store_name: r.from_store?.store_name || null,
      from_business_name: businessNameById[r.from_merchant_id] || null,
    });
    const shapeOutgoing = (r) => ({
      id: r.id,
      status: r.status,
      created_at: r.created_at,
      responded_at: r.responded_at,
      to_merchant_id: r.to_merchant_id,
      from_store_id: r.from_store_id,
      from_store_name: r.from_store?.store_name || null,
      to_business_name: businessNameById[r.to_merchant_id] || null,
    });

    return res.json({
      incoming: (incoming || []).map(shapeIncoming),
      outgoing: (outgoing || []).map(shapeOutgoing),
    });
  } catch (error) {
    console.error('get /admin/stores/:storeId/share-links error:', error);
    return res.status(500).json({ error: 'Failed to load share links', details: error.message || 'Please try again later' });
  }
});

// POST /admin/stores/:storeId/share-links — offer to share this store's product list with another store
app.post('/admin/stores/:storeId/share-links', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { to_store_id } = req.body || {};
    if (!to_store_id) return res.status(400).json({ error: 'Missing fields', details: 'to_store_id is required' });

    const { data: fromStore, error: fromError } = await supabase
      .from('stores')
      .select('id, store_name, merchant_id')
      .eq('id', storeId)
      .maybeSingle();
    if (fromError || !fromStore) return res.status(404).json({ error: 'Store not found' });

    const { data: toStore, error: toError } = await supabase
      .from('stores')
      .select('id, store_name, merchant_id')
      .eq('id', to_store_id)
      .maybeSingle();
    if (toError || !toStore) return res.status(404).json({ error: 'Recipient store not found' });
    if (toStore.merchant_id === fromStore.merchant_id) {
      return res.status(400).json({ error: 'Invalid recipient', details: 'A store cannot share with another store of the same merchant' });
    }

    const { data: senderMerchant } = await supabase
      .from('merchants')
      .select('business_name')
      .eq('id', fromStore.merchant_id)
      .maybeSingle();

    const { data: created, error: insertError } = await supabase
      .from('merchant_share_links')
      .insert({
        from_merchant_id: fromStore.merchant_id,
        from_store_id: storeId,
        to_merchant_id: toStore.merchant_id,
      })
      .select('id, status, created_at')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        return res.status(409).json({ error: 'Already shared', details: 'A pending or active share already exists with this store' });
      }
      console.error('post /admin/stores/:storeId/share-links error:', insertError);
      throw new Error(insertError.message || 'Failed to create share request');
    }

    try {
      await insertUserNotification(supabase, {
        userId: toStore.merchant_id,
        title: 'Product list share request',
        message: ['{from} wants to share their product list with {to}. Accept to import their menu items.', { from: senderMerchant?.business_name || fromStore.store_name, to: toStore.store_name }],
        type: 'system',
        referenceId: created.id,
        audience: 'merchant',
        data: { kind: 'merchant_share_request', shareLinkId: created.id },
      });
    } catch (notifyErr) {
      console.error('share-link notification failed (non-fatal):', notifyErr);
    }

    return res.status(201).json(created);
  } catch (error) {
    console.error('post /admin/stores/:storeId/share-links error:', error);
    return res.status(500).json({ error: 'Failed to create share request', details: error.message || 'Please try again later' });
  }
});

// POST /admin/share-links/:id/accept — accept a pending share offer on the recipient's behalf
app.post('/admin/share-links/:id/accept', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: link, error } = await supabase
      .from('merchant_share_links')
      .select('id, status, from_merchant_id, to_merchant_id')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load share link');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (link.status !== 'pending') {
      return res.status(400).json({ error: 'Already responded', details: `This request is already ${link.status}` });
    }

    const { data: updated, error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'accepted', responded_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, status, responded_at')
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to accept share request');

    try {
      await insertUserNotification(supabase, {
        userId: link.from_merchant_id,
        title: 'Share request accepted',
        message: 'Your product list share offer was accepted. They can now import your items anytime.',
        type: 'system',
        referenceId: link.id,
        audience: 'merchant',
        data: { kind: 'merchant_share_accepted', shareLinkId: link.id },
      });
    } catch (notifyErr) {
      console.error('share-link accept notification failed (non-fatal):', notifyErr);
    }

    return res.json(updated);
  } catch (error) {
    console.error('post /admin/share-links/:id/accept error:', error);
    return res.status(500).json({ error: 'Failed to accept share request', details: error.message || 'Please try again later' });
  }
});

// POST /admin/share-links/:id/decline — decline a pending share offer on the recipient's behalf
app.post('/admin/share-links/:id/decline', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: link, error } = await supabase
      .from('merchant_share_links')
      .select('id, status')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load share link');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (link.status !== 'pending') {
      return res.status(400).json({ error: 'Already responded', details: `This request is already ${link.status}` });
    }

    const { data: updated, error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'declined', responded_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, status, responded_at')
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to decline share request');
    return res.json(updated);
  } catch (error) {
    console.error('post /admin/share-links/:id/decline error:', error);
    return res.status(500).json({ error: 'Failed to decline share request', details: error.message || 'Please try again later' });
  }
});

// DELETE /admin/share-links/:id — cancel a pending offer, or unlink an accepted share
app.delete('/admin/share-links/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { data: link, error } = await supabase
      .from('merchant_share_links')
      .select('id')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load share link');
    if (!link) return res.status(404).json({ error: 'Share link not found' });

    const { error: updateError } = await supabase
      .from('merchant_share_links')
      .update({ status: 'cancelled', responded_at: new Date().toISOString() })
      .eq('id', req.params.id);
    if (updateError) throw new Error(updateError.message || 'Failed to remove share link');
    return res.json({ success: true });
  } catch (error) {
    console.error('delete /admin/share-links/:id error:', error);
    return res.status(500).json({ error: 'Failed to remove share link', details: error.message || 'Please try again later' });
  }
});

// GET /admin/share-links/:id/importable?target_store_id=... — products from the shared store the target store doesn't already have
app.get('/admin/share-links/:id/importable', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const targetStoreId = String(req.query.target_store_id || '');
    if (!targetStoreId) return res.status(400).json({ error: 'target_store_id is required' });

    const { data: link, error } = await supabase
      .from('merchant_share_links')
      .select('id, status, from_store_id, stores:stores!merchant_share_links_from_store_id_fkey ( store_name )')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load share link');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (link.status !== 'accepted') {
      return res.status(400).json({ error: 'Not accepted', details: 'This share request has not been accepted yet' });
    }

    const { data: targetStore, error: targetError } = await supabase
      .from('stores')
      .select('id')
      .eq('id', targetStoreId)
      .maybeSingle();
    if (targetError || !targetStore) return res.status(404).json({ error: 'Target store not found' });

    const [{ data: sourceProducts, error: sourceError }, { data: existingProducts, error: existingError }] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, description, price, unit, image_url, is_featured, product_categories ( name )')
        .eq('store_id', link.from_store_id),
      supabase.from('products').select('name').eq('store_id', targetStoreId),
    ]);
    if (sourceError) throw new Error(sourceError.message || 'Failed to load shared products');
    if (existingError) throw new Error(existingError.message || 'Failed to load target store products');

    const existingNames = new Set((existingProducts || []).map((p) => String(p.name).trim().toLowerCase()));
    const importable = (sourceProducts || []).filter((p) => !existingNames.has(String(p.name).trim().toLowerCase()));

    const groupsMap = await fetchOptionGroupsForProducts(importable.map((p) => p.id));
    const products = importable.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      price: p.price,
      unit: p.unit,
      image_url: p.image_url,
      is_featured: p.is_featured,
      category_name:
        (Array.isArray(p.product_categories) ? p.product_categories[0]?.name : p.product_categories?.name) || null,
      option_groups: groupsMap[p.id] || [],
    }));

    return res.json({ products, from_store_name: link.stores?.store_name || null });
  } catch (error) {
    console.error('get /admin/share-links/:id/importable error:', error);
    return res.status(500).json({ error: 'Failed to load importable products', details: error.message || 'Please try again later' });
  }
});

// POST /admin/share-links/:id/import — copy selected products (with variants) into a chosen target store
app.post('/admin/share-links/:id/import', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { target_store_id, product_ids } = req.body || {};
    if (!target_store_id || !Array.isArray(product_ids) || product_ids.length === 0) {
      return res.status(400).json({ error: 'Missing fields', details: 'target_store_id and product_ids[] are required' });
    }

    const { data: link, error } = await supabase
      .from('merchant_share_links')
      .select('id, status, from_store_id')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load share link');
    if (!link) return res.status(404).json({ error: 'Share link not found' });
    if (link.status !== 'accepted') {
      return res.status(400).json({ error: 'Not accepted', details: 'This share request has not been accepted yet' });
    }

    const { data: targetStore, error: targetError } = await supabase
      .from('stores')
      .select('id')
      .eq('id', target_store_id)
      .maybeSingle();
    if (targetError || !targetStore) return res.status(404).json({ error: 'Target store not found' });

    const { data: sourceProducts, error: sourceError } = await supabase
      .from('products')
      .select('id, name, description, price, unit, image_url, is_featured, product_categories ( name )')
      .eq('store_id', link.from_store_id)
      .in('id', product_ids);
    if (sourceError) throw new Error(sourceError.message || 'Failed to load shared products');

    const { data: existingProducts } = await supabase.from('products').select('name').eq('store_id', target_store_id);
    const existingNames = new Set((existingProducts || []).map((p) => String(p.name).trim().toLowerCase()));

    const groupsMap = await fetchOptionGroupsForProducts((sourceProducts || []).map((p) => p.id));

    const categoryCache = {};
    const resolveCategoryId = async (catName) => {
      if (!catName) return null;
      const key = catName.trim().toLowerCase();
      if (categoryCache[key] !== undefined) return categoryCache[key];
      const { data: existingCat } = await supabase
        .from('product_categories')
        .select('id')
        .eq('store_id', target_store_id)
        .ilike('name', catName.trim())
        .maybeSingle();
      if (existingCat) {
        categoryCache[key] = existingCat.id;
        return existingCat.id;
      }
      const { data: createdCat, error: catError } = await supabase
        .from('product_categories')
        .insert({ store_id: target_store_id, name: catName.trim() })
        .select('id')
        .single();
      if (catError) throw new Error(catError.message || 'Failed to create category');
      categoryCache[key] = createdCat.id;
      return createdCat.id;
    };

    const imported = [];
    const skipped = [];
    for (const p of sourceProducts || []) {
      if (existingNames.has(String(p.name).trim().toLowerCase())) {
        skipped.push(p.name);
        continue;
      }
      const categoryName =
        (Array.isArray(p.product_categories) ? p.product_categories[0]?.name : p.product_categories?.name) || null;
      const categoryId = await resolveCategoryId(categoryName);

      const { data: createdProduct, error: createError } = await supabase
        .from('products')
        .insert({
          store_id: target_store_id,
          category_id: categoryId,
          name: p.name,
          description: p.description,
          price: p.price,
          unit: p.unit === 'kg' ? 'kg' : 'item',
          image_url: p.image_url,
          is_available: true,
          is_featured: !!p.is_featured,
        })
        .select('id, name')
        .single();
      if (createError) {
        console.error('admin share import product insert error:', createError);
        continue;
      }

      const groups = groupsMap[p.id] || [];
      if (groups.length > 0) {
        await replaceProductOptionGroups(createdProduct.id, groups);
      }
      imported.push({ id: createdProduct.id, name: createdProduct.name });
    }

    return res.json({ imported, skipped });
  } catch (error) {
    console.error('post /admin/share-links/:id/import error:', error);
    return res.status(500).json({ error: 'Failed to import products', details: error.message || 'Please try again later' });
  }
});

// TEMPORARY one-off maintenance endpoint — fixes merchants.business_type values that were
// mistakenly saved as a business_types.id instead of its name (an admin dashboard onboarding-form
// bug, now fixed) by resolving them back to the type's name. Admin-only (not sales_marketing).
// Safe to remove once run.
app.post('/admin/maintenance/fix-business-type-uuids', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const { data: types, error: typesErr } = await supabase.from('business_types').select('id, name');
    if (typesErr) throw new Error(typesErr.message || 'Failed to load business types');
    const nameById = new Map((types || []).map((t) => [t.id, t.name]));

    const { data: merchants, error: merchErr } = await supabase.from('merchants').select('id, business_name, business_type');
    if (merchErr) throw new Error(merchErr.message || 'Failed to load merchants');

    const corrupted = (merchants || []).filter((m) => m.business_type && UUID_RE.test(m.business_type));
    const fixed = [];
    const skipped = [];
    for (const m of corrupted) {
      const resolvedName = nameById.get(m.business_type);
      if (!resolvedName) {
        skipped.push({ id: m.id, business_name: m.business_name, reason: 'no matching business_types row' });
        continue;
      }
      const { error } = await supabase.from('merchants').update({ business_type: resolvedName }).eq('id', m.id);
      if (error) {
        skipped.push({ id: m.id, business_name: m.business_name, reason: error.message });
        continue;
      }
      fixed.push({ id: m.id, business_name: m.business_name, resolved_to: resolvedName });
    }

    return res.json({ found: corrupted.length, fixed, skipped });
  } catch (error) {
    console.error('post /admin/maintenance/fix-business-type-uuids error:', error);
    return res.status(500).json({ error: 'Failed to fix business types', details: error.message || 'Try again later' });
  }
});

// ─── Admin: manage products in any merchant store ────────────────────────────
// Lets support staff add/edit products on a merchant's behalf when they're busy.

// GET /admin/stores/:storeId/products — all products in a store (incl. variants)
app.get('/admin/stores/:storeId/products', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, store_name, merchant_id')
      .eq('id', storeId)
      .maybeSingle();
    if (storeError || !store) return res.status(404).json({ error: 'Store not found' });

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, store_id, category_id, name, description, price, unit, is_available, is_featured, image_url, display_order, created_at, stock_quantity, product_categories ( name )',
      )
      .eq('store_id', storeId)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new Error(error.message || 'Failed to load products');

    const groupsMap = await fetchOptionGroupsForProducts((data || []).map((p) => p.id));
    const products = (data || []).map((p) => ({
      ...p,
      product_categories: undefined,
      category_name:
        (Array.isArray(p.product_categories)
          ? p.product_categories[0]?.name
          : p.product_categories?.name) || null,
      option_groups: groupsMap[p.id] || [],
    }));

    return res.json({ store: { id: store.id, store_name: store.store_name }, products });
  } catch (error) {
    console.error('get /admin/stores/:storeId/products error:', error);
    return res.status(500).json({ error: 'Failed to load products', details: error.message || 'Try again later' });
  }
});

// GET /admin/stores/:storeId/reviews — all reviews for a store, with reviewer identity
app.get('/admin/stores/:storeId/reviews', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, store_name, rating, total_reviews')
      .eq('id', storeId)
      .maybeSingle();
    if (storeError || !store) return res.status(404).json({ error: 'Store not found' });

    const reviews = await fetchStoreReviews([storeId]);
    return res.json({
      store: { id: store.id, store_name: store.store_name, rating: store.rating, total_reviews: store.total_reviews },
      reviews,
      summary: summarizeReviews(reviews),
    });
  } catch (error) {
    console.error('get /admin/stores/:storeId/reviews error:', error);
    return res.status(500).json({ error: 'Failed to load reviews', details: error.message || 'Try again later' });
  }
});

// GET /admin/couriers/:courierId/reviews — all delivery reviews for a courier, with reviewer identity
app.get('/admin/couriers/:courierId/reviews', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { courierId } = req.params;

    const { data: courier, error: courierError } = await supabase
      .from('couriers')
      .select('id, rating, total_deliveries, user_profiles ( full_name, phone )')
      .eq('id', courierId)
      .maybeSingle();
    if (courierError || !courier) return res.status(404).json({ error: 'Courier not found' });

    const profile = Array.isArray(courier.user_profiles) ? courier.user_profiles[0] : courier.user_profiles;
    const reviews = await fetchReviews({ courierIds: [courierId] });
    return res.json({
      courier: {
        id: courier.id,
        full_name: profile?.full_name || null,
        phone: profile?.phone || null,
        rating: courier.rating,
        total_deliveries: courier.total_deliveries,
      },
      reviews,
      summary: summarizeReviews(reviews),
    });
  } catch (error) {
    console.error('get /admin/couriers/:courierId/reviews error:', error);
    return res.status(500).json({ error: 'Failed to load reviews', details: error.message || 'Try again later' });
  }
});

// GET /admin/stores/:storeId/categories — product categories of a store
app.get('/admin/stores/:storeId/categories', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { data, error } = await supabase
      .from('product_categories')
      .select('id, name, display_order')
      .eq('store_id', storeId)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message || 'Failed to load categories');
    return res.json({ categories: data || [] });
  } catch (error) {
    console.error('get /admin/stores/:storeId/categories error:', error);
    return res.status(500).json({ error: 'Failed to load categories', details: error.message || 'Try again later' });
  }
});

// PATCH /admin/stores/:storeId/categories/:categoryId — rename or reorder a
// store's category on the merchant's behalf.
app.patch('/admin/stores/:storeId/categories/:categoryId', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId, categoryId } = req.params;
    const name = req.body?.name === undefined ? undefined : String(req.body.name).trim();
    const displayOrder = req.body?.display_order;
    const update = {};
    if (name !== undefined) {
      if (!name) return res.status(400).json({ error: 'Category name is required' });
      update.name = name;
    }
    if (displayOrder !== undefined && Number.isFinite(Number(displayOrder))) {
      update.display_order = Math.max(0, Math.floor(Number(displayOrder)));
    }
    if (!Object.keys(update).length) return res.status(400).json({ error: 'No fields to update' });
    const { data, error } = await supabase
      .from('product_categories')
      .update(update)
      .eq('id', categoryId)
      .eq('store_id', storeId)
      .select('id, name, display_order')
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to update category');
    if (!data) return res.status(404).json({ error: 'Category not found' });
    return res.json({ category: data });
  } catch (error) {
    console.error('patch /admin/stores/:storeId/categories/:categoryId error:', error);
    return res.status(500).json({ error: 'Failed to update category', details: error.message || 'Try again later' });
  }
});

// PATCH /admin/stores/:storeId/product-order { product_ids }
// PATCH /admin/stores/:storeId/category-order { category_ids }
// Save the whole order in one go: position in the list becomes display_order.
// (Swapping two numbers at a time broke when products shared a number.)
async function saveStoreDisplayOrder(table, storeId, ids) {
  const uniqueIds = [...new Set((ids || []).map(String).filter(Boolean))];
  if (!uniqueIds.length) return { error: 'Nothing to reorder', status: 400 };
  const { data: rows, error } = await supabase.from(table).select('id, display_order').eq('store_id', storeId);
  if (error) throw new Error(error.message);
  const current = new Map((rows || []).map((r) => [String(r.id), r.display_order]));
  if (uniqueIds.some((id) => !current.has(id))) return { error: 'Some items are not in this store', status: 400 };
  // Items left out of the list (none, normally) keep their place after it.
  const rest = (rows || [])
    .filter((r) => !uniqueIds.includes(String(r.id)))
    .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    .map((r) => String(r.id));
  const changed = [...uniqueIds, ...rest]
    .map((id, display_order) => ({ id, display_order }))
    .filter(({ id, display_order }) => current.get(id) !== display_order);
  const results = await Promise.all(
    changed.map(({ id, display_order }) => supabase.from(table).update({ display_order }).eq('id', id).eq('store_id', storeId)),
  );
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(failed.error.message);
  return { updated: changed.length };
}

app.patch('/admin/stores/:storeId/product-order', requireAdmin, async (req, res) => {
  try {
    const result = await saveStoreDisplayOrder('products', req.params.storeId, req.body?.product_ids);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    console.error('patch /admin/stores/:storeId/product-order error:', error);
    return res.status(500).json({ error: 'Failed to save product order', details: error.message });
  }
});

app.patch('/admin/stores/:storeId/category-order', requireAdmin, async (req, res) => {
  try {
    const result = await saveStoreDisplayOrder('product_categories', req.params.storeId, req.body?.category_ids);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    console.error('patch /admin/stores/:storeId/category-order error:', error);
    return res.status(500).json({ error: 'Failed to save category order', details: error.message });
  }
});

// POST /admin/stores/:storeId/products — create a product in any store
app.post('/admin/stores/:storeId/products', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { name, description, price, category_id, category_name, unit, image_url, is_available, is_featured, option_groups } = req.body || {};
    if (!name || price === undefined || price === null) {
      return res.status(400).json({ error: 'Missing required fields', details: 'name and price are required' });
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id')
      .eq('id', storeId)
      .maybeSingle();
    if (storeError || !store) return res.status(404).json({ error: 'Store not found' });

    let resolvedCategoryId = category_id || null;
    if (!resolvedCategoryId && category_name && String(category_name).trim()) {
      const catName = String(category_name).trim();
      const { data: existing } = await supabase
        .from('product_categories')
        .select('id')
        .eq('store_id', storeId)
        .ilike('name', catName)
        .maybeSingle();
      if (existing) {
        resolvedCategoryId = existing.id;
      } else {
        const { data: created } = await supabase
          .from('product_categories')
          .insert({ store_id: storeId, name: catName })
          .select('id')
          .single();
        if (created) resolvedCategoryId = created.id;
      }
    }

    const insert = {
      store_id: storeId,
      name: String(name).trim(),
      description: description ? String(description).trim() : null,
      price: Number(price),
      unit: unit === 'kg' ? 'kg' : 'item',
      image_url: image_url ? String(image_url).trim() : null,
      is_available: is_available !== false,
      is_featured: !!is_featured,
    };
    if (resolvedCategoryId) insert.category_id = resolvedCategoryId;

    const { data: created, error: insertError } = await supabase
      .from('products')
      .insert(insert)
      .select('id, store_id, name, description, price, unit, image_url, is_available, is_featured, category_id')
      .single();
    if (insertError) throw new Error(insertError.message || 'Failed to create product');

    if (Array.isArray(option_groups)) {
      await replaceProductOptionGroups(created.id, option_groups);
    }
    const groupsMap = await fetchOptionGroupsForProducts([created.id]);
    return res.status(201).json({ ...created, option_groups: groupsMap[created.id] || [] });
  } catch (error) {
    console.error('post /admin/stores/:storeId/products error:', error);
    return res.status(500).json({ error: 'Failed to create product', details: error.message || 'Try again later' });
  }
});

// PATCH /admin/products/:id — update any product
app.patch('/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, store_id')
      .eq('id', id)
      .maybeSingle();
    if (productError) throw new Error(productError.message || 'Failed to load product');
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const { name, description, price, is_available, is_featured, image_url, category_id, category_name, unit, option_groups, display_order } = req.body || {};

    let resolvedCategoryId = category_id !== undefined ? (category_id || null) : undefined;
    if (resolvedCategoryId === undefined && category_name !== undefined && String(category_name || '').trim()) {
      const catName = String(category_name).trim();
      const { data: existing } = await supabase
        .from('product_categories')
        .select('id')
        .eq('store_id', product.store_id)
        .ilike('name', catName)
        .maybeSingle();
      if (existing) {
        resolvedCategoryId = existing.id;
      } else {
        const { data: created } = await supabase
          .from('product_categories')
          .insert({ store_id: product.store_id, name: catName })
          .select('id')
          .single();
        if (created) resolvedCategoryId = created.id;
      }
    }

    const update = {};
    if (name !== undefined) update.name = String(name).trim();
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (price !== undefined && price !== null && price !== '') update.price = Number(price);
    if (is_available !== undefined) update.is_available = !!is_available;
    if (is_featured !== undefined) update.is_featured = !!is_featured;
    if (image_url !== undefined) update.image_url = image_url ? String(image_url).trim() : null;
    if (resolvedCategoryId !== undefined) update.category_id = resolvedCategoryId;
    if (unit !== undefined) update.unit = unit === 'kg' ? 'kg' : 'item';
    if (display_order !== undefined && Number.isFinite(Number(display_order))) {
      update.display_order = Math.max(0, Math.floor(Number(display_order)));
    }

    if (Object.keys(update).length === 0 && option_groups === undefined) {
      return res.status(400).json({ error: 'No fields to update', details: 'Provide at least one updatable field' });
    }

    let updated;
    if (Object.keys(update).length > 0) {
      const { data, error: updateError } = await supabase
        .from('products')
        .update(update)
        .eq('id', id)
        .select('id, store_id, name, description, price, unit, is_available, is_featured, image_url, category_id, display_order')
        .maybeSingle();
      if (updateError) throw new Error(updateError.message || 'Failed to update product');
      if (!data) return res.status(404).json({ error: 'Product not found' });
      updated = data;
    } else {
      const { data } = await supabase
        .from('products')
        .select('id, store_id, name, description, price, unit, is_available, is_featured, image_url, category_id, display_order')
        .eq('id', id)
        .maybeSingle();
      if (!data) return res.status(404).json({ error: 'Product not found' });
      updated = data;
    }

    if (option_groups !== undefined) {
      await replaceProductOptionGroups(id, option_groups);
    }
    const groupsMap = await fetchOptionGroupsForProducts([id]);
    return res.json({ ...updated, option_groups: groupsMap[id] || [] });
  } catch (error) {
    console.error('patch /admin/products/:id error:', error);
    return res.status(500).json({ error: 'Failed to update product', details: error.message || 'Try again later' });
  }
});

// DELETE /admin/products/:id — remove any product
app.delete('/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: product } = await supabase
      .from('products')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      // order_items.product_id has no ON DELETE clause — any product that's
      // ever been ordered hits a raw FK-violation (23503) here. Give a clean,
      // actionable error instead of a 500 with a Postgres constraint message.
      if (error.code === '23503') {
        return res.status(409).json({
          error: 'Cannot delete this product',
          details: 'This product has order history and cannot be deleted. Disable it instead so it stops showing to customers.',
        });
      }
      throw new Error(error.message || 'Failed to delete product');
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('delete /admin/products/:id error:', error);
    return res.status(500).json({ error: 'Failed to delete product', details: error.message || 'Try again later' });
  }
});

// POST /admin/stores/:storeId/products/upload-image — product image upload on behalf of a merchant
app.post('/admin/stores/:storeId/products/upload-image', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { image_base64 } = req.body || {};
    if (!image_base64) {
      return res.status(400).json({ error: 'Missing required fields', details: 'image_base64 is required' });
    }

    const { data: store } = await supabase
      .from('stores')
      .select('id')
      .eq('id', storeId)
      .maybeSingle();
    if (!store) return res.status(404).json({ error: 'Store not found' });

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    }
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({
        error: 'Unsupported image type',
        details: 'Only PNG, JPEG, and WebP images are accepted.',
      });
    }
    const buffer = Buffer.from(match[2], 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';
    const filename = `${storeId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(filename, buffer, { contentType: mime, upsert: true });
    if (uploadError) throw new Error(uploadError.message || 'Failed to upload image');

    const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(filename);
    if (!urlData?.publicUrl) {
      return res.status(500).json({ error: 'Failed to resolve image URL' });
    }
    return res.json({ image_url: urlData.publicUrl });
  } catch (error) {
    console.error('post /admin/stores/:storeId/products/upload-image error:', error);
    return res.status(500).json({ error: 'Failed to upload image', details: error.message || 'Try again later' });
  }
});

// ─── Admin: full store management on a merchant's behalf ────────────────────
// Mirrors the merchant's own PATCH /merchant/stores/:id, upload-logo/-banner,
// and promotions CRUD — same fields, same storage buckets — just gated by
// requireAdmin (admin + sales_marketing) instead of the store's own merchant
// token. Deliberately excludes anything order-fulfillment related (accepting/
// confirming an order): those live entirely under /orders/:id and
// /merchant/orders/*, which requireAuth-and-ownership-check on the merchant's
// own session and were never reachable via requireAdmin to begin with.

// GET /admin/stores/:id — one store's full profile, for the admin store-management page
app.get('/admin/stores/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: store, error } = await supabase
      .from('stores')
      .select(
        'id, merchant_id, store_name, logo, banner_url, description, phone, email, address_line1, address_line2, city, state_province, postal_code, country, latitude, longitude, is_open, is_active, operating_hours, delivery_radius_km, rating, total_reviews, created_at',
      )
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message || 'Failed to load store');
    if (!store) return res.status(404).json({ error: 'Store not found' });
    store.reopens_at = store.is_open === false ? (await reopenTimes([id])).get(id) || null : null;

    for (const [urlField, pathPrefix] of [['logo', /\/store-logos\/(.+)$/], ['banner_url', /\/store-logos\/(.+)$/]]) {
      try {
        const value = store[urlField];
        if (value && typeof value === 'string') {
          const match = value.match(pathPrefix);
          if (match) {
            const { data: signed } = await supabase.storage.from('store-logos').createSignedUrl(match[1], 3600);
            if (signed?.signedUrl) store[urlField] = signed.signedUrl;
          }
        }
      } catch (e) {
        console.error(`admin store ${urlField} signed url error:`, e);
      }
    }

    return res.json(store);
  } catch (error) {
    console.error('get /admin/stores/:id error:', error);
    return res.status(500).json({ error: 'Failed to load store', details: error.message || 'Please try again later' });
  }
});

// GET /admin/stores/:id/partners — nearby stores an admin can tick as partners
// (customers of one may add items from the other, pay once, one courier).
app.get('/admin/stores/:id/partners', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    return res.json(await adminPartnerView(supabase, req.params.id));
  } catch (error) {
    if (error instanceof PartnerError) return res.status(error.status).json({ error: error.message });
    console.error('get /admin/stores/:id/partners error:', error);
    return res.status(500).json({ error: 'Failed to load partner stores', details: error.message || 'Please try again later' });
  }
});

// PUT /admin/stores/:id/partners — { partner_ids: [...] } is the full ticked list.
app.put('/admin/stores/:id/partners', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const admin = req.adminUser || req.controller || null;
    const result = await setStorePartners(supabase, req.params.id, req.body?.partner_ids, {
      createdBy: admin?.username || req.dashboardRole || null,
    });
    if (result.added.length || result.removed.length) {
      await logAdminAction({
        req,
        user: admin,
        action: 'store.partners_updated',
        detail: { store_id: req.params.id, added: result.added, removed: result.removed },
      }).catch(() => {});
    }
    return res.json(await adminPartnerView(supabase, req.params.id));
  } catch (error) {
    if (error instanceof PartnerError) return res.status(error.status).json({ error: error.message });
    console.error('put /admin/stores/:id/partners error:', error);
    return res.status(500).json({ error: 'Failed to save partner stores', details: error.message || 'Please try again later' });
  }
});

// PATCH /admin/stores/:id — edit store profile (name, address, hours, etc.)
app.patch('/admin/stores/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, is_open, operating_hours')
      .eq('id', id)
      .maybeSingle();
    if (storeError || !store) return res.status(404).json({ error: 'Store not found' });

    const {
      store_name, logo, banner_url, description, phone, email,
      address_line1, address_line2, city, state_province, postal_code, country,
      latitude, longitude, is_open, is_active, operating_hours, delivery_radius_km,
    } = req.body || {};
    const update = {};
    if (store_name !== undefined && String(store_name).trim()) update.store_name = String(store_name).trim();
    if (logo !== undefined) update.logo = logo ? String(logo).trim() : null;
    if (banner_url !== undefined) update.banner_url = banner_url ? String(banner_url).trim() : null;
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (phone !== undefined) update.phone = phone ? String(phone).trim() : null;
    if (email !== undefined) update.email = email ? String(email).trim() : null;
    if (address_line1 !== undefined && String(address_line1).trim()) update.address_line1 = String(address_line1).trim();
    if (address_line2 !== undefined) update.address_line2 = address_line2 ? String(address_line2).trim() : null;
    if (city !== undefined && String(city).trim()) update.city = String(city).trim();
    if (state_province !== undefined) update.state_province = state_province ? String(state_province).trim() : null;
    if (postal_code !== undefined) update.postal_code = postal_code ? String(postal_code).trim() : null;
    if (country !== undefined) update.country = country ? String(country).trim() : null;
    if (latitude !== undefined && latitude !== null && latitude !== '') update.latitude = Number(latitude);
    if (longitude !== undefined && longitude !== null && longitude !== '') update.longitude = Number(longitude);
    if (is_open !== undefined) update.is_open = !!is_open;
    if (is_active !== undefined) update.is_active = !!is_active;
    if (operating_hours !== undefined) {
      const hoursProblem = operatingHoursProblem(operating_hours);
      if (hoursProblem) return res.status(400).json({ error: 'Check the opening hours', details: hoursProblem });
      if (operating_hours === null) update.operating_hours = null;
      else if (typeof operating_hours === 'object') update.operating_hours = operating_hours;
    }
    if (delivery_radius_km !== undefined && delivery_radius_km !== null && delivery_radius_km !== '') {
      const radius = Number(delivery_radius_km);
      if (!Number.isFinite(radius) || radius <= 0) {
        return res.status(400).json({ error: 'Invalid delivery_radius_km', details: 'delivery_radius_km must be a positive number (km)' });
      }
      update.delivery_radius_km = radius;
    }
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'No fields to update', details: 'Provide at least one updatable field' });
    }

    // Closing until the next opening time; any other use of the switch stands
    // until someone changes it.
    let reopensAt = null;
    if (update.is_open === false && req.body?.reopen_at_next_opening === true) {
      reopensAt = await scheduleReopen(id, update.operating_hours ?? store.operating_hours);
    } else if (update.is_open === true || (update.is_open === false && store.is_open !== false)) {
      await cancelReopen(id);
    }

    const { data: updated, error: updateError } = await supabase
      .from('stores')
      .update(update)
      .eq('id', id)
      .select()
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to update store');
    return res.json({ ...updated, reopens_at: reopensAt });
  } catch (error) {
    if (error instanceof ReopenError) return res.status(error.status).json({ error: error.message });
    console.error('patch /admin/stores/:id error:', error);
    return res.status(500).json({ error: 'Failed to update store', details: error.message || 'Please try again later' });
  }
});

// POST /admin/stores/:id/upload-logo
app.post('/admin/stores/:id/upload-logo', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { image_base64 } = req.body || {};
    if (!image_base64) return res.status(400).json({ error: 'Missing image_base64', details: 'image_base64 is required' });

    const { data: store } = await supabase.from('stores').select('id').eq('id', id).maybeSingle();
    if (!store) return res.status(404).json({ error: 'Store not found' });

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({ error: 'Unsupported image type', details: 'Only PNG, JPEG, and WebP images are accepted.' });
    }
    const buffer = Buffer.from(match[2], 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';
    const filename = `stores/${id}/logo.${ext}`;

    const { error: uploadError } = await supabase.storage.from('store-logos').upload(filename, buffer, { contentType: mime, upsert: true });
    if (uploadError) throw new Error(uploadError.message || 'Failed to upload logo');

    const { data: urlData } = supabase.storage.from('store-logos').getPublicUrl(filename);
    const logoUrl = urlData?.publicUrl || null;
    if (!logoUrl) return res.status(500).json({ error: 'Failed to resolve logo URL' });

    const { error: updateError } = await supabase.from('stores').update({ logo: logoUrl }).eq('id', id);
    if (updateError) throw new Error(updateError.message || 'Failed to update store logo');

    return res.json({ logo_url: logoUrl });
  } catch (error) {
    console.error('post /admin/stores/:id/upload-logo error:', error);
    return res.status(500).json({ error: 'Failed to upload logo', details: error.message || 'Please try again later' });
  }
});

// POST /admin/stores/:id/upload-banner
app.post('/admin/stores/:id/upload-banner', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { image_base64 } = req.body || {};
    if (!image_base64) return res.status(400).json({ error: 'Missing image_base64', details: 'image_base64 is required' });

    const { data: store } = await supabase.from('stores').select('id').eq('id', id).maybeSingle();
    if (!store) return res.status(404).json({ error: 'Store not found' });

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({ error: 'Unsupported image type', details: 'Only PNG, JPEG, and WebP images are accepted.' });
    }
    const buffer = Buffer.from(match[2], 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';
    const filename = `stores/${id}/banner.${ext}`;

    const { error: uploadError } = await supabase.storage.from('store-logos').upload(filename, buffer, { contentType: mime, upsert: true });
    if (uploadError) throw new Error(uploadError.message || 'Failed to upload banner');

    const { data: urlData } = supabase.storage.from('store-logos').getPublicUrl(filename);
    const bannerUrl = urlData?.publicUrl || null;
    if (!bannerUrl) return res.status(500).json({ error: 'Failed to resolve banner URL' });

    const { error: updateError } = await supabase.from('stores').update({ banner_url: bannerUrl }).eq('id', id);
    if (updateError) throw new Error(updateError.message || 'Failed to update store banner');

    return res.json({ banner_url: bannerUrl });
  } catch (error) {
    console.error('post /admin/stores/:id/upload-banner error:', error);
    return res.status(500).json({ error: 'Failed to upload banner', details: error.message || 'Please try again later' });
  }
});

// GET /admin/stores/:storeId/promotions
app.get('/admin/stores/:storeId/promotions', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { data, error } = await supabase
      .from('promotions')
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load promotions');
    return res.json({ promotions: data || [] });
  } catch (error) {
    console.error('get /admin/stores/:storeId/promotions error:', error);
    return res.status(500).json({ error: 'Failed to load promotions', details: error.message || 'Please try again later' });
  }
});

// POST /admin/stores/:storeId/promotions
app.post('/admin/stores/:storeId/promotions', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Missing required fields', details: 'title is required' });

    const { data: store } = await supabase.from('stores').select('id').eq('id', storeId).maybeSingle();
    if (!store) return res.status(404).json({ error: 'Store not found' });

    const insert = {
      store_id: storeId,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      tag: tag ? String(tag).trim() : null,
      category: category ? String(category).trim() : null,
      image_url: image_url ? String(image_url).trim() : null,
      is_active: is_active !== false,
      starts_at: starts_at || null,
      ends_at: ends_at || null,
      recurrence_type: recurrence_type === 'weekly' || recurrence_type === 'monthly' ? recurrence_type : 'once',
      recurrence_weekday: recurrence_type === 'weekly' && recurrence_weekday >= 0 && recurrence_weekday <= 6 ? Number(recurrence_weekday) : null,
      recurrence_month_day: recurrence_type === 'monthly' && recurrence_month_day >= 1 && recurrence_month_day <= 31 ? Number(recurrence_month_day) : null,
      recurrence_time: recurrence_type === 'weekly' || recurrence_type === 'monthly' ? (recurrence_time && /^\d{1,2}:\d{2}$/.test(String(recurrence_time).trim()) ? String(recurrence_time).trim() : null) : null,
    };

    const { data, error } = await supabase
      .from('promotions')
      .insert(insert)
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .single();
    if (error) throw new Error(error.message || 'Failed to create promotion');
    return res.status(201).json(data);
  } catch (error) {
    console.error('post /admin/stores/:storeId/promotions error:', error);
    return res.status(500).json({ error: 'Failed to create promotion', details: error.message || 'Please try again later' });
  }
});

// PATCH /admin/promotions/:id
app.patch('/admin/promotions/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: promo } = await supabase.from('promotions').select('id').eq('id', id).maybeSingle();
    if (!promo) return res.status(404).json({ error: 'Promotion not found' });

    const { title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time } = req.body || {};
    const update = {};
    if (title !== undefined && String(title).trim()) update.title = String(title).trim();
    if (description !== undefined) update.description = description ? String(description).trim() : null;
    if (tag !== undefined) update.tag = tag ? String(tag).trim() : null;
    if (category !== undefined) update.category = category ? String(category).trim() : null;
    if (image_url !== undefined) update.image_url = image_url ? String(image_url).trim() : null;
    if (is_active !== undefined) update.is_active = !!is_active;
    if (starts_at !== undefined) update.starts_at = starts_at || null;
    if (ends_at !== undefined) update.ends_at = ends_at || null;
    if (recurrence_type !== undefined) {
      update.recurrence_type = recurrence_type === 'weekly' || recurrence_type === 'monthly' ? recurrence_type : 'once';
      if (update.recurrence_type === 'once') {
        update.recurrence_weekday = null;
        update.recurrence_month_day = null;
        update.recurrence_time = null;
      }
    }
    if (recurrence_weekday !== undefined) update.recurrence_weekday = recurrence_type === 'weekly' && recurrence_weekday >= 0 && recurrence_weekday <= 6 ? Number(recurrence_weekday) : null;
    if (recurrence_month_day !== undefined) update.recurrence_month_day = recurrence_type === 'monthly' && recurrence_month_day >= 1 && recurrence_month_day <= 31 ? Number(recurrence_month_day) : null;
    if (recurrence_time !== undefined) update.recurrence_time = (recurrence_type === 'weekly' || recurrence_type === 'monthly') && recurrence_time && /^\d{1,2}:\d{2}$/.test(String(recurrence_time).trim()) ? String(recurrence_time).trim() : null;

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: 'No fields to update', details: 'Provide at least one updatable field' });
    }

    const { data: updated, error: updateError } = await supabase
      .from('promotions')
      .update(update)
      .eq('id', id)
      .select('id, store_id, title, description, tag, category, image_url, is_active, starts_at, ends_at, recurrence_type, recurrence_weekday, recurrence_month_day, recurrence_time')
      .single();
    if (updateError) throw new Error(updateError.message || 'Failed to update promotion');
    return res.json(updated);
  } catch (error) {
    console.error('patch /admin/promotions/:id error:', error);
    return res.status(500).json({ error: 'Failed to update promotion', details: error.message || 'Please try again later' });
  }
});

// DELETE /admin/promotions/:id
app.delete('/admin/promotions/:id', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { id } = req.params;
    const { data: promo } = await supabase.from('promotions').select('id').eq('id', id).maybeSingle();
    if (!promo) return res.status(404).json({ error: 'Promotion not found' });

    const { error: deleteError } = await supabase.from('promotions').delete().eq('id', id);
    if (deleteError) throw new Error(deleteError.message || 'Failed to delete promotion');
    return res.json({ success: true });
  } catch (error) {
    console.error('delete /admin/promotions/:id error:', error);
    return res.status(500).json({ error: 'Failed to delete promotion', details: error.message || 'Please try again later' });
  }
});

// POST /admin/stores/:storeId/promotions/upload-image
app.post('/admin/stores/:storeId/promotions/upload-image', requireAdmin, async (req, res) => {
  try {
    if (!supabase) throw new Error('Server not configured');
    const { storeId } = req.params;
    const { image_base64 } = req.body || {};
    if (!image_base64) return res.status(400).json({ error: 'Missing required fields', details: 'image_base64 is required' });

    const { data: store } = await supabase.from('stores').select('id').eq('id', storeId).maybeSingle();
    if (!store) return res.status(404).json({ error: 'Store not found' });

    const match = String(image_base64).match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Invalid image payload', details: 'Expected base64 data URL' });
    const mime = match[1];
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime.toLowerCase())) {
      return res.status(400).json({ error: 'Unsupported image type', details: 'Only PNG, JPEG, and WebP images are accepted.' });
    }
    const buffer = Buffer.from(match[2], 'base64');
    const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';
    const filename = `promotions/${storeId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

    const { error: uploadError } = await supabase.storage.from('promo-images').upload(filename, buffer, { contentType: mime, upsert: true });
    if (uploadError) throw new Error(uploadError.message || 'Failed to upload image');

    const { data: urlData } = supabase.storage.from('promo-images').getPublicUrl(filename);
    if (!urlData?.publicUrl) return res.status(500).json({ error: 'Failed to resolve image URL' });
    return res.json({ image_url: urlData.publicUrl });
  } catch (error) {
    console.error('post /admin/stores/:storeId/promotions/upload-image error:', error);
    return res.status(500).json({ error: 'Failed to upload image', details: error.message || 'Please try again later' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Oversight and settlement
// ═══════════════════════════════════════════════════════════════════════════

/** Full picture of one merchant: stores, hours, products, banking, sales. */
app.get('/admin/merchants/:id/oversight', requireAdmin, async (req, res) => {
  try {
    const data = await getMerchantOversight(req.params.id, {
      period: req.query.period || 'daily',
      from: req.query.from || undefined,
      to: req.query.to || undefined,
    });
    return res.json(data);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('get /admin/merchants/:id/oversight error:', error);
    return res.status(500).json({ error: 'Failed to load merchant', details: error.message });
  }
});

/** Full picture of one courier: jobs, routes, earnings, where they get paid. */
app.get('/admin/couriers/:id/oversight', requireAdmin, async (req, res) => {
  try {
    const data = await getCourierOversight(req.params.id, {
      period: req.query.period || 'daily',
      from: req.query.from || undefined,
      to: req.query.to || undefined,
    });
    return res.json(data);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('get /admin/couriers/:id/oversight error:', error);
    return res.status(500).json({ error: 'Failed to load courier', details: error.message });
  }
});

/** Every paid, delivered order broken into who is owed what. */
app.get('/admin/settlements', requireAdmin, async (req, res) => {
  try {
    const rows = await listSettlements({
      from: req.query.from || undefined,
      to: req.query.to || undefined,
      storeId: req.query.store_id || undefined,
      courierId: req.query.courier_id || undefined,
      limit: req.query.limit || undefined,
    });
    return res.json({ settlements: rows });
  } catch (error) {
    console.error('get /admin/settlements error:', error);
    return res.status(500).json({ error: 'Failed to load settlements', details: error.message });
  }
});

/** One order, itemised, with the destination accounts resolved. */
app.get('/admin/settlements/:orderId', requireAdmin, async (req, res) => {
  try {
    return res.json(await settlementDetail(req.params.orderId));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('get /admin/settlements/:orderId error:', error);
    return res.status(500).json({ error: 'Failed to load settlement', details: error.message });
  }
});

/**
 * Record that a party has been paid for an order.
 *
 * This writes the audit row for a transfer the accountant has made. It does
 * not move money — no payment provider is wired up (see sendDisbursement).
 */
app.post('/admin/settlements/:orderId/disburse', requireAdmin, async (req, res) => {
  try {
    const { recipient_type: recipientType, note } = req.body || {};
    const result = await recordDisbursement({
      orderId: req.params.orderId,
      recipientType,
      actor: req.dashboardRole,
      note,
    });
    console.log('[disbursement] %s', JSON.stringify({
      at: new Date().toISOString(),
      by_role: req.dashboardRole,
      ip: req.ip,
      order_id: req.params.orderId,
      recipient_type: recipientType,
      amount: result.disbursement?.amount,
      company_id: result.disbursement?.company_id || null,
    }));
    return res.json(result);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message, details: error.details });
    console.error('post /admin/settlements/:orderId/disburse error:', error);
    return res.status(500).json({ error: 'Failed to record disbursement', details: error.message });
  }
});

/** One order in full: items, prices, timeline and the money split. */
app.get('/admin/orders/:id/detail', requireAdmin, async (req, res) => {
  try {
    // The delivery code is not in here: it comes from
    // /admin/orders/:id/delivery-code (admin only, each look logged).
    return res.json(await getOrderDetail(req.params.id));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('get /admin/orders/:id/detail error:', error);
    return res.status(500).json({ error: 'Failed to load order', details: error.message });
  }
});

/** Live fleet: couriers currently on a job, and where they were last seen. */
// GET /admin/couriers/map?dot_only=1 — every approved courier and where they
// were last seen (on a job or online without one), for the couriers map.
app.get('/admin/couriers/map', requireAdmin, async (req, res) => {
  try {
    const dotOnly = req.query.dot_only === '1' || req.query.dot_only === 'true';
    return res.json(await getCourierMap({ dotOnly }));
  } catch (error) {
    console.error('get /admin/couriers/map error:', error);
    return res.status(500).json({ error: 'Failed to load the couriers map', details: error.message });
  }
});

app.get('/admin/fleet', requireAdmin, async (req, res) => {
  try {
    return res.json(await getFleet({ companyId: req.query.company_id || undefined }));
  } catch (error) {
    console.error('get /admin/fleet error:', error);
    return res.status(500).json({ error: 'Failed to load fleet', details: error.message });
  }
});

// ── Umbrella courier companies ──────────────────────────────────────────────

app.get('/admin/courier-companies', requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('courier_companies')
      .select('*')
      .order('name');
    if (error) throw new Error(error.message);

    // Rider counts, so the list answers "how big is this company" without a
    // second request per row.
    const { data: riders } = await supabase
      .from('couriers')
      .select('id, company_id')
      .not('company_id', 'is', null);
    const counts = new Map();
    for (const r of riders || []) counts.set(r.company_id, (counts.get(r.company_id) || 0) + 1);

    return res.json({
      companies: (data || []).map((c) => ({ ...c, courier_count: counts.get(c.id) || 0 })),
    });
  } catch (error) {
    console.error('get /admin/courier-companies error:', error);
    return res.status(500).json({ error: 'Failed to load companies', details: error.message });
  }
});

const COMPANY_FIELDS = [
  'name', 'registration_number', 'contact_name', 'contact_phone', 'contact_email',
  'address', 'city', 'payout_method_type', 'payout_provider', 'payout_provider_code',
  'payout_account_number', 'payout_account_name', 'is_active', 'notes',
];

/** Only the columns above are writable — a body cannot set id or timestamps. */
function pickCompanyFields(body = {}) {
  const out = {};
  for (const f of COMPANY_FIELDS) if (body[f] !== undefined) out[f] = body[f];
  return out;
}

app.post('/admin/courier-companies', requireAdmin, async (req, res) => {
  try {
    const fields = pickCompanyFields(req.body);
    if (!String(fields.name || '').trim()) {
      return res.status(400).json({ error: 'Name required', details: 'Give the company a name.' });
    }
    const { data, error } = await supabase
      .from('courier_companies').insert(fields).select('*').single();
    if (error) {
      if (/duplicate key|unique/i.test(error.message || '')) {
        return res.status(409).json({ error: 'Already exists', details: 'A company with that name is already registered.' });
      }
      throw new Error(error.message);
    }
    return res.json({ company: data });
  } catch (error) {
    console.error('post /admin/courier-companies error:', error);
    return res.status(500).json({ error: 'Failed to create company', details: error.message });
  }
});

app.patch('/admin/courier-companies/:id', requireAdmin, async (req, res) => {
  try {
    const fields = pickCompanyFields(req.body);
    if (!Object.keys(fields).length) return res.status(400).json({ error: 'Nothing to update' });
    fields.updated_at = new Date().toISOString();
    const { data, error } = await supabase
      .from('courier_companies').update(fields).eq('id', req.params.id).select('*').single();
    if (error) throw new Error(error.message);
    return res.json({ company: data });
  } catch (error) {
    console.error('patch /admin/courier-companies/:id error:', error);
    return res.status(500).json({ error: 'Failed to update company', details: error.message });
  }
});

/**
 * Deleting a company releases its riders rather than removing them — the FK
 * is ON DELETE SET NULL, so they revert to being paid individually.
 */
app.delete('/admin/courier-companies/:id', requireAdmin, async (req, res) => {
  try {
    const { error } = await supabase.from('courier_companies').delete().eq('id', req.params.id);
    if (error) throw new Error(error.message);
    return res.json({ ok: true });
  } catch (error) {
    console.error('delete /admin/courier-companies/:id error:', error);
    return res.status(500).json({ error: 'Failed to delete company', details: error.message });
  }
});

/** Put a courier under a company, or set company_id null to release them. */
app.patch('/admin/couriers/:id/company', requireAdmin, async (req, res) => {
  try {
    const companyId = req.body?.company_id ?? null;
    if (companyId) {
      const { data: company } = await supabase
        .from('courier_companies').select('id').eq('id', companyId).maybeSingle();
      if (!company) return res.status(404).json({ error: 'Company not found' });
    }
    const { data, error } = await supabase
      .from('couriers')
      .update({ company_id: companyId, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, company_id')
      .single();
    if (error) throw new Error(error.message);
    console.log('[courier-company] %s', JSON.stringify({
      at: new Date().toISOString(), by_role: req.dashboardRole,
      courier_id: req.params.id, company_id: companyId,
    }));
    return res.json({ courier: data });
  } catch (error) {
    console.error('patch /admin/couriers/:id/company error:', error);
    return res.status(500).json({ error: 'Failed to update courier', details: error.message });
  }
});

// ─── Google Maps proxy endpoints ─────────────────────────────────────────────
// These proxy requests to the Google Maps APIs so the API key stays on the server.

// Google may return the legacy { status, error_message } shape OR the newer
// { error: { code, message, status } } shape. Normalise to legacy so clients
// always see the same structure.
function normaliseMapsResponse(data) {
  if (!data || typeof data !== 'object') {
    return { status: 'INVALID_RESPONSE', error_message: 'Empty or invalid Google Maps response.', results: [] };
  }
  if (!data.status && data.error) {
    return {
      ...data,
      status: data.error.status || 'REQUEST_DENIED',
      error_message: data.error.message || JSON.stringify(data.error),
    };
  }
  if (!data.status) {
    return {
      ...data,
      status: 'UNKNOWN_ERROR',
      error_message: 'Unexpected response shape from Google Maps (no status field).',
    };
  }
  return data;
}

// GET /maps/places/autocomplete?input=...&components=...&types=...
app.get('/maps/places/autocomplete', async (req, res) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return res.status(503).json({ status: 'REQUEST_DENIED', error_message: 'Google Maps API key not configured on server.' });
  try {
    const params = new URLSearchParams({
      key: apiKey,
      input: req.query.input || '',
      ...(req.query.components ? { components: req.query.components } : {}),
      ...(req.query.types ? { types: req.query.types } : {}),
      ...(req.query.location ? { location: req.query.location } : {}),
      ...(req.query.radius ? { radius: req.query.radius } : {}),
    });
    const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params}`;
    const r = await axios.get(url, { timeout: 8000 });
    return res.json(normaliseMapsResponse(r.data));
  } catch (err) {
    console.error('GET /maps/places/autocomplete error:', err.message);
    return res.status(502).json({ status: 'UNKNOWN_ERROR', error_message: err.message });
  }
});

// GET /maps/places/details?place_id=...&fields=...
app.get('/maps/places/details', async (req, res) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return res.status(503).json({ status: 'REQUEST_DENIED', error_message: 'Google Maps API key not configured on server.' });
  if (!req.query.place_id) return res.status(400).json({ status: 'INVALID_REQUEST', error_message: 'place_id is required.' });
  try {
    const params = new URLSearchParams({
      key: apiKey,
      place_id: req.query.place_id,
      ...(req.query.fields ? { fields: req.query.fields } : {}),
    });
    const url = `https://maps.googleapis.com/maps/api/place/details/json?${params}`;
    const r = await axios.get(url, { timeout: 8000 });
    return res.json(normaliseMapsResponse(r.data));
  } catch (err) {
    console.error('GET /maps/places/details error:', err.message);
    return res.status(502).json({ status: 'UNKNOWN_ERROR', error_message: err.message });
  }
});

// GET /maps/geocode?latlng=lat,lng  OR  ?address=...&components=country:ZW  (reverse / forward geocode)
app.get('/maps/geocode', async (req, res) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return res.status(503).json({ status: 'REQUEST_DENIED', error_message: 'Google Maps API key not configured on server.' });
  const latlng = req.query.latlng;
  const address = req.query.address;
  if (!latlng && (address == null || String(address).trim() === '')) {
    return res.status(400).json({
      status: 'INVALID_REQUEST',
      error_message: 'Provide latlng (reverse) or address (forward geocode).',
    });
  }
  try {
    const params = new URLSearchParams({ key: apiKey });
    if (latlng) {
      params.set('latlng', String(latlng));
    } else {
      params.set('address', String(address).trim());
      if (req.query.components) params.set('components', String(req.query.components));
    }
    const url = `https://maps.googleapis.com/maps/api/geocode/json?${params}`;
    const r = await axios.get(url, { timeout: 8000 });
    return res.json(normaliseMapsResponse(r.data));
  } catch (err) {
    console.error('GET /maps/geocode error:', err.message);
    return res.status(502).json({ status: 'UNKNOWN_ERROR', error_message: err.message });
  }
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    details: NODE_ENV === 'development' ? err.message : 'Please try again later'
  });
});

registerSupportChatRoutes(app, { requireAuth, requireAdmin, supabase: supabaseAdmin });

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Endpoint not found',
    details: `${req.method} ${req.path} is not a valid endpoint`
  });
});

// Run scheduled promotions: activate promotions whose recurrence matches current UTC time (weekly/monthly).
async function runScheduledPromotions() {
  if (!supabase) return;
  const now = new Date();
  const utcDow = now.getUTCDay(); // 0=Sun .. 6=Sat
  const utcDom = now.getUTCDate(); // 1-31
  const h = now.getUTCHours();
  const m = now.getUTCMinutes();
  const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

  const { data: weekly } = await supabase
    .from('promotions')
    .select('id')
    .eq('recurrence_type', 'weekly')
    .eq('recurrence_weekday', utcDow)
    .eq('recurrence_time', timeStr);
  const { data: monthly } = await supabase
    .from('promotions')
    .select('id')
    .eq('recurrence_type', 'monthly')
    .eq('recurrence_month_day', utcDom)
    .eq('recurrence_time', timeStr);

  const ids = [...(weekly || []), ...(monthly || [])].map((r) => r.id);
  if (ids.length === 0) return;
  const { error } = await supabase.from('promotions').update({ is_active: true }).in('id', ids);
  if (error) console.error('runScheduledPromotions error:', error);
  else if (ids.length) console.log('[Cron] Activated recurring promotions:', ids.length);
}

// Pulls any order that has sat open (preparing/ready, no courier) for 45
// minutes without a single courier accepting it out of every courier's open
// jobs list, and prompts the merchant to repost it. A courier who already
// accepted and is just slow to pick up is unaffected — that's the drop
// endpoint's territory, not this one.
const COURIER_MATCH_TIMEOUT_MS = 45 * 60 * 1000;

async function expireUnmatchedCourierJobs() {
  if (!supabase) return;
  try {
    const cutoff = new Date(Date.now() - COURIER_MATCH_TIMEOUT_MS).toISOString();
    const { data: expiring, error } = await supabase
      .from('orders')
      .select('id, order_number, status, store_id, stores ( merchant_id, store_name )')
      .in('status', ['preparing', 'ready'])
      .is('courier_id', null)
      .is('courier_match_expired_at', null)
      .not('courier_match_started_at', 'is', null)
      .lte('courier_match_started_at', cutoff);

    if (error) {
      console.error('expireUnmatchedCourierJobs query error:', error);
      return;
    }
    if (!expiring?.length) return;

    for (const order of expiring) {
      // Atomic per-row: skip it quietly if a courier grabbed it between the
      // query above and this update running.
      const { data: updated } = await supabase
        .from('orders')
        .update({ courier_match_expired_at: new Date().toISOString() })
        .eq('id', order.id)
        .is('courier_id', null)
        .is('courier_match_expired_at', null)
        .select('id')
        .maybeSingle();
      if (!updated) continue;

      await supabase.from('order_status_history').insert({
        order_id: order.id,
        status: order.status,
        notes: 'No courier accepted within 45 minutes — awaiting merchant repost',
      });

      const merchantId = order.stores?.merchant_id;
      if (!merchantId) continue;
      try {
        const { data: merchantProfile } = await supabase
          .from('user_profiles')
          .select('push_token, push_role')
          .eq('id', merchantId)
          .maybeSingle();
        const token = merchantProfile?.push_token;
        if (token?.startsWith('ExponentPushToken') && merchantProfile?.push_role === 'merchant') {
          await axios.post('https://exp.host/--/api/v2/push/send', {
            to: token,
            title: 'Order needs a courier',
            body: `No courier has accepted order #${order.order_number} yet. Tap to repost it.`,
            data: { type: 'order_courier_expired', orderId: order.id, audience: 'merchant' },
            sound: 'default',
          }, { headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, timeout: 10000 });
        }
      } catch (notifyErr) {
        console.warn('[Push] Failed to notify merchant of expired match for order', order.id, notifyErr?.message);
      }
    }
    console.log('[Cron] Expired unmatched courier jobs:', expiring.length);
  } catch (err) {
    console.error('expireUnmatchedCourierJobs error:', err);
  }
}

app.listen(PORT, () => {
  console.log('✅ DOT Backend API started successfully');
  // Scheduled notifications from the admin dashboard go out once a minute.
  startScheduledNotifications();
  // "Close all stores" (admin dashboard), kept in step across servers.
  startPlatformSettings();
  // Stores closed "until next opening time" go back on by themselves.
  startStoreReopens();
  // New-order alerts to the DOT team: retry any that did not reach every phone.
  startTeamAlertSweep();
  console.log(`📍 Server: http://localhost:${PORT}`);
  console.log(`🌍 Environment: ${NODE_ENV}`);
  const twilioStatus = twilioConfigStatus();
  console.log('[ENV CHECK] Twilio SMS:', {
    configured: twilioStatus.configured,
    missing: twilioStatus.missing,
    presentKeys: twilioStatus.present,
  });
  console.log('[ENV CHECK] Pesepay vars present at startup:', {
    PAYMENT_INTEGRATION_ID:    !!process.env.PAYMENT_INTEGRATION_ID,
    PAYMENT_ENCRYPTION_KEY:    !!process.env.PAYMENT_ENCRYPTION_KEY,
    PESEPAY_BASE_URL:          process.env.PESEPAY_BASE_URL || '(default: production)',
    SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  console.log(`🔒 CORS allowed origins:`, allowedOrigins);
  runScheduledPromotions();
  setInterval(runScheduledPromotions, 15 * 60 * 1000);
  expireUnmatchedCourierJobs();
  setInterval(expireUnmatchedCourierJobs, 3 * 60 * 1000);
});
