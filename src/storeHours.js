/**
 * Store operating hours → whether customers can order right now.
 * Normalizes JSON from `stores.operating_hours` (merchant onboarding, PATCH, or manual DB edits).
 *
 * Supported shapes:
 * - { timezone?, monday: { open, close }, ... }  (from StoreDetailsScreen / onboarding)
 * - { timezone?, weekly: { monday: {...} } } | { schedule: {...} } | { days: {...} }
 * - { every_day: { open, close } } (applied to all weekdays present or all 7 if used alone)
 * - Per-day string: "08:00-20:00" or { hours: "08:00-20:00" }
 * - Aliases: opens_at/closes_at, start/end, from/to
 * - JSON string (if driver returns string)
 * - Array: [{ day: "monday", open, close }]
 */

const DEFAULT_TZ = 'Africa/Harare';

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

function capitalizeDay(dayKey) {
  return dayKey ? dayKey.charAt(0).toUpperCase() + dayKey.slice(1) : '';
}

function parseTimeToMinutes(str) {
  if (str == null) return null;
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  if (m[1] === '24' && m[2] === '00') return 0; // midnight
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

/**
 * A day's hours in minutes, reading obvious 12-hour slips the way
 * dayHoursProblem (below) suggests fixing them, so a typo never keeps a
 * store open through the night or the early morning:
 *   11:00-09:00 → 11:00-21:00  (closing "9" meant 9 pm, not 9 am next day)
 *   00:30-17:00 → 12:30-17:00  (opening "12:30" typed as just after midnight)
 * Real late nights (18:00-02:00) and 24-hour days are left alone.
 */
function dayMinutes(day) {
  let open = parseTimeToMinutes(day?.open);
  let close = parseTimeToMinutes(day?.close);
  if (open == null || close == null) return { open, close };
  if (close < open && close > 6 * 60 && 24 * 60 - open + close > 16 * 60 && close + 12 * 60 > open) {
    close += 12 * 60;
  } else if (open < 5 * 60 && close > 6 * 60 && close < 22 * 60 && open + 12 * 60 < close) {
    open += 12 * 60;
  }
  return { open, close };
}

/** "08:00-20:00" or "08:00 - 20:00" */
function parseHoursRangeString(str) {
  if (!str || typeof str !== 'string') return { open: null, close: null };
  const m = str
    .trim()
    .match(/^(\d{1,2}:\d{2})\s*[\u2013\-–]\s*(\d{1,2}:\d{2})$/);
  if (!m) return { open: null, close: null };
  return { open: m[1], close: m[2] };
}

function getWeekdayKey(date, timeZone) {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(date);
  return String(wd).toLowerCase();
}

function getMinutesInTimezone(date, timeZone) {
  const hm = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const parts = hm.split(':');
  if (parts.length < 2) return 0;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function coerceRootObject(raw) {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      return typeof p === 'object' && p !== null ? p : null;
    } catch {
      return null;
    }
  }
  if (Array.isArray(raw)) {
    const map = {};
    let tz = null;
    raw.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const dk = String(row.day || row.weekday || '').toLowerCase();
      if (WEEKDAYS.includes(dk)) {
        map[dk] = row;
        if (row.timezone || row.tz) tz = row.timezone || row.tz;
      }
    });
    if (Object.keys(map).length === 0) return null;
    return { ...map, timezone: tz || undefined };
  }
  if (typeof raw === 'object') return raw;
  return null;
}

/**
 * Read one day's value from merged sources (flat + weekly + schedule + days).
 */
function pickDayRaw(oh, dayKey) {
  if (!oh || typeof oh !== 'object') return undefined;
  const cap = capitalizeDay(dayKey);
  return (
    oh[dayKey] ??
    oh[cap] ??
    oh.weekly?.[dayKey] ??
    oh.weekly?.[cap] ??
    oh.schedule?.[dayKey] ??
    oh.schedule?.[cap] ??
    oh.days?.[dayKey] ??
    oh.days?.[cap]
  );
}

/**
 * @returns {{ open: string|null, close: string|null, closed: boolean }}
 */
function normalizeDaySlot(raw) {
  if (raw == null) return { open: null, close: null, closed: false };

  if (typeof raw === 'string') {
    const r = parseHoursRangeString(raw);
    if (r.open && r.close) return { open: r.open, close: r.close, closed: false };
    return { open: null, close: null, closed: false };
  }

  if (typeof raw !== 'object') return { open: null, close: null, closed: false };

  if (raw.closed === true || raw.is_closed === true) {
    return { open: null, close: null, closed: true };
  }

  let open =
    raw.open ??
    raw.opens_at ??
    raw.start ??
    raw.from ??
    null;
  let close =
    raw.close ??
    raw.closes_at ??
    raw.end ??
    raw.to ??
    null;

  if (typeof raw.hours === 'string' && (!open || !close)) {
    const r = parseHoursRangeString(raw.hours);
    open = open || r.open;
    close = close || r.close;
  }

  if (open != null && typeof open !== 'string') open = String(open);
  if (close != null && typeof close !== 'string') close = String(close);

  return {
    open: open || null,
    close: close || null,
    closed: false,
  };
}

/**
 * Build per-day map from DB object. Returns null if nothing looks like a schedule.
 */
function buildDayMapFromOperatingHours(oh) {
  const root = coerceRootObject(oh);
  if (!root || typeof root !== 'object') return null;

  const tz = String(root.timezone || root.tz || DEFAULT_TZ).trim() || DEFAULT_TZ;
  const days = {};

  const every = root.every_day;

  if (every && typeof every === 'object' && every.closed === true) {
    for (const d of WEEKDAYS) {
      days[d] = { closed: true };
    }
    return { timezone: tz, days };
  }

  const useEvery =
    every &&
    typeof every === 'object' &&
    !every.closed &&
    (every.open || every.close || every.hours);

  for (const d of WEEKDAYS) {
    let raw = pickDayRaw(root, d);
    if (raw === undefined && useEvery) raw = every;
    if (raw === undefined) continue;

    const slot = normalizeDaySlot(raw);
    if (slot.closed) {
      days[d] = { closed: true };
      continue;
    }
    if (slot.open && slot.close) {
      days[d] = { open: slot.open, close: slot.close };
    }
  }

  if (Object.keys(days).length === 0) return null;

  return { timezone: tz, days };
}

/**
 * @returns {{ accepting: boolean, reason: 'inactive'|'manual_closed'|'outside_hours'|null, message: string }}
 */
// "Close all stores" from the admin dashboard (platformSettings.js keeps this
// in step with the database). While it is on, no store takes orders.
let platformClosure = { closed: false, message: null };

export function setPlatformClosure(state) {
  platformClosure = { closed: !!state?.closed, message: state?.message || null };
}

export function getPlatformClosure() {
  return platformClosure;
}

export const PLATFORM_CLOSED_MESSAGE = 'All stores on DOT are closed right now. Please check back later.';

export function getStoreOrderEligibility(store, now = new Date()) {
  if (!store) {
    return { accepting: false, reason: 'inactive', message: 'Store not found.' };
  }
  if (store.is_active === false) {
    return { accepting: false, reason: 'inactive', message: 'This store is not available.' };
  }
  if (platformClosure.closed) {
    return { accepting: false, reason: 'platform_closed', message: platformClosure.message || PLATFORM_CLOSED_MESSAGE };
  }
  if (store.is_open === false) {
    return {
      accepting: false,
      reason: 'manual_closed',
      message: 'This store is closed right now.',
    };
  }

  const normalized = buildDayMapFromOperatingHours(store.operating_hours);

  if (!normalized) {
    const accepting = store.is_open !== false;
    return {
      accepting,
      reason: accepting ? null : 'manual_closed',
      message: accepting ? '' : 'This store is closed right now.',
    };
  }

  const { timezone: tz, days } = normalized;
  const dayKey = getWeekdayKey(now, tz);
  const cur = getMinutesInTimezone(now, tz);

  // After midnight, last night's hours may still be running: Friday
  // 18:00-02:00 covers 01:00 on Saturday, whatever Saturday's own hours are.
  const yesterday = days[WEEKDAYS[(WEEKDAYS.indexOf(dayKey) + 6) % 7]];
  const { open: lateOpen, close: lateClose } = dayMinutes(yesterday);
  if (lateOpen != null && lateClose != null && lateClose <= lateOpen && cur < lateClose) {
    return { accepting: true, reason: null, message: '' };
  }

  const day = days[dayKey];
  // No row for today while other days have one: closed today.
  if (day === undefined || day.closed === true) {
    return {
      accepting: false,
      reason: 'outside_hours',
      message: 'This store is closed today.',
    };
  }

  const { open: openM, close: closeM } = dayMinutes(day);

  // Times that cannot be read: go by the switch, which is on here.
  if (openM == null || closeM == null) return { accepting: true, reason: null, message: '' };

  // Closing at or before the opening time means closing after midnight.
  const inside = cur >= openM && (closeM <= openM || cur < closeM);
  if (!inside) {
    return {
      accepting: false,
      reason: 'outside_hours',
      message: 'This store is outside its opening hours.',
    };
  }

  return { accepting: true, reason: null, message: '' };
}

/**
 * What is wrong with one day's hours, or null. Catches 12-hour times typed
 * into a 24-hour field: "12:00-9:00" would keep a store open until 9 in the
 * morning, and "00:30-17:00" opens it half an hour after midnight.
 */
export function dayHoursProblem(open, close) {
  const o = parseTimeToMinutes(open);
  const c = parseTimeToMinutes(close);
  if (o == null || c == null) return 'Use 24-hour times, like 10:00 to 21:00.';
  if (c < o && c > 6 * 60 && 24 * 60 - o + c > 16 * 60) {
    const hint = c < 12 * 60 ? ` For ${close} at night, use ${fmtMinutes(c + 12 * 60)}.` : '';
    return `${open} to ${close} means closing at ${close} the next day.${hint}`;
  }
  if (o < 5 * 60 && c > 6 * 60 && c < 22 * 60) {
    return `${open} is just after midnight. For the afternoon, use ${fmtMinutes(o + 12 * 60)}.`;
  }
  return null;
}

function fmtMinutes(total) {
  const m = total % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** The first problem in a week of hours ("Friday: ..."), or null. */
export function operatingHoursProblem(oh) {
  const root = coerceRootObject(oh);
  if (!root) return null;
  for (const d of [...WEEKDAYS.slice(1), WEEKDAYS[0]]) {
    const raw = pickDayRaw(root, d);
    if (raw == null) continue;
    const slot = normalizeDaySlot(raw);
    if (slot.closed) continue;
    const problem = dayHoursProblem(slot.open, slot.close);
    if (problem) return `${capitalizeDay(d)}: ${problem}`;
  }
  return null;
}

/** Today's hours as text: "10:00–21:00", "Closed", or null when none are set. */
export function hoursToday(oh, now = new Date()) {
  const normalized = buildDayMapFromOperatingHours(oh);
  if (!normalized) return null;
  const day = normalized.days[getWeekdayKey(now, normalized.timezone)];
  return !day || day.closed ? 'Closed' : `${day.open}–${day.close}`;
}

/** The next time this store's hours start, or null if they never do. */
export function nextOpeningAt(oh, now = new Date()) {
  const normalized = buildDayMapFromOperatingHours(oh);
  if (!normalized) return null;
  const { timezone: tz, days } = normalized;
  const today = WEEKDAYS.indexOf(getWeekdayKey(now, tz));
  const cur = getMinutesInTimezone(now, tz);
  const minute = Math.floor(now.getTime() / 60000);
  for (let d = 0; d <= 7; d += 1) {
    const { open } = dayMinutes(days[WEEKDAYS[(today + d) % 7]]);
    const away = open == null ? 0 : d * 24 * 60 + open - cur;
    if (away > 0) return new Date((minute + away) * 60000);
  }
  return null;
}

/** @deprecated internal — exported for tests */
export function _testNormalizeOperatingHours(oh) {
  return buildDayMapFromOperatingHours(oh);
}

export function enrichStoreForCustomerListing(store, now = new Date()) {
  const { accepting, reason, message } = getStoreOrderEligibility(store, now);
  return {
    ...store,
    // So apps that work out open/closed themselves also see it closed.
    ...(reason === 'platform_closed' ? { is_open: false } : {}),
    is_open_now: accepting,
    closed_reason: accepting ? null : reason,
    closed_message: accepting ? null : message,
  };
}

export function assertStoreAcceptingOrders(store, now = new Date()) {
  const el = getStoreOrderEligibility(store, now);
  if (el.accepting) return { ok: true };
  return {
    ok: false,
    status: 403,
    body: {
      error: 'STORE_CLOSED',
      code: 'STORE_CLOSED',
      details: el.message || 'This store is closed.',
      reason: el.reason,
    },
  };
}
