/**
 * Scheduled notifications from the admin dashboard: an announcement that goes
 * out by itself at a set time, once or every day (optionally only on some
 * weekdays). Sent exactly like "Send now" (see broadcastRoutes.js).
 *
 * Times are Harare time (CAT, UTC+2, no daylight saving).
 * Table: migrations/2026-12-07-scheduled-notifications.sql.
 *
 *   GET    /admin/scheduled-notifications        → { schedules }
 *   POST   /admin/scheduled-notifications        { title, message, audience, repeat, time, date?, days? }
 *   PATCH  /admin/scheduled-notifications/:id    any of those, or { is_active }
 *   DELETE /admin/scheduled-notifications/:id
 *
 * The server checks once a minute and sends what is due. Each due row is
 * claimed with a conditional update first, so two servers never both send it.
 */
import { supabaseAdmin as supabase } from './supabaseAdminClient.js';
import { logAdminAction } from './adminAuth.js';
import { sendBroadcast, validateBroadcast } from './broadcastRoutes.js';

export const HARARE_OFFSET_MINUTES = 120;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const FIELDS = 'id, title, message, audience, repeat, send_time, send_date, days, is_active, next_run_at, last_sent_at, last_result, created_at';

export class ScheduleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function isMissingTable(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  return /42P01|PGRST205/.test(text) || /scheduled_notifications/.test(text) && /does not exist|schema cache/.test(text);
}

/** "07:30" → minutes after midnight, or null. */
export function parseTime(value) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** Harare midnight (as a UTC Date) of the Harare day that contains `at`. */
function harareMidnight(at) {
  const local = new Date(at.getTime() + HARARE_OFFSET_MINUTES * MINUTE);
  const midnightLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnightLocal - HARARE_OFFSET_MINUTES * MINUTE);
}

/**
 * When a schedule next goes out, strictly after `after`; null if never again
 * (a one-off whose time has passed).
 */
export function nextRunAt(schedule, after = new Date()) {
  const minutes = parseTime(schedule.send_time);
  if (minutes == null) return null;
  if (schedule.repeat === 'once') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(schedule.send_date || ''));
    if (!m) return null;
    const at = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + (minutes - HARARE_OFFSET_MINUTES) * MINUTE);
    return at > after ? at : null;
  }
  const days = Array.isArray(schedule.days) && schedule.days.length ? new Set(schedule.days.map(Number)) : null;
  const start = harareMidnight(after);
  for (let i = 0; i <= 7; i += 1) {
    const midnight = new Date(start.getTime() + i * DAY);
    const at = new Date(midnight.getTime() + minutes * MINUTE);
    // Weekday in Harare: midnight + offset lands on that calendar day in UTC terms.
    const weekday = new Date(midnight.getTime() + HARARE_OFFSET_MINUTES * MINUTE).getUTCDay();
    if (at > after && (!days || days.has(weekday))) return at;
  }
  return null;
}

/** Check a schedule from the dashboard. `partial` for edits. */
export function normalizeSchedule(body = {}, existing = null) {
  const merged = { ...(existing || {}), ...body };
  const text = validateBroadcast({ title: merged.title, message: merged.message, audience: merged.audience || 'all' });
  if (text.error) throw new ScheduleError(text.error);
  const repeat = merged.repeat === 'once' ? 'once' : 'daily';
  const time = String(merged.time ?? merged.send_time ?? '').trim();
  if (parseTime(time) == null) throw new ScheduleError('Pick a time, e.g. 08:00');
  const out = {
    title: text.title,
    message: text.message,
    audience: text.audience,
    repeat,
    send_time: time.padStart(5, '0'),
    send_date: null,
    days: null,
  };
  if (repeat === 'once') {
    const date = String(merged.date ?? merged.send_date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ScheduleError('Pick the date to send it');
    out.send_date = date;
  } else {
    const days = Array.isArray(merged.days) ? [...new Set(merged.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : [];
    if (Array.isArray(merged.days) && merged.days.length && !days.length) throw new ScheduleError('Pick at least one day');
    out.days = days.length && days.length < 7 ? days : null; // null = every day
  }
  return out;
}

/** Send every schedule that is due. Returns how many went out. */
export async function runDueSchedules(now = new Date()) {
  if (!supabase) return 0;
  const { data, error } = await supabase
    .from('scheduled_notifications')
    .select(FIELDS)
    .eq('is_active', true)
    .lte('next_run_at', now.toISOString())
    .order('next_run_at', { ascending: true })
    .limit(20);
  if (error) {
    if (!isMissingTable(error)) console.warn('[scheduled] load failed:', error.message);
    return 0;
  }
  let sent = 0;
  for (const row of data || []) {
    const next = nextRunAt(row, now);
    // Claim it: only the server whose update matches the old next_run_at sends.
    const { data: claimed, error: claimError } = await supabase
      .from('scheduled_notifications')
      .update({
        next_run_at: next ? next.toISOString() : null,
        is_active: !!next,
        last_sent_at: now.toISOString(),
      })
      .eq('id', row.id)
      .eq('next_run_at', row.next_run_at)
      .select('id')
      .maybeSingle();
    if (claimError || !claimed) continue;
    // Too late (the server was down for hours): skip it rather than send a
    // breakfast deal at night. The next run is already set.
    const lateMinutes = (now - new Date(row.next_run_at)) / MINUTE;
    let result;
    if (lateMinutes > 30) {
      result = { skipped: 'late', late_minutes: Math.round(lateMinutes) };
    } else {
      try {
        result = await sendBroadcast({ title: row.title, message: row.message, audience: row.audience });
        sent += 1;
      } catch (err) {
        result = { error: err?.message || 'send failed' };
      }
    }
    await supabase.from('scheduled_notifications').update({ last_result: result }).eq('id', row.id);
    // Shows in the dashboard's "Sent" list like any other notification.
    if (!result.skipped && !result.error) {
      await logAdminAction({
        req: null,
        user: { role: 'schedule', username: 'Scheduled' },
        action: 'notification.broadcast',
        detail: { title: row.title, message: row.message, scheduled_id: row.id, ...result },
      }).catch(() => {});
    }
  }
  return sent;
}

let timer = null;
/** Start the once-a-minute check (not in tests). */
export function startScheduledNotifications() {
  if (timer || !supabase || process.env.NODE_ENV === 'test') return;
  timer = setInterval(() => {
    runDueSchedules().catch((err) => console.warn('[scheduled] run failed:', err?.message));
  }, MINUTE);
  timer.unref?.();
}

function present(row) {
  return { ...row, time: row.send_time, date: row.send_date };
}

function sendError(res, error, where) {
  if (error instanceof ScheduleError) return res.status(error.status).json({ error: error.message });
  if (isMissingTable(error)) {
    return res.status(503).json({ error: 'Scheduled notifications need the database update first.', setup_required: true });
  }
  console.error(`${where} error:`, error);
  return res.status(500).json({ error: 'Something went wrong with scheduled notifications', details: error?.message });
}

export function registerScheduledNotificationRoutes(app, requireAdmin) {
  const base = '/admin/scheduled-notifications';
  const audit = (req, action, detail) =>
    logAdminAction({ req, user: req.adminUser || { role: req.dashboardRole }, action, detail }).catch(() => {});

  app.get(base, requireAdmin, async (req, res) => {
    try {
      const { data, error } = await supabase.from('scheduled_notifications').select(FIELDS).order('created_at', { ascending: false }).limit(200);
      if (error) {
        if (isMissingTable(error)) return res.json({ schedules: [], setup_required: true });
        throw error;
      }
      return res.json({ schedules: (data || []).map(present) });
    } catch (error) {
      return sendError(res, error, `get ${base}`);
    }
  });

  app.post(base, requireAdmin, async (req, res) => {
    try {
      const row = normalizeSchedule(req.body || {});
      const next = nextRunAt(row);
      if (!next) throw new ScheduleError('That time has already passed. Pick a time in the future.');
      const { data, error } = await supabase
        .from('scheduled_notifications')
        .insert({ ...row, is_active: true, next_run_at: next.toISOString(), created_by_role: req.dashboardRole || 'admin' })
        .select(FIELDS)
        .single();
      if (error) throw error;
      await audit(req, 'notification.schedule.create', { id: data.id, title: data.title, repeat: data.repeat, time: data.send_time });
      return res.status(201).json({ schedule: present(data) });
    } catch (error) {
      return sendError(res, error, `post ${base}`);
    }
  });

  app.patch(`${base}/:id`, requireAdmin, async (req, res) => {
    try {
      const { data: existing, error: loadError } = await supabase.from('scheduled_notifications').select(FIELDS).eq('id', req.params.id).maybeSingle();
      if (loadError) throw loadError;
      if (!existing) throw new ScheduleError('Schedule not found', 404);
      const body = req.body || {};
      const onlyToggle = Object.keys(body).every((k) => k === 'is_active');
      const row = onlyToggle ? {} : normalizeSchedule(body, existing);
      const merged = { ...existing, ...row };
      const isActive = body.is_active === undefined ? existing.is_active || !onlyToggle : body.is_active !== false;
      let next = null;
      if (isActive) {
        next = nextRunAt(merged);
        if (!next) throw new ScheduleError('That time has already passed. Pick a time in the future.');
      }
      const { data, error } = await supabase
        .from('scheduled_notifications')
        .update({ ...row, is_active: isActive, next_run_at: next ? next.toISOString() : null, updated_at: new Date().toISOString() })
        .eq('id', req.params.id)
        .select(FIELDS)
        .single();
      if (error) throw error;
      await audit(req, 'notification.schedule.update', { id: data.id, title: data.title, is_active: data.is_active });
      return res.json({ schedule: present(data) });
    } catch (error) {
      return sendError(res, error, `patch ${base}/:id`);
    }
  });

  app.delete(`${base}/:id`, requireAdmin, async (req, res) => {
    try {
      const { data, error } = await supabase.from('scheduled_notifications').delete().eq('id', req.params.id).select('id, title').maybeSingle();
      if (error) throw error;
      if (!data) throw new ScheduleError('Schedule not found', 404);
      await audit(req, 'notification.schedule.delete', { id: data.id, title: data.title });
      return res.json({ success: true });
    } catch (error) {
      return sendError(res, error, `delete ${base}/:id`);
    }
  });
}
