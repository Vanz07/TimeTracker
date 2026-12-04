// Site Timers, as pure functions (tested in tests/timers.test.js).
//
// A timer starts by itself when you start looking at a site. It runs on the
// normal clock, but it only "goes off" while you are looking at that site, so
// two alarms never ring at once. When it goes off, the site is blocked for its
// cool-down; after that, your next visit starts a fresh timer.
//
// Stored in chrome.storage.local:
//   timers:     { "youtube.com": { ms, coolMs } }                  your settings
//   timerState: { "youtube.com": { ms, endsAt, coolUntil? } }      what's running
//
//   (no entry) ──view site──▶ running ──endsAt passes──▶ due
//   due ──view site──▶ cooling down (blocked) ──coolUntil passes──▶ (no entry)

import { candidates } from './categories.js';
import { MINUTE_MS } from './time.js';

export const DEFAULT_TIMER = 20 * MINUTE_MS;
export const DEFAULT_COOLDOWN = 30 * MINUTE_MS;

/** Which timer covers this site ("music.youtube.com" → "youtube.com"), or null. */
export function timerFor(domain, timers) {
  if (!domain || !timers) return null;
  return candidates(domain).find((c) => timers[c]) || null;
}

/**
 * Move every timer forward to `now`.
 *   viewing: the site you're looking at right now, or null.
 * Returns the new state (the input is not changed) and the timer that just
 * went off, if any.
 */
export function advance(state, timers, now, viewing) {
  const next = {};
  for (const [key, s] of Object.entries(state || {})) {
    if (!timers[key]) continue; // timer was removed
    if (s.coolUntil != null && s.coolUntil <= now) continue; // cool-down over: back to idle
    next[key] = { ...s };
  }

  let fired = null;
  const key = timerFor(viewing, timers);
  if (key) {
    const s = next[key];
    if (!s) {
      next[key] = { ms: timers[key].ms, endsAt: now + timers[key].ms }; // you just opened it
    } else if (s.coolUntil == null && s.endsAt <= now) {
      s.coolUntil = now + timers[key].coolMs; // time's up and you're looking at it
      fired = key;
    }
  }
  return { state: next, fired };
}

/** Sites that are cooling down (blocked) right now. */
export function coolingDown(state, now) {
  return Object.keys(state || {}).filter((k) => state[k].coolUntil != null && state[k].coolUntil > now);
}

/** The next moment something changes (a timer ends or a cool-down ends), or null. */
export function nextWake(state, now) {
  let t = Infinity;
  for (const s of Object.values(state || {})) {
    const when = s.coolUntil != null ? s.coolUntil : s.endsAt;
    if (when > now && when < t) t = when;
  }
  return Number.isFinite(t) ? t : null;
}

/** "Ends Cool-down": forget the timer, so the site opens and your next visit starts a new one. */
export function endCooldown(state, key) {
  const next = { ...state };
  delete next[key];
  return next;
}

/** "20 min", "1 hr", "1 hr 30 min" */
export function formatTimer(ms) {
  const total = Math.max(1, Math.round(ms / MINUTE_MS));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

// The − / + steps (minutes). Timers can be short; there's no "Unlimited".
const STEPS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 45, 60, 75, 90, 120, 150, 180, 240].map((m) => m * MINUTE_MS);
export function timerUp(ms) { return STEPS.find((v) => v > ms) ?? STEPS[STEPS.length - 1]; }
export function timerDown(ms) { return [...STEPS].reverse().find((v) => v < ms) ?? STEPS[0]; }
export const TIMER_MIN = STEPS[0];
export const TIMER_MAX = STEPS[STEPS.length - 1];
