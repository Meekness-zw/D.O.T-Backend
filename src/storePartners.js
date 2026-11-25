/**
 * Partner stores: stores in the same complex (or very close together) whose
 * customers may add items from the other store to the same order, pay once,
 * and have one courier collect from both.
 *
 * An admin ticks partners on a store's page. Links are mutual (one row per
 * pair in store_partner_links) and only allowed between stores within
 * PARTNER_STORE_MAX_METERS of each other, so a courier never has to cross
 * town between pickups.
 *
 * Settings (Render → Environment), both optional:
 *   PARTNER_STORE_MAX_METERS     furthest two partner stores may be (default 500)
 *   PARTNER_EXTRA_STOP_FEE_USD   extra delivery fee for the second pickup,
 *                                paid to the courier (default 0.50)
 */

export const DEFAULT_PARTNER_MAX_METERS = 500;
export const DEFAULT_EXTRA_STOP_FEE_USD = 0.5;

export function partnerMaxMeters() {
  const n = Number(process.env.PARTNER_STORE_MAX_METERS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_PARTNER_MAX_METERS;
}

export function extraStopFeeUsd() {
  const raw = process.env.PARTNER_EXTRA_STOP_FEE_USD;
  const n = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : DEFAULT_EXTRA_STOP_FEE_USD;
}

/** Straight-line distance in metres between two { latitude, longitude } points. */
export function distanceMeters(a, b) {
  const lat1 = Number(a?.latitude);
  const lng1 = Number(a?.longitude);
  const lat2 = Number(b?.latitude);
  const lng2 = Number(b?.longitude);
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

/** A link row for two stores: smaller id first, so each pair is stored once. */
export function pairOf(storeId, otherId) {
  return storeId < otherId
    ? { store_a_id: storeId, store_b_id: otherId }
    : { store_a_id: otherId, store_b_id: storeId };
}

export class PartnerError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const STORE_FIELDS = 'id, store_name, address_line1, city, latitude, longitude, is_active, is_open, logo';

async function linkedIds(supabase, storeId) {
  const { data, error } = await supabase
    .from('store_partner_links')
    .select('store_a_id, store_b_id')
    .or(`store_a_id.eq.${storeId},store_b_id.eq.${storeId}`);
  if (error) throw new Error(error.message || 'Failed to load partner stores');
  return new Set((data || []).map((r) => (r.store_a_id === storeId ? r.store_b_id : r.store_a_id)));
}

async function loadStore(supabase, storeId) {
  const { data, error } = await supabase.from('stores').select(STORE_FIELDS).eq('id', storeId).maybeSingle();
  if (error) throw new Error(error.message || 'Failed to load store');
  if (!data) throw new PartnerError(404, 'Store not found');
  return data;
}

/**
 * What the admin sees on a store's page: every other store within the limit
 * (ticked or not), plus any already-linked store that is now further away,
 * nearest first.
 */
export async function adminPartnerView(supabase, storeId) {
  const store = await loadStore(supabase, storeId);
  const maxMeters = partnerMaxMeters();
  const linked = await linkedIds(supabase, storeId);
  const { data: all, error } = await supabase.from('stores').select(STORE_FIELDS).neq('id', storeId);
  if (error) throw new Error(error.message || 'Failed to load stores');

  const stores = (all || [])
    .map((s) => {
      const distance_m = distanceMeters(store, s);
      return {
        id: s.id,
        store_name: s.store_name,
        address: [s.address_line1, s.city].filter(Boolean).join(', '),
        is_active: s.is_active !== false,
        distance_m,
        within_limit: distance_m != null && distance_m <= maxMeters,
        linked: linked.has(s.id),
      };
    })
    .filter((s) => s.linked || s.within_limit)
    .sort((a, b) => (a.distance_m ?? Infinity) - (b.distance_m ?? Infinity));

  return { store_id: storeId, max_meters: maxMeters, extra_stop_fee_usd: extraStopFeeUsd(), stores };
}

/**
 * Make `partnerIds` exactly the stores linked to `storeId`. Every new partner
 * must exist and be within the distance limit. Unticking always works, even
 * for a store that has since moved away.
 */
export async function setStorePartners(supabase, storeId, partnerIds, { createdBy = null } = {}) {
  if (!Array.isArray(partnerIds) || partnerIds.some((id) => typeof id !== 'string' || !id)) {
    throw new PartnerError(400, 'partner_ids must be a list of store ids');
  }
  const wanted = new Set(partnerIds.filter((id) => id !== storeId));
  const store = await loadStore(supabase, storeId);
  const current = await linkedIds(supabase, storeId);
  const toAdd = [...wanted].filter((id) => !current.has(id));
  const toRemove = [...current].filter((id) => !wanted.has(id));

  if (toAdd.length) {
    const { data: others, error } = await supabase.from('stores').select(STORE_FIELDS).in('id', toAdd);
    if (error) throw new Error(error.message || 'Failed to load stores');
    const byId = new Map((others || []).map((s) => [s.id, s]));
    const maxMeters = partnerMaxMeters();
    for (const id of toAdd) {
      const other = byId.get(id);
      if (!other) throw new PartnerError(400, 'One of the selected stores no longer exists');
      const d = distanceMeters(store, other);
      if (d == null || d > maxMeters) {
        throw new PartnerError(
          400,
          `${other.store_name} is ${d == null ? 'at an unknown distance' : `${d} m away`}; partner stores must be within ${maxMeters} m`,
        );
      }
    }
    const { error: insertError } = await supabase
      .from('store_partner_links')
      .upsert(toAdd.map((id) => ({ ...pairOf(storeId, id), created_by: createdBy })), {
        onConflict: 'store_a_id,store_b_id',
        ignoreDuplicates: true,
      });
    if (insertError) throw new Error(insertError.message || 'Failed to save partner stores');
  }

  for (const id of toRemove) {
    const pair = pairOf(storeId, id);
    const { error } = await supabase
      .from('store_partner_links')
      .delete()
      .eq('store_a_id', pair.store_a_id)
      .eq('store_b_id', pair.store_b_id);
    if (error) throw new Error(error.message || 'Failed to remove partner store');
  }

  return { added: toAdd, removed: toRemove };
}

/**
 * Partner stores a customer may add to an order from `storeId`: linked,
 * active, and still within the distance limit (in case a store moved).
 */
export async function customerPartnerStores(supabase, storeId) {
  const store = await loadStore(supabase, storeId);
  const linked = await linkedIds(supabase, storeId);
  if (!linked.size) return [];
  const { data, error } = await supabase.from('stores').select(STORE_FIELDS).in('id', [...linked]);
  if (error) throw new Error(error.message || 'Failed to load partner stores');
  const maxMeters = partnerMaxMeters();
  return (data || [])
    .map((s) => ({ ...s, distance_m: distanceMeters(store, s) }))
    .filter((s) => s.is_active !== false && s.distance_m != null && s.distance_m <= maxMeters)
    .sort((a, b) => a.distance_m - b.distance_m)
    .map(({ latitude, longitude, is_active, ...rest }) => rest);
}

/** True when the two stores are linked partners and still within the limit. */
export async function arePartnerStores(supabase, storeId, otherId) {
  if (!storeId || !otherId || storeId === otherId) return false;
  const partners = await customerPartnerStores(supabase, storeId);
  return partners.some((s) => s.id === otherId);
}
