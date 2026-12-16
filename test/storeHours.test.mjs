import test from 'node:test';
import assert from 'node:assert/strict';
import { getStoreOrderEligibility, nextOpeningAt, operatingHoursProblem, hoursToday } from '../src/storeHours.js';
import { scheduleReopen, cancelReopen, reopenDueStores } from '../src/storeReopen.js';

// Harare time. 17 Dec 2026 is a Thursday.
const at = (day, time) => new Date(`2026-12-${day}T${time}:00+02:00`);
const hours = {
  thursday: { open: '10:00', close: '02:00' },
  friday: { open: '18:00', close: '03:00' },
  saturday: { closed: true },
  sunday: { open: '10:00', close: '00:00' },
  monday: { closed: true },
};
const open = (when, oh = hours) => getStoreOrderEligibility({ is_open: true, operating_hours: oh }, when).accepting;

test('late nights: open past midnight on the night it opened, closed on time', () => {
  assert.equal(open(at(17, '01:00')), false); // Wednesday night had no late hours
  assert.equal(open(at(17, '09:59')), false);
  assert.equal(open(at(17, '10:00')), true);
  assert.equal(open(at(17, '23:59')), true);
  assert.equal(open(at(18, '01:59')), true); // Friday 01:59 is still Thursday night
  assert.equal(open(at(18, '02:00')), false); // not Friday's 03:00
  assert.equal(open(at(18, '17:59')), false);
  assert.equal(open(at(19, '02:59')), true); // Saturday is a closed day, but Friday night runs on
  assert.equal(open(at(19, '03:00')), false);
  assert.equal(open(at(20, '23:59')), true);
  assert.equal(open(at(21, '00:00')), false); // closes at midnight
});

test('closing time is exact, and the switch still wins', () => {
  const oh = { thursday: { open: '10:00', close: '17:00' } };
  assert.equal(open(at(17, '16:59'), oh), true);
  assert.equal(open(at(17, '17:00'), oh), false);
  assert.equal(getStoreOrderEligibility({ is_open: false, operating_hours: hours }, at(18, '01:00')).reason, 'manual_closed');
});

test('midnight can be typed 00:00 or 24:00, and equal times mean all day', () => {
  for (const close of ['00:00', '24:00']) {
    assert.equal(open(at(17, '23:59'), { thursday: { open: '10:00', close } }), true);
    assert.equal(open(at(18, '00:30'), { thursday: { open: '10:00', close } }), false);
  }
  assert.equal(open(at(17, '04:00'), { wednesday: { closed: true }, thursday: { open: '00:00', close: '00:00' } }), true);
});

test('12-hour times typed by mistake are refused; real late hours are fine', () => {
  const p = (o, c) => operatingHoursProblem({ friday: { open: o, close: c } });
  assert.match(p('12:00', '9:00'), /^Friday: .*21:00/);
  assert.match(p('00:30', '17:00'), /12:30/);
  assert.match(p('10:00', 'late'), /24-hour/);
  assert.ok(operatingHoursProblem({ friday: '9am-5pm' }));
  for (const [o, c] of [['10:00', '17:00'], ['10:00', '00:00'], ['10:00', '02:00'], ['08:00', '05:00'], ['18:00', '08:00'], ['00:00', '00:00'], ['00:00', '23:59'], ['06:00', '22:00']]) {
    assert.equal(p(o, c), null, `${o}-${c}`);
  }
  assert.equal(operatingHoursProblem(null), null);
  assert.equal(operatingHoursProblem({ friday: { closed: true }, timezone: 'Africa/Harare' }), null);
});

test('next opening skips closed days; today reads as text', () => {
  assert.equal(nextOpeningAt(hours, at(17, '09:00')).toISOString(), at(17, '10:00').toISOString());
  assert.equal(nextOpeningAt(hours, at(17, '20:00')).toISOString(), at(18, '18:00').toISOString());
  assert.equal(nextOpeningAt(hours, at(18, '20:00')).toISOString(), at(20, '10:00').toISOString());
  assert.equal(nextOpeningAt({ friday: { closed: true } }, at(17, '20:00')), null);
  assert.equal(hoursToday(hours, at(17, '20:00')), '10:00–02:00');
  assert.equal(hoursToday(hours, at(19, '20:00')), 'Closed');
});

test('a store closed until next opening comes back by itself, and only then', async () => {
  const stores = { a: { is_open: false } };
  let rows = [];
  const db = {
    from(table) {
      let op; let v; const f = [];
      const q = {
        select() { return q; },
        upsert(row) { rows = [...rows.filter((r) => r.store_id !== row.store_id), row]; return Promise.resolve({ error: null }); },
        update(x) { op = 'update'; v = x; return q; },
        delete() { op = 'delete'; return q; },
        eq(c, x) { f.push((r) => r[c] === x); if (op === 'update') Object.assign(stores[x], v); return q; },
        lte(c, x) { f.push((r) => r[c] <= x); return q; },
        then(done) {
          const hit = table === 'store_reopens' ? rows.filter((r) => f.every((m) => m(r))) : [];
          if (op === 'delete') rows = rows.filter((r) => !hit.includes(r));
          return done({ data: hit, error: null });
        },
      };
      return q;
    },
  };
  await scheduleReopen('a', hours, { db, now: at(17, '20:00') });
  await reopenDueStores({ db, now: at(18, '17:59') });
  assert.equal(stores.a.is_open, false);
  await reopenDueStores({ db, now: at(18, '18:00') });
  assert.equal(stores.a.is_open, true);
  assert.equal(rows.length, 0);

  stores.a.is_open = false;
  await scheduleReopen('a', hours, { db, now: at(17, '20:00') });
  await cancelReopen('a', { db });
  await reopenDueStores({ db, now: at(25, '18:00') });
  assert.equal(stores.a.is_open, false);
  await assert.rejects(scheduleReopen('a', null, { db }), /no opening hours/);
});
