import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDay, addTime, addVisit, addPickup, addFirstUse, keysToPrune } from '../lib/record.js';
import { effectiveEnd, TICK_MS, MAX_GAP_MS } from '../lib/tracker-core.js';

test('addTime keeps normal and incognito apart, and hourly totals include both', () => {
  const r = emptyDay();
  addTime(r, 'youtube.com', false, 14, 1000);
  addTime(r, 'youtube.com', true, 14, 500);
  addTime(r, 'youtube.com', true, 15, 200);
  assert.deepEqual(r.sites['youtube.com'], { n: 1000, i: 700, h: { 14: 1500, 15: 200 }, hi: { 14: 500, 15: 200 }, v: 0 });
});

test('addTime ignores zero/negative time and rounds', () => {
  const r = emptyDay();
  addTime(r, 'a.com', false, 1, 0);
  addTime(r, 'a.com', false, 1, -5);
  assert.deepEqual(r.sites, {});
  addTime(r, 'a.com', false, 1, 10.6);
  assert.equal(r.sites['a.com'].n, 11);
});

test('visits, pickups and first-use counters', () => {
  const r = emptyDay();
  addVisit(r, 'a.com'); addVisit(r, 'a.com');
  addPickup(r, 9); addPickup(r, 9); addPickup(r, 10);
  addFirstUse(r, 'a.com');
  assert.equal(r.sites['a.com'].v, 2);
  assert.equal(r.pickups, 3);
  assert.deepEqual(r.ph, { 9: 2, 10: 1 });
  assert.deepEqual(r.first, { 'a.com': 1 });
});

test('keysToPrune only removes day records older than the cutoff', () => {
  const keys = ['d:2026-08-01', 'd:2026-09-02', 'd:2026-09-03', 'settings', 'overrides'];
  assert.deepEqual(keysToPrune(keys, '2026-09-03'), ['d:2026-08-01', 'd:2026-09-02']);
});

test('effectiveEnd counts normally while the worker keeps ticking', () => {
  const start = 1_000_000;
  assert.equal(effectiveEnd(start, start + 30_000, start + 20_000), start + 30_000);
});

test('effectiveEnd caps time after the machine was asleep', () => {
  const start = 1_000_000;
  const lastSeen = start + 60_000;
  const now = lastSeen + 2 * 60 * 60_000; // woke up 2h later
  assert.equal(effectiveEnd(start, now, lastSeen), lastSeen + TICK_MS);
});

test('effectiveEnd never returns a time before the session start', () => {
  assert.equal(effectiveEnd(5000, 4000, 0), 5000);
  assert.ok(MAX_GAP_MS > TICK_MS);
});
