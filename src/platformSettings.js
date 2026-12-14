/**
 * "Close all stores" from the admin dashboard: one switch that stops every
 * store taking orders (late night, a holiday, an outage). It does not touch
 * each store's own open/closed switch, so turning it off puts every store
 * back exactly as it was. Table: migrations/2026-12-14-close-all-stores-and-push-devices.sql.
 *
 *   GET /admin/platform/stores-closed → { closed, message, updated_at }
 *   PUT /admin/platform/stores-closed { closed, message? }   (admin only)
 *   GET /platform/status              → { stores_closed, message }   (public)
 *
 * The flag lives in storeHours.js so every open/closed check sees it; it is
 * re-read from the database every 15 seconds (several servers stay in step).
 */
import { supabaseAdmin as supabase } from './supabaseAdminClient.js';
import { logAdminAction } from './adminAuth.js';
import { getPlatformClosure, setPlatformClosure, PLATFORM_CLOSED_MESSAGE } from './storeHours.js';

const KEY = 'stores_closed';
const REFRESH_MS = 15 * 1000;
let loadedAt = 0;
let updatedAt = null;

function isMissingTable(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  return /42P01|PGRST205/.test(text);
}

/** Read the switch from the database (at most every 15 seconds unless forced). */
export async function refreshPlatformClosure({ force = false } = {}) {
  if (!supabase) return getPlatformClosure();
  if (!force && Date.now() - loadedAt < REFRESH_MS) return getPlatformClosure();
  const { data, error } = await supabase.from('platform_settings').select('value, updated_at').eq('key', KEY).maybeSingle();
  loadedAt = Date.now();
  if (error) {
    if (!isMissingTable(error)) console.warn('[platform] load failed:', error.message);
    return getPlatformClosure();
  }
  setPlatformClosure({ closed: !!data?.value?.closed, message: data?.value?.message || null });
  updatedAt = data?.updated_at || null;
  return getPlatformClosure();
}

let timer = null;
export function startPlatformSettings() {
  if (timer || !supabase || process.env.NODE_ENV === 'test') return;
  refreshPlatformClosure({ force: true }).catch(() => {});
  timer = setInterval(() => refreshPlatformClosure({ force: true }).catch(() => {}), REFRESH_MS);
  timer.unref?.();
}

export function registerPlatformSettingsRoutes(app, requireAdmin) {
  app.get('/platform/status', async (req, res) => {
    const state = await refreshPlatformClosure();
    return res.json({ stores_closed: state.closed, message: state.closed ? state.message || PLATFORM_CLOSED_MESSAGE : null });
  });

  app.get('/admin/platform/stores-closed', requireAdmin, async (req, res) => {
    const state = await refreshPlatformClosure({ force: true });
    return res.json({ closed: state.closed, message: state.message, default_message: PLATFORM_CLOSED_MESSAGE, updated_at: updatedAt });
  });

  app.put('/admin/platform/stores-closed', requireAdmin, async (req, res) => {
    try {
      if ((req.dashboardRole || 'admin') !== 'admin') {
        return res.status(403).json({ error: 'Only an admin can close or open all stores' });
      }
      const closed = req.body?.closed === true;
      const message = String(req.body?.message || '').trim().slice(0, 200) || null;
      const now = new Date().toISOString();
      const { error } = await supabase
        .from('platform_settings')
        .upsert({ key: KEY, value: { closed, message }, updated_at: now, updated_by: req.adminUser?.username || req.dashboardRole || null });
      if (error) {
        if (isMissingTable(error)) {
          return res.status(503).json({ error: 'This needs the database update first (migration 2026-12-14-close-all-stores-and-push-devices.sql).', setup_required: true });
        }
        throw error;
      }
      setPlatformClosure({ closed, message });
      loadedAt = Date.now();
      updatedAt = now;
      await logAdminAction({
        req,
        user: req.adminUser || { role: req.dashboardRole },
        action: closed ? 'stores.close_all' : 'stores.open_all',
        detail: { message },
      }).catch(() => {});
      return res.json({ closed, message, updated_at: now });
    } catch (error) {
      console.error('put /admin/platform/stores-closed error:', error);
      return res.status(500).json({ error: 'Could not change the stores', details: error.message });
    }
  });
}
