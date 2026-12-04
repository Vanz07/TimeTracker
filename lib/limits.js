// Blocking and Time Allowances: the rules, as pure functions (tested in
// tests/limits.test.js). background.js feeds them data and applies the result.
//
// Stored in chrome.storage.local:
//   blocked: ["x.com", ...]                            always blocked
//   limits:  { sites: { "youtube.com": ms }, cats: { "social": ms }, others: ms | null }
//   enforce: { day, oneMore: { target: expiresAt }, ignored: [target] }   resets every day
//
// A "target" is what a daily allowance is attached to:
//   "site:youtube.com"   one site (and its subdomains)
//   "cat:social"         a whole category
//   "others"             everything that has no site or category allowance
//
// Each site counts toward exactly ONE target, in this order:
//   its own site allowance → its category's allowance → All Others.

import { candidates } from './categories.js';
import { MINUTE_MS, HOUR_MS } from './time.js';

export const OTHERS = 'others';
export const ONE_MORE_MS = MINUTE_MS;

export function normalizeLimits(raw) {
  return { sites: { ...raw?.sites }, cats: { ...raw?.cats }, others: raw?.others ?? null };
}

/** Today's enforcement state; anything from a previous day is thrown away. */
export function freshEnforce(day, raw) {
  if (raw && raw.day === day) return { day, oneMore: { ...raw.oneMore }, ignored: [...(raw.ignored || [])] };
  return { day, oneMore: {}, ignored: [] };
}

/** Is `domain` (or a parent of it) in `list`? "music.youtube.com" matches "youtube.com". */
export function inList(domain, list) {
  if (!list || !list.length) return false;
  return candidates(domain).some((c) => list.includes(c));
}

/** Which allowance a site counts toward, or null if none applies. */
export function targetOf(domain, limits, catOf) {
  for (const c of candidates(domain)) if (limits.sites[c] != null) return `site:${c}`;
  const cat = catOf(domain);
  if (limits.cats[cat] != null) return `cat:${cat}`;
  if (limits.others != null) return OTHERS;
  return null;
}

/** The allowance (ms) of a target, or null when it's unlimited / removed. */
export function limitOf(target, limits) {
  if (target === OTHERS) return limits.others;
  const i = target.indexOf(':');
  const kind = target.slice(0, i);
  const id = target.slice(i + 1);
  const v = kind === 'site' ? limits.sites[id] : limits.cats[id];
  return v == null ? null : v;
}

/** Every target that currently has an allowance. */
export function allTargets(limits) {
  const out = [
    ...Object.keys(limits.cats).filter((c) => limits.cats[c] != null).map((c) => `cat:${c}`),
    ...Object.keys(limits.sites).filter((s) => limits.sites[s] != null).map((s) => `site:${s}`),
  ];
  if (limits.others != null) out.push(OTHERS);
  return out;
}

/**
 * Time used today per target (ms). `extra` is the session that is still
 * running ({ domain, ms }) and isn't saved in the day record yet.
 */
export function usageByTarget(dayRecord, limits, catOf, extra = null) {
  const out = {};
  const add = (domain, ms) => {
    const t = targetOf(domain, limits, catOf);
    if (t && ms > 0) out[t] = (out[t] || 0) + ms;
  };
  for (const [domain, s] of Object.entries(dayRecord?.sites || {})) add(domain, s.n + s.i);
  if (extra) add(extra.domain, extra.ms);
  return out;
}

/** Targets whose allowance is used up right now (and not excused). */
export function exhaustedTargets(usage, limits, enforce, now) {
  return allTargets(limits).filter((t) => {
    if (enforce.ignored.includes(t)) return false;
    if (enforce.oneMore[t] > now) return false;
    return (usage[t] || 0) >= limitOf(t, limits);
  });
}

/** How long until `target` runs out (ms). Infinity when it can't run out today. */
export function remainingMs(target, usage, limits, enforce, now) {
  if (!target || enforce.ignored.includes(target)) return Infinity;
  const limit = limitOf(target, limits);
  if (limit == null) return Infinity;
  if (enforce.oneMore[target] > now) return enforce.oneMore[target] - now;
  return Math.max(0, limit - (usage[target] || 0));
}

// Chrome only accepts plain host names in rule conditions.
const HOST = /^[a-z0-9.-]+$/;

/**
 * Build declarativeNetRequest rules. Chrome applies the rule with the highest
 * priority; on a tie, "allow" beats "block".
 *   3  block   your Blocked list (always wins)
 *   2  allow   sites whose own allowance isn't used up (exceptions to the blocks below)
 *   2  block   sites belonging to used-up allowances
 *   1  block   every website, when "All Others" is used up
 * Only top-level pages are blocked (main_frame), so embedded videos elsewhere still work.
 *
 * @param known  every domain we know about (built-in list, sites seen, overrides)
 */
export function buildRules({ blocked, exhausted, limits, known, catOf, timerBlocked = [] }) {
  const rules = [];
  let id = 1;
  const main = ['main_frame'];
  const hosts = (list) => [...new Set(list)].filter((d) => HOST.test(d)).sort();

  // Blocked sites and sites cooling down after a timer: always blocked, above everything.
  const blockedHosts = hosts([...blocked, ...timerBlocked]);
  if (blockedHosts.length) {
    rules.push({ id: id++, priority: 3, action: { type: 'block' }, condition: { requestDomains: blockedHosts, resourceTypes: main } });
  }
  if (!exhausted.length) return rules;

  const done = new Set(exhausted);
  const blockHosts = [];
  for (const t of exhausted) {
    if (t.startsWith('site:')) blockHosts.push(t.slice(5));
    else if (t.startsWith('cat:')) blockHosts.push(...known.filter((d) => targetOf(d, limits, catOf) === t));
  }
  // Known sites that belong to a different, still-available allowance (or none).
  // Needed because blocking "google.com" would otherwise also block "mail.google.com".
  const allowHosts = hosts(known.filter((d) => !done.has(targetOf(d, limits, catOf))));

  if (allowHosts.length) {
    rules.push({ id: id++, priority: 2, action: { type: 'allow' }, condition: { requestDomains: allowHosts, resourceTypes: main } });
  }
  const limitHosts = hosts(blockHosts);
  if (limitHosts.length) {
    rules.push({ id: id++, priority: 2, action: { type: 'block' }, condition: { requestDomains: limitHosts, resourceTypes: main } });
  }
  if (done.has(OTHERS)) {
    rules.push({ id: id++, priority: 1, action: { type: 'block' }, condition: { regexFilter: '^https?://', resourceTypes: main } });
  }
  return rules;
}

// ---------------------------------------------------------------------------
// The − / + buttons step through this ladder (minutes). Past the top is "Unlimited".
const LADDER = [5, 10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360, 480].map((m) => m * MINUTE_MS);
export const DEFAULT_ALLOWANCE = HOUR_MS;

/** One step up. Returns null for "Unlimited". */
export function stepUp(ms) {
  if (ms == null) return null;
  const next = LADDER.find((v) => v > ms);
  return next == null ? null : next;
}

/** One step down. From "Unlimited" it goes to the highest value; never below 5 min. */
export function stepDown(ms) {
  if (ms == null) return LADDER[LADDER.length - 1];
  const lower = LADDER.filter((v) => v < ms);
  return lower.length ? lower[lower.length - 1] : LADDER[0];
}

/** "Up to 40 min", "Up to 1 hr", "Up to 1 hr 15 min", "Unlimited" */
export function formatAllowance(ms) {
  if (ms == null) return 'Unlimited';
  const total = Math.round(ms / MINUTE_MS);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `Up to ${m} min`;
  return m ? `Up to ${h} hr ${m} min` : `Up to ${h} hr`;
}
