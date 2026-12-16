/**
 * Closing a store "until its next opening time": the open/closed switch goes
 * back on by itself at that time, so a store closed for tonight is not left
 * closed for days. Table: migrations/2026-12-16-store-reopens.sql.
 */
import { supabaseAdmin as supabase } from './supabaseAdminClient.js';
import { nextOpeningAt } from './storeHours.js';

const CHECK_MS = 30 * 1000;
const isMissingTable = (e) => /42P01|PGRST205/.test(`${e?.code || ''} ${e?.message || ''}`);

export class ReopenError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Remember when this store opens again. Call before switching it off. */
export async function scheduleReopen(storeId, operatingHours, { db = supabase, now = new Date() } = {}) {
  const at = nextOpeningAt(operatingHours, now);
  if (!at) {
    throw new ReopenError('This store has no opening hours to go by. Set its hours first, or close it until you open it again.');
  }
  const { error } = await db.from('store_reopens').upsert({ store_id: storeId, reopen_at: at.toISOString() });
  if (error) {
    if (isMissingTable(error)) {
      throw new ReopenError('This needs the database update first (migration 2026-12-16-store-reopens.sql).', 503);
    }
    throw new Error(error.message);
  }
  return at;
}

/** Someone used the switch by hand: that decides, not an earlier schedule. */
export async function cancelReopen(storeId, { db = supabase } = {}) {
  const { error } = await db.from('store_reopens').delete().eq('store_id', storeId);
  if (error && !isMissingTable(error)) throw new Error(error.message);
}

/** store id → when it reopens, for the admin dashboard. */
export async function reopenTimes(storeIds, { db = supabase } = {}) {
  if (!storeIds.length) return new Map();
  const { data, error } = await db.from('store_reopens').select('store_id, reopen_at').in('store_id', storeIds);
  if (error) return new Map();
  return new Map((data || []).map((r) => [r.store_id, r.reopen_at]));
}

/** Switch on every store whose time has come. */
export async function reopenDueStores({ db = supabase, now = new Date() } = {}) {
  const { data, error } = await db.from('store_reopens').select('store_id').lte('reopen_at', now.toISOString());
  if (error) {
    if (!isMissingTable(error)) console.warn('[storeReopen] check failed:', error.message);
    return;
  }
  for (const { store_id: id } of data || []) {
    const { error: openError } = await db.from('stores').update({ is_open: true }).eq('id', id);
    if (openError) {
      console.warn('[storeReopen] could not open store (will retry):', id, openError.message);
      continue;
    }
    await db.from('store_reopens').delete().eq('store_id', id).lte('reopen_at', now.toISOString());
    console.log('[storeReopen] opened store', id);
  }
}

let timer = null;
export function startStoreReopens() {
  if (timer || !supabase || process.env.NODE_ENV === 'test') return;
  const run = () => reopenDueStores().catch((err) => console.warn('[storeReopen]', err?.message));
  run();
  timer = setInterval(run, CHECK_MS);
  timer.unref?.();
}
