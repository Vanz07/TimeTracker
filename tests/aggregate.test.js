import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryOf, DOMAIN_MAP, CATEGORIES } from '../lib/categories.js';
import { summarizeDay, combine, ranked, segmentsFor, percentChange } from '../lib/aggregate.js';
import { emptyDay, addTime } from '../lib/record.js';
import { LOCAL_FILES } from '../lib/domain.js';

test('categoryOf: exact, subdomain, specific-beats-general, unknown', () => {
  assert.equal(categoryOf('youtube.com'), 'entertainment');
  assert.equal(categoryOf('music.youtube.com'), 'entertainment');
  assert.equal(categoryOf('mail.google.com'), 'productivity');
  assert.equal(categoryOf('google.com'), 'reading');
  assert.equal(categoryOf('some-blog.example'), 'other');
  assert.equal(categoryOf(LOCAL_FILES), 'utilities');
});

test('categoryOf: your override wins, also for subdomains', () => {
  assert.equal(categoryOf('youtube.com', { 'youtube.com': 'education' }), 'education');
  assert.equal(categoryOf('music.youtube.com', { 'youtube.com': 'education' }), 'education');
  // ...but a built-in entry more specific than the override still wins at its level
  assert.equal(categoryOf('mail.google.com', { 'google.com': 'social' }), 'productivity');
});

test('every built-in site points at a real category', () => {
  const ids = new Set(CATEGORIES.map((c) => c.id));
  for (const [d, c] of Object.entries(DOMAIN_MAP)) assert.ok(ids.has(c), `${d} -> ${c}`);
  assert.ok(Object.keys(DOMAIN_MAP).length >= 150);
});

function sampleDay() {
  const r = emptyDay();
  addTime(r, 'youtube.com', false, 10, 600);
  addTime(r, 'youtube.com', true, 22, 400);
  addTime(r, 'github.com', false, 10, 300);
  r.pickups = 4; r.ph = { 10: 3, 22: 1 }; r.first = { 'youtube.com': 2 };
  return r;
}

test('summarizeDay: filters all / normal / incognito', () => {
  const r = sampleDay();
  const all = summarizeDay(r, 'all', categoryOf);
  assert.equal(all.total, 1300);
  assert.deepEqual(all.cats, { entertainment: 1000, productivity: 300 });
  assert.equal(all.hours[10].total, 900);
  assert.equal(all.hours[22].total, 400);
  assert.equal(all.pickupHours[10], 3);

  const normal = summarizeDay(r, 'normal', categoryOf);
  assert.equal(normal.total, 900);
  assert.equal(normal.hours[22].total, 0);

  const inc = summarizeDay(r, 'incognito', categoryOf);
  assert.equal(inc.total, 400);
  assert.deepEqual(Object.keys(inc.sites), ['youtube.com']);
  assert.equal(inc.hours[22].cats.entertainment, 400);
});

test('summarizeDay: onlyDomain for the site detail page', () => {
  const s = summarizeDay(sampleDay(), 'all', categoryOf, 'github.com');
  assert.equal(s.total, 300);
  assert.deepEqual(Object.keys(s.sites), ['github.com']);
});

test('combine, ranked, segmentsFor, percentChange', () => {
  const a = summarizeDay(sampleDay(), 'all', categoryOf);
  const week = combine([a, a]);
  assert.equal(week.total, 2600);
  assert.equal(week.pickups, 8);
  assert.deepEqual(ranked(week.sites).map(([d]) => d), ['youtube.com', 'github.com']);
  const segs = segmentsFor({ entertainment: 5, productivity: 3, social: 2, games: 1, other: 1 },
    ['entertainment', 'productivity', 'social'], ['c1', 'c2', 'c3', 'c4']);
  assert.deepEqual(segs, [
    { value: 5, color: 'c1' }, { value: 3, color: 'c2' }, { value: 2, color: 'c3' }, { value: 2, color: 'c4' },
  ]);
  assert.equal(percentChange(120, 100), 20);
  assert.equal(percentChange(80, 100), -20);
  assert.equal(percentChange(5, 0), null);
});
