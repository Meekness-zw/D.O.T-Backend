/**
 * Store branches: one store (one menu, one login, one wallet) with several
 * locations. The store's own address is its main location; store_branches
 * holds the others.
 *
 * An order goes to the nearest location that is open now and delivers to the
 * customer's address; if none can, the nearest one that delivers there (it is
 * then reported as closed); if none delivers there, the nearest overall.
 *
 * Routes (merchant: the store's own login, which the DOT team also uses when it
 * works in a store; admin: the admin dashboard):
 *   GET    /merchant/stores/:storeId/branches          → { main, branches }
 *   POST   /merchant/stores/:storeId/branches          → { branch }
 *   PATCH  /merchant/stores/:storeId/branches/:id      → { branch }
 *   DELETE /merchant/stores/:storeId/branches/:id
 *   PATCH  /merchant/stores/:storeId/main-branch { name }
 *   …and the same under /admin/stores/:storeId/…
 */
import { getStoreOrderEligibility, operatingHoursProblem } from './storeHours.js';
import { haversineKm, storeDeliveryRadiusKm } from './deliveryFee.js';
import { logAdminAction } from './adminAuth.js';

const BRANCH_FIELDS =
  'id, store_id, name, address_line1, city, latitude, longitude, phone, is_open, is_active, operating_hours, delivery_radius_km, created_at';

// Payout details are private: only the store's own login and the admin
// dashboard see them, never the public store list.
const PAYOUT_FIELDS = 'payout_method_type, payout_provider, payout_provider_code, payout_account_number, payout_account_name';
const BRANCH_FIELDS_PRIVATE = `${BRANCH_FIELDS}, ${PAYOUT_FIELDS}`;

const NAME_MAX = 60;

export class BranchError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** The table is not there yet (migration not run). */
export function isMissingBranchTable(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  return /42P01|PGRST205|store_branches/.test(text) && /does not exist|not find|schema cache|42P01|PGRST205/.test(text);
}

/**
 * Every place this store can send an order from: the main location first,
 * then its active branches. Branches without their own hours or delivery
 * distance use the store's.
 */
export function branchLocations(store, branches = []) {
  const main = {
    branch_id: null,
    name: store.main_branch_name || null,
    address_line1: store.address_line1 || null,
    city: store.city || null,
    latitude: store.latitude,
    longitude: store.longitude,
    is_open: store.is_open,
    operating_hours: store.operating_hours ?? null,
    delivery_radius_km: store.delivery_radius_km ?? null,
  };
  const others = (branches || [])
    .filter((b) => b && b.is_active !== false && b.latitude != null && b.longitude != null)
    .map((b) => ({
      branch_id: b.id,
      name: b.name,
      address_line1: b.address_line1 || null,
      city: b.city || null,
      latitude: b.latitude,
      longitude: b.longitude,
      // Closing the store (its open/closed switch) closes every branch too.
      is_open: store.is_open === false ? false : b.is_open,
      operating_hours: b.operating_hours ?? store.operating_hours ?? null,
      delivery_radius_km: b.delivery_radius_km ?? store.delivery_radius_km ?? null,
    }));
  return [main, ...others];
}

/**
 * Pick the location for a customer at (lat, lng). Without a position, the
 * first location that is open now (main first).
 *
 * @returns {{ location, distanceKm: number|null, accepting: boolean, inRange: boolean, eligibility }}
 */
export function chooseBranch(store, branches, lat, lng, now = new Date()) {
  const hasPoint = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat !== null && lng !== null;
  const scored = branchLocations(store, branches).map((location, order) => {
    const eligibility = getStoreOrderEligibility(
      { is_active: store.is_active, is_open: location.is_open, operating_hours: location.operating_hours },
      now,
    );
    const hasCoords = location.latitude != null && location.longitude != null;
    const distanceKm = hasPoint && hasCoords
      ? haversineKm(Number(lat), Number(lng), Number(location.latitude), Number(location.longitude))
      : null;
    const inRange = distanceKm == null ? hasCoords || !hasPoint : distanceKm <= storeDeliveryRadiusKm(location);
    return { location, distanceKm, accepting: eligibility.accepting, inRange, eligibility, order };
  });
  const byDistance = (a, b) =>
    (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.order - b.order;
  const pick =
    scored.filter((s) => s.accepting && s.inRange).sort(byDistance)[0] ||
    scored.filter((s) => s.inRange).sort(byDistance)[0] ||
    scored.sort(byDistance)[0];
  return pick;
}

/** Active branches per store id; an empty map if the table is not there yet. */
export async function loadBranchesByStore(supabase, storeIds) {
  const ids = [...new Set((storeIds || []).filter(Boolean))];
  const map = new Map();
  if (!supabase || !ids.length) return map;
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from('store_branches')
      .select(BRANCH_FIELDS)
      .in('store_id', ids.slice(i, i + 200))
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    if (error) {
      if (!isMissingBranchTable(error)) console.warn('[storeBranches] load failed:', error.message);
      return new Map();
    }
    for (const b of data || []) {
      if (!map.has(b.store_id)) map.set(b.store_id, []);
      map.get(b.store_id).push(b);
    }
  }
  return map;
}

/** The store's main branch name, tolerating the column not being there yet. */
export async function loadMainBranchName(supabase, storeId) {
  const { data, error } = await supabase.from('stores').select('main_branch_name').eq('id', storeId).maybeSingle();
  if (error) return null;
  return data?.main_branch_name || null;
}

function cleanText(value, max = 200) {
  const s = String(value ?? '').trim();
  return s ? s.slice(0, max) : null;
}

/** Validate a branch from a form. `partial` for edits (only the fields sent). */
export function normalizeBranchInput(body = {}, { partial = false } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has('name')) {
    const name = cleanText(body.name, NAME_MAX);
    if (!name) throw new BranchError('Enter the branch name, e.g. the area or mall it is in.');
    out.name = name;
  }
  if (!partial || has('address_line1')) {
    const address = cleanText(body.address_line1);
    if (!address) throw new BranchError('Enter the branch address.');
    out.address_line1 = address;
  }
  if (!partial || has('city')) out.city = cleanText(body.city, 80);
  if (!partial || has('latitude') || has('longitude')) {
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (
      body.latitude === '' || body.latitude == null || body.longitude === '' || body.longitude == null ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180
    ) {
      throw new BranchError('Pick the branch location on the map.');
    }
    out.latitude = latitude;
    out.longitude = longitude;
  }
  if (!partial || has('phone')) out.phone = cleanText(body.phone, 30);
  if (has('is_open')) out.is_open = body.is_open !== false;
  if (has('operating_hours')) {
    const oh = body.operating_hours;
    const problem = operatingHoursProblem(oh);
    if (problem) throw new BranchError(`Check the opening hours. ${problem}`);
    out.operating_hours = oh && typeof oh === 'object' && Object.keys(oh).some((k) => k !== 'timezone') ? oh : null;
  }
  if (has('payout_account_number') || has('payout_provider') || has('payout_method_type')) {
    Object.assign(out, normalizeBranchPayout(body));
  }
  if (has('delivery_radius_km')) {
    const raw = body.delivery_radius_km;
    if (raw === '' || raw == null) {
      out.delivery_radius_km = null;
    } else {
      const r = Number(raw);
      if (!Number.isFinite(r) || r <= 0) throw new BranchError('Delivery distance must be a positive number of km.');
      out.delivery_radius_km = r;
    }
  }
  return out;
}

/**
 * A branch's own payout account. An empty account number clears it (the
 * branch is then paid with the store's own account).
 */
export function normalizeBranchPayout(body = {}) {
  const accountNumber = cleanText(body.payout_account_number, 40);
  if (!accountNumber) {
    return {
      payout_method_type: null,
      payout_provider: null,
      payout_provider_code: null,
      payout_account_number: null,
      payout_account_name: null,
    };
  }
  const methodType = body.payout_method_type === 'bank' ? 'bank' : 'mobile_money';
  const provider = cleanText(body.payout_provider, 80);
  const accountName = cleanText(body.payout_account_name, 120);
  if (!provider) {
    throw new BranchError(methodType === 'bank' ? "Enter the branch's bank." : "Choose the branch's mobile money wallet, e.g. EcoCash.");
  }
  if (!accountName) throw new BranchError('Enter the name on the branch payout account.');
  return {
    payout_method_type: methodType,
    payout_provider: methodType === 'bank' ? provider : provider.toLowerCase(),
    payout_provider_code: methodType === 'bank' ? cleanText(body.payout_provider_code, 60) : null,
    payout_account_number: accountNumber,
    payout_account_name: accountName,
  };
}

/** A branch's payout account as a withdrawal destination, or null. */
export function branchPayoutDestination(branch) {
  if (!branch?.payout_account_number) return null;
  return {
    kind: 'branch',
    branchId: branch.id,
    branchName: branch.name,
    methodType: branch.payout_method_type,
    provider: branch.payout_provider,
    providerCode: branch.payout_provider_code,
    accountNumber: branch.payout_account_number,
    accountName: branch.payout_account_name,
  };
}

/** One branch (with its payout account) if it belongs to this merchant's store. */
export async function loadMerchantBranch(supabase, merchantId, branchId) {
  const { data, error } = await supabase
    .from('store_branches')
    .select(`${BRANCH_FIELDS_PRIVATE}, stores!inner ( merchant_id )`)
    .eq('id', branchId)
    .maybeSingle();
  if (error || !data || data.stores?.merchant_id !== merchantId) return null;
  return data;
}

/** The merchant's branches that have their own payout account. */
export async function loadMerchantBranchPayouts(supabase, merchantId) {
  const { data: stores } = await supabase.from('stores').select('id').eq('merchant_id', merchantId);
  const ids = (stores || []).map((s) => s.id);
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from('store_branches')
    .select(BRANCH_FIELDS_PRIVATE)
    .in('store_id', ids)
    .eq('is_active', true)
    .not('payout_account_number', 'is', null)
    .order('created_at', { ascending: true });
  if (error) return [];
  return data || [];
}

/** Add branches to a store (used when the DOT team creates a store). */
export async function insertBranches(supabase, storeId, list) {
  const rows = (list || []).map((b) => ({ ...normalizeBranchInput(b), store_id: storeId }));
  if (!rows.length) return [];
  const { data, error } = await supabase.from('store_branches').insert(rows).select(BRANCH_FIELDS_PRIVATE);
  if (error) {
    if (isMissingBranchTable(error)) throw new BranchError('Branches are not set up on the server yet.', 503);
    throw error;
  }
  return data || [];
}

async function branchesView(supabase, storeId) {
  const { data: store, error: storeError } = await supabase
    .from('stores')
    .select('id, store_name, address_line1, city, latitude, longitude, is_open, operating_hours, delivery_radius_km')
    .eq('id', storeId)
    .maybeSingle();
  if (storeError) throw storeError;
  if (!store) throw new BranchError('Store not found', 404);
  const mainName = await loadMainBranchName(supabase, storeId);
  const { data, error } = await supabase
    .from('store_branches')
    .select(BRANCH_FIELDS_PRIVATE)
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });
  if (error) {
    if (isMissingBranchTable(error)) {
      return { setup_required: true, main: { ...store, main_branch_name: mainName }, branches: [] };
    }
    throw error;
  }
  return { main: { ...store, main_branch_name: mainName }, branches: data || [] };
}

function sendError(res, error, where) {
  if (error instanceof BranchError) return res.status(error.status).json({ error: error.message });
  if (isMissingBranchTable(error)) {
    return res.status(503).json({ error: 'Branches are not set up on the server yet.', setup_required: true });
  }
  console.error(`${where} error:`, error);
  return res.status(500).json({ error: 'Something went wrong with the branches', details: error?.message });
}

export function registerStoreBranchRoutes(app, { supabase, requireAuth, requireAdmin }) {
  const ownsStore = async (req, storeId) => {
    const { data } = await supabase.from('stores').select('id').eq('id', storeId).eq('merchant_id', req.userId).maybeSingle();
    if (!data) throw new BranchError('Forbidden', 403);
  };
  const adminCanEdit = async (req) => {
    if (!['admin', 'sales_marketing'].includes(req.dashboardRole || 'admin')) {
      throw new BranchError('Your role cannot change store branches', 403);
    }
  };
  // Only the merchant themselves and full admins change where a branch is paid
  // (as with the store's own payout account, see merchantControl.js: a DOT
  // account working inside a store may not).
  const payoutAllowed = (req, isAdmin) =>
    isAdmin ? (req.dashboardRole || 'admin') === 'admin' : !req.actingStaffId;
  const payoutVisible = (req, isAdmin) => !isAdmin || (req.dashboardRole || 'admin') === 'admin' || req.dashboardRole === 'accountant';
  const PAYOUT_KEYS = PAYOUT_FIELDS.split(', ');
  const withoutPayout = (row) => {
    if (!row) return row;
    const copy = { ...row };
    PAYOUT_KEYS.forEach((k) => delete copy[k]);
    return copy;
  };
  const visible = (req, isAdmin, row) => (payoutVisible(req, isAdmin) ? row : withoutPayout(row));
  const bodyFor = (req, isAdmin) => (payoutAllowed(req, isAdmin) ? req.body || {} : withoutPayout(req.body || {}));
  const audit = (req, action, detail) =>
    logAdminAction({ req, user: req.adminUser || { role: req.dashboardRole }, action, detail }).catch(() => {});

  for (const [prefix, guard, check, isAdmin] of [
    ['/merchant', requireAuth, ownsStore, false],
    ['/admin', requireAdmin, adminCanEdit, true],
  ]) {
    const base = `${prefix}/stores/:storeId`;

    app.get(`${base}/branches`, guard, async (req, res) => {
      try {
        if (!isAdmin) await check(req, req.params.storeId);
        const view = await branchesView(supabase, req.params.storeId);
        return res.json({
          ...view,
          branches: view.branches.map((b) => visible(req, isAdmin, b)),
          payout_editable: payoutAllowed(req, isAdmin),
        });
      } catch (error) {
        return sendError(res, error, `get ${base}/branches`);
      }
    });

    app.post(`${base}/branches`, guard, async (req, res) => {
      try {
        await check(req, req.params.storeId);
        const [branch] = await insertBranches(supabase, req.params.storeId, [bodyFor(req, isAdmin)]);
        if (isAdmin) await audit(req, 'store.branch.create', { store_id: req.params.storeId, branch_id: branch.id, name: branch.name });
        return res.status(201).json({ branch: visible(req, isAdmin, branch) });
      } catch (error) {
        return sendError(res, error, `post ${base}/branches`);
      }
    });

    app.patch(`${base}/branches/:branchId`, guard, async (req, res) => {
      try {
        await check(req, req.params.storeId);
        const update = { ...normalizeBranchInput(bodyFor(req, isAdmin), { partial: true }), updated_at: new Date().toISOString() };
        const { data, error } = await supabase
          .from('store_branches')
          .update(update)
          .eq('id', req.params.branchId)
          .eq('store_id', req.params.storeId)
          .select(BRANCH_FIELDS_PRIVATE)
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new BranchError('Branch not found', 404);
        if (isAdmin) await audit(req, 'store.branch.update', { store_id: req.params.storeId, branch_id: data.id, fields: Object.keys(update) });
        return res.json({ branch: visible(req, isAdmin, data) });
      } catch (error) {
        return sendError(res, error, `patch ${base}/branches/:id`);
      }
    });

    app.delete(`${base}/branches/:branchId`, guard, async (req, res) => {
      try {
        await check(req, req.params.storeId);
        const { data, error } = await supabase
          .from('store_branches')
          .delete()
          .eq('id', req.params.branchId)
          .eq('store_id', req.params.storeId)
          .select('id, name')
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new BranchError('Branch not found', 404);
        if (isAdmin) await audit(req, 'store.branch.delete', { store_id: req.params.storeId, branch_id: data.id, name: data.name });
        return res.json({ success: true });
      } catch (error) {
        return sendError(res, error, `delete ${base}/branches/:id`);
      }
    });

    app.patch(`${base}/main-branch`, guard, async (req, res) => {
      try {
        await check(req, req.params.storeId);
        const name = cleanText(req.body?.name, NAME_MAX);
        const { error } = await supabase.from('stores').update({ main_branch_name: name }).eq('id', req.params.storeId);
        if (error) {
          if (/main_branch_name/.test(error.message || '')) throw new BranchError('Branches are not set up on the server yet.', 503);
          throw error;
        }
        if (isAdmin) await audit(req, 'store.branch.main_name', { store_id: req.params.storeId, name });
        return res.json({ main_branch_name: name });
      } catch (error) {
        return sendError(res, error, `patch ${base}/main-branch`);
      }
    });
  }
}

/**
 * Add each order's branch_name (when its store has branches). Read separately
 * so order lists keep working before the migration has been run.
 */
export async function attachBranchNames(supabase, orders) {
  const list = (orders || []).filter((o) => o && o.id);
  if (!supabase || !list.length) return orders;
  const names = new Map();
  for (let i = 0; i < list.length; i += 200) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, branch_name')
      .in('id', list.slice(i, i + 200).map((o) => o.id))
      .not('branch_name', 'is', null);
    if (error) return orders;
    (data || []).forEach((row) => names.set(row.id, row.branch_name));
  }
  list.forEach((o) => {
    if (names.has(o.id)) o.branch_name = names.get(o.id);
  });
  return orders;
}
