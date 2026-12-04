import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timerFor, advance, coolingDown, nextWake, endCooldown, formatTimer, timerUp, timerDown } from '../lib/timers.js';
import { buildRules } from '../lib/limits.js';

const MIN = 60_000;
const timers = { 'youtube.com': { ms: 20 * MIN, coolMs: 30 * MIN }, 'reddit.com': { ms: 10 * MIN, coolMs: 5 * MIN } };

test('timerFor matches subdomains, most specific first', () => {
  assert.equal(timerFor('music.youtube.com', timers), 'youtube.com');
  assert.equal(timerFor('youtube.com', timers), 'youtube.com');
  assert.equal(timerFor('example.com', timers), null);
  assert.equal(timerFor(null, timers), null);
});

test('a timer starts the first time you view the site', () => {
  const { state, fired } = advance({}, timers, 1000, 'youtube.com');
  assert.equal(fired, null);
  assert.deepEqual(state['youtube.com'], { ms: 20 * MIN, endsAt: 1000 + 20 * MIN });
});

test('viewing again while running does not restart it', () => {
  let { state } = advance({}, timers, 0, 'youtube.com');
  ({ state } = advance(state, timers, 5 * MIN, 'youtube.com'));
  assert.equal(state['youtube.com'].endsAt, 20 * MIN);
});

test('a timer that ends while you are elsewhere waits until you come back', () => {
  let { state } = advance({}, timers, 0, 'youtube.com');
  let fired;
  ({ state, fired } = advance(state, timers, 25 * MIN, 'example.com'));
  assert.equal(fired, null);
  assert.deepEqual(coolingDown(state, 25 * MIN), []);
  ({ state, fired } = advance(state, timers, 40 * MIN, 'youtube.com'));
  assert.equal(fired, 'youtube.com');
  assert.equal(state['youtube.com'].coolUntil, 70 * MIN);
  assert.deepEqual(coolingDown(state, 40 * MIN), ['youtube.com']);
});

test('only the site being viewed goes off', () => {
  let { state } = advance({}, timers, 0, 'youtube.com');
  ({ state } = advance(state, timers, 0, 'reddit.com'));
  const r = advance(state, timers, 60 * MIN, 'reddit.com');
  assert.equal(r.fired, 'reddit.com');
  assert.deepEqual(coolingDown(r.state, 60 * MIN), ['reddit.com']);
  assert.equal(r.state['youtube.com'].coolUntil, undefined); // still due, not ringing
});

test('it does not fire twice, and the cool-down ending restarts on the next visit', () => {
  let { state } = advance({}, timers, 0, 'reddit.com');
  let fired;
  ({ state, fired } = advance(state, timers, 10 * MIN, 'reddit.com'));
  assert.equal(fired, 'reddit.com');
  ({ state, fired } = advance(state, timers, 12 * MIN, 'reddit.com'));
  assert.equal(fired, null);
  ({ state, fired } = advance(state, timers, 15 * MIN, 'reddit.com')); // cool-down over
  assert.equal(fired, null);
  assert.equal(state['reddit.com'].endsAt, 25 * MIN);
  assert.equal(state['reddit.com'].coolUntil, undefined);
});

test('removed timers are dropped', () => {
  const { state } = advance({ 'old.com': { ms: 1, endsAt: 5 } }, timers, 0, null);
  assert.deepEqual(state, {});
});

test('advance does not change its input', () => {
  const before = { 'youtube.com': { ms: 20 * MIN, endsAt: 0 } };
  advance(before, timers, 10, 'youtube.com');
  assert.deepEqual(before, { 'youtube.com': { ms: 20 * MIN, endsAt: 0 } });
});

test('nextWake picks the earliest end', () => {
  const state = { a: { endsAt: 50 }, b: { endsAt: 10, coolUntil: 90 }, c: { endsAt: 5 } };
  assert.equal(nextWake(state, 20), 50);
  assert.equal(nextWake({}, 0), null);
});

test('endCooldown forgets the timer', () => {
  assert.deepEqual(endCooldown({ a: { endsAt: 1, coolUntil: 9 }, b: { endsAt: 2 } }, 'a'), { b: { endsAt: 2 } });
});

test('formatTimer and steps', () => {
  assert.equal(formatTimer(20 * MIN), '20 min');
  assert.equal(formatTimer(60 * MIN), '1 hr');
  assert.equal(formatTimer(90 * MIN), '1 hr 30 min');
  assert.equal(timerUp(20 * MIN), 25 * MIN);
  assert.equal(timerDown(MIN), MIN);
  assert.equal(timerUp(240 * MIN), 240 * MIN);
});

test('cool-down sites are blocked above allowance exemptions', () => {
  const rules = buildRules({
    blocked: ['x.com'], exhausted: ['others'], timerBlocked: ['youtube.com'],
    limits: { sites: {}, cats: {}, others: 0 }, known: ['youtube.com'], catOf: () => 'other',
  });
  const top = rules.find((r) => r.priority === 3);
  assert.deepEqual(top.condition.requestDomains, ['x.com', 'youtube.com']);
  assert.equal(top.action.type, 'block');
  const timerOnly = buildRules({ blocked: [], exhausted: [], timerBlocked: ['youtube.com'], limits: { sites: {}, cats: {}, others: null }, known: [], catOf: () => 'other' });
  assert.equal(timerOnly.length, 1);
});
