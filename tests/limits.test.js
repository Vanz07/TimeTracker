import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeLimits, freshEnforce, inList, targetOf, limitOf, usageByTarget, exhaustedTargets,
  remainingMs, buildRules, stepUp, stepDown, formatAllowance, OTHERS,
} from '../lib/limits.js';
import { hashPasscode, verifyPasscode, isValidPasscode } from '../lib/passcode.js';
import { categoryOf } from '../lib/categories.js';
import { emptyDay, addTime } from '../lib/record.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const catOf = (d) => categoryOf(d);
const L = (raw) => normalizeLimits(raw);

// ---- Which allowance a site counts toward -----------------------------------

test('targetOf: site allowance beats category, category beats All Others', () => {
  const limits = L({ sites: { 'youtube.com': HOUR }, cats: { entertainment: 2 * HOUR, social: 40 * MIN }, others: 3 * HOUR });
  assert.equal(targetOf('youtube.com', limits, catOf), 'site:youtube.com');
  assert.equal(targetOf('music.youtube.com', limits, catOf), 'site:youtube.com');
  assert.equal(targetOf('netflix.com', limits, catOf), 'cat:entertainment');
  assert.equal(targetOf('instagram.com', limits, catOf), 'cat:social');
  assert.equal(targetOf('github.com', limits, catOf), OTHERS);
  assert.equal(targetOf('unknown-blog.dev', limits, catOf), OTHERS);
});

test('targetOf: no allowance applies when All Others is unlimited', () => {
  const limits = L({ cats: { social: HOUR } });
  assert.equal(targetOf('github.com', limits, catOf), null);
  assert.equal(limitOf('cat:social', limits), HOUR);
  assert.equal(limitOf(OTHERS, limits), null);
});

test('inList matches subdomains but not look-alikes', () => {
  assert.ok(inList('m.x.com', ['x.com']));
  assert.ok(inList('x.com', ['x.com']));
  assert.ok(!inList('notx.com', ['x.com']));
  assert.ok(!inList('x.com', []));
});

// ---- Usage and running out --------------------------------------------------

function today() {
  const r = emptyDay();
  addTime(r, 'youtube.com', false, 10, 50 * MIN);
  addTime(r, 'youtube.com', true, 11, 5 * MIN); // incognito counts too
  addTime(r, 'instagram.com', false, 12, 30 * MIN);
  addTime(r, 'github.com', false, 13, 20 * MIN);
  return r;
}

test('usageByTarget adds normal + incognito time and the running session', () => {
  const limits = L({ sites: { 'youtube.com': HOUR }, cats: { social: 40 * MIN } });
  const u = usageByTarget(today(), limits, catOf, { domain: 'youtube.com', ms: 2 * MIN });
  assert.deepEqual(u, { 'site:youtube.com': 57 * MIN, 'cat:social': 30 * MIN });
});

test('exhaustedTargets: used up, then excused by One More Minute or Ignore', () => {
  const limits = L({ sites: { 'youtube.com': 55 * MIN }, cats: { social: 40 * MIN }, others: 10 * MIN });
  const usage = usageByTarget(today(), limits, catOf);
  const now = 1_000_000;
  const e = freshEnforce('2026-12-02', null);
  assert.deepEqual(exhaustedTargets(usage, limits, e, now).sort(), ['others', 'site:youtube.com']);

  e.oneMore['site:youtube.com'] = now + MIN; // granted a minute ago... still running
  assert.deepEqual(exhaustedTargets(usage, limits, e, now), ['others']);
  assert.deepEqual(exhaustedTargets(usage, limits, e, now + 2 * MIN).sort(), ['others', 'site:youtube.com']); // expired

  e.ignored.push(OTHERS);
  assert.deepEqual(exhaustedTargets(usage, limits, e, now), []);
});

test('freshEnforce resets at the start of a new day', () => {
  const old = { day: '2026-12-01', oneMore: { x: 5 }, ignored: ['others'] };
  assert.deepEqual(freshEnforce('2026-12-02', old), { day: '2026-12-02', oneMore: {}, ignored: [] });
  assert.deepEqual(freshEnforce('2026-12-01', old).ignored, ['others']);
});

test('remainingMs', () => {
  const limits = L({ sites: { 'youtube.com': HOUR } });
  const usage = { 'site:youtube.com': 45 * MIN };
  const e = freshEnforce('d', null);
  assert.equal(remainingMs('site:youtube.com', usage, limits, e, 0), 15 * MIN);
  assert.equal(remainingMs(null, usage, limits, e, 0), Infinity);
  e.oneMore['site:youtube.com'] = 30_000;
  assert.equal(remainingMs('site:youtube.com', usage, limits, e, 0), 30_000);
  e.ignored.push('site:youtube.com');
  assert.equal(remainingMs('site:youtube.com', usage, limits, e, 0), Infinity);
});

// ---- Rules for Chrome -------------------------------------------------------

const byAction = (rules, type, priority) => rules.find((r) => r.action.type === type && r.priority === priority);

test('buildRules: only the Blocked list when nothing is used up', () => {
  const rules = buildRules({ blocked: ['x.com', 'reddit.com', 'Local files'], exhausted: [], limits: L(), known: [], catOf });
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].condition, { requestDomains: ['reddit.com', 'x.com'], resourceTypes: ['main_frame'] });
  assert.equal(rules[0].priority, 3);
});

test('buildRules: nothing at all when nothing is blocked or used up', () => {
  assert.deepEqual(buildRules({ blocked: [], exhausted: [], limits: L(), known: ['a.com'], catOf }), []);
});

test('buildRules: a used-up category blocks its sites but not a more specific site elsewhere', () => {
  const limits = L({ cats: { reading: 30 * MIN } });
  const known = ['google.com', 'mail.google.com', 'wikipedia.org', 'github.com'];
  const rules = buildRules({ blocked: [], exhausted: ['cat:reading'], limits, known, catOf });
  assert.deepEqual(byAction(rules, 'block', 2).condition.requestDomains, ['google.com', 'wikipedia.org']);
  // mail.google.com is Productivity: must stay reachable even though google.com is blocked
  assert.ok(byAction(rules, 'allow', 2).condition.requestDomains.includes('mail.google.com'));
  assert.ok(!byAction(rules, 'allow', 2).condition.requestDomains.includes('google.com'));
  assert.equal(byAction(rules, 'block', 1), undefined);
});

test('buildRules: All Others used up blocks the web except sites with their own allowance left', () => {
  const limits = L({ sites: { 'youtube.com': HOUR }, others: 30 * MIN });
  const known = ['youtube.com', 'github.com'];
  const rules = buildRules({ blocked: ['x.com'], exhausted: [OTHERS], limits, known, catOf });
  assert.ok(byAction(rules, 'block', 1).condition.regexFilter);
  assert.deepEqual(byAction(rules, 'allow', 2).condition.requestDomains, ['youtube.com']);
  assert.ok(byAction(rules, 'block', 3)); // Blocked list still wins over the allow rule
  const ids = rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

// ---- − / + buttons and labels -----------------------------------------------

test('stepUp / stepDown walk the ladder and stop at the ends', () => {
  assert.equal(stepUp(40 * MIN), 45 * MIN);
  assert.equal(stepUp(HOUR), 75 * MIN);
  assert.equal(stepUp(8 * HOUR), null); // → Unlimited
  assert.equal(stepUp(null), null);
  assert.equal(stepDown(null), 8 * HOUR);
  assert.equal(stepDown(45 * MIN), 40 * MIN);
  assert.equal(stepDown(5 * MIN), 5 * MIN); // never below 5 min
  assert.equal(stepDown(7 * MIN), 5 * MIN); // off-ladder values snap
});

test('formatAllowance', () => {
  assert.equal(formatAllowance(null), 'Unlimited');
  assert.equal(formatAllowance(40 * MIN), 'Up to 40 min');
  assert.equal(formatAllowance(HOUR), 'Up to 1 hr');
  assert.equal(formatAllowance(75 * MIN), 'Up to 1 hr 15 min');
});

// ---- Passcode ---------------------------------------------------------------

test('passcode: right and wrong codes, never stored in plain text', async () => {
  const stored = await hashPasscode('2580');
  assert.ok(!JSON.stringify(stored).includes('2580'));
  assert.ok(await verifyPasscode('2580', stored));
  assert.ok(!(await verifyPasscode('0000', stored)));
  assert.ok(!(await verifyPasscode('25800', stored)));
  assert.ok(await verifyPasscode('anything', null)); // no passcode set
  assert.ok(isValidPasscode('0123'));
  assert.ok(!isValidPasscode('12a4'));
});

test('passcode: same digits, different salt, different hash', async () => {
  const a = await hashPasscode('1111');
  const b = await hashPasscode('1111');
  assert.notEqual(a.hash, b.hash);
});
