// Pin a timezone with daylight saving so the DST test means something.
// (Each test file runs in its own process, so this only affects this file.)
process.env.TZ = 'America/New_York';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayKey, addDays, dayRange, splitByHour, weekStartKey, formatDuration, formatAxis, MINUTE_MS, HOUR_MS,
} from '../lib/time.js';

const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

test('dayKey uses the local calendar day', () => {
  assert.equal(dayKey(at(2026, 12, 1, 0, 0)), '2026-12-01');
  assert.equal(dayKey(at(2026, 12, 1, 23, 59)), '2026-12-01');
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(dayRange('2026-11-29', 3), ['2026-11-29', '2026-11-30', '2026-12-01']);
});

test('splitByHour splits a session across midnight into two days', () => {
  const parts = splitByHour(at(2026, 11, 30, 23, 40), at(2026, 12, 1, 0, 20));
  assert.deepEqual(parts, [
    { day: '2026-11-30', hour: 23, ms: 20 * MINUTE_MS },
    { day: '2026-12-01', hour: 0, ms: 20 * MINUTE_MS },
  ]);
});

test('splitByHour inside one hour returns one piece', () => {
  const parts = splitByHour(at(2026, 12, 1, 14, 5), at(2026, 12, 1, 14, 6));
  assert.deepEqual(parts, [{ day: '2026-12-01', hour: 14, ms: MINUTE_MS }]);
});

test('splitByHour with an empty or reversed span returns nothing', () => {
  assert.deepEqual(splitByHour(5, 5), []);
  assert.deepEqual(splitByHour(10, 5), []);
});

test('splitByHour handles the DST jump (the 2am hour does not exist)', () => {
  // US clocks jump from 02:00 to 03:00 on 2026-03-08.
  const start = at(2026, 3, 8, 1, 30);
  const end = start + HOUR_MS; // one real hour later = 03:30 local
  const parts = splitByHour(start, end);
  assert.equal(parts.reduce((s, p) => s + p.ms, 0), HOUR_MS);
  assert.deepEqual(parts.map((p) => p.hour), [1, 3]);
});

test('weekStartKey honours the first day of the week', () => {
  // 2026-12-02 is a Wednesday.
  assert.equal(weekStartKey('2026-12-02', 0), '2026-11-29'); // Sunday start
  assert.equal(weekStartKey('2026-12-02', 1), '2026-11-30'); // Monday start
  assert.equal(weekStartKey('2026-11-29', 0), '2026-11-29'); // already the first day
});

test('formatDuration matches the Apple style', () => {
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatDuration(45_000), '45s');
  assert.equal(formatDuration(12 * MINUTE_MS + 30_000), '12m');
  assert.equal(formatDuration(3 * HOUR_MS), '3h');
  assert.equal(formatDuration(3 * HOUR_MS + 42 * MINUTE_MS), '3h 42m');
});

test('formatAxis', () => {
  assert.equal(formatAxis(0), '0');
  assert.equal(formatAxis(30 * MINUTE_MS), '30m');
  assert.equal(formatAxis(2 * HOUR_MS), '2h');
});
