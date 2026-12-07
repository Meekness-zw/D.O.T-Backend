import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRunAt, normalizeSchedule, parseTime, ScheduleError } from '../src/scheduledNotifications.js';

// Harare is UTC+2: 08:00 in Harare is 06:00 UTC.
test('daily: today if the time is still ahead, else tomorrow', () => {
  const s = { repeat: 'daily', send_time: '08:00' };
  assert.equal(nextRunAt(s, new Date('2026-12-07T05:00:00Z')).toISOString(), '2026-12-07T06:00:00.000Z');
  assert.equal(nextRunAt(s, new Date('2026-12-07T06:00:00Z')).toISOString(), '2026-12-08T06:00:00.000Z');
  // 23:30 UTC on the 7th is already 01:30 on the 8th in Harare.
  assert.equal(nextRunAt(s, new Date('2026-12-07T23:30:00Z')).toISOString(), '2026-12-08T06:00:00.000Z');
});

test('daily on some weekdays only', () => {
  // 2026-12-07 is a Monday. Weekends only (Sat 6, Sun 0) → Saturday the 12th.
  const s = { repeat: 'daily', send_time: '10:00', days: [0, 6] };
  assert.equal(nextRunAt(s, new Date('2026-12-07T05:00:00Z')).toISOString(), '2026-12-12T08:00:00.000Z');
});

test('once: that date and time, never after', () => {
  const s = { repeat: 'once', send_time: '18:30', send_date: '2026-12-24' };
  assert.equal(nextRunAt(s, new Date('2026-12-07T00:00:00Z')).toISOString(), '2026-12-24T16:30:00.000Z');
  assert.equal(nextRunAt(s, new Date('2026-12-25T00:00:00Z')), null);
});

test('checks the form', () => {
  assert.equal(parseTime('7:05'), 425);
  assert.equal(parseTime('24:00'), null);
  const ok = normalizeSchedule({ title: 'Lunch deals', message: '10% off', audience: 'customer', repeat: 'daily', time: '7:05', days: [1, 2, 3, 4, 5, 6, 0] });
  assert.equal(ok.send_time, '07:05');
  assert.equal(ok.days, null); // all seven days = every day
  assert.throws(() => normalizeSchedule({ title: 'x', message: 'y', repeat: 'once', time: '08:00' }), ScheduleError);
  assert.throws(() => normalizeSchedule({ title: 'x', message: 'y', time: 'soon' }), ScheduleError);
});
