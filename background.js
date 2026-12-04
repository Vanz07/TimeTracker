// =====================================================================
//  Screen Time: background service worker (the tracking engine)
// =====================================================================
//
// HOW A MANIFEST V3 SERVICE WORKER LIVES
//   Chrome starts this script when one of the events below fires, runs
//   the handler, and kills the script again ~30 s after it goes quiet.
//   So:
//     * It uses no RAM while you just read a page. That's the "no bloat" part.
//     * Global variables do NOT survive between wake-ups. Anything we need to
//       remember (the current site and when we started counting it) goes
//       in chrome.storage.session, which is kept in memory by Chrome itself
//       and is wiped when the browser closes.
//     * Event listeners must be registered synchronously at the top level,
//       so Chrome knows to wake us for them.
//
// THE IDEA
//   At any moment there is at most one "current session":
//       { domain: "youtube.com", incognito: false, start: <timestamp> }
//   Whenever something happens (tab switch, URL change, Chrome loses focus,
//   you go idle, or the 1-minute alarm fires), refresh() does:
//     1. commit:   add (now - start) to that site in today's record
//     2. look:     which site is in front of you right now, if any?
//     3. restart:  open a new session for it, starting at `now`
//
// INCOGNITO
//   manifest.json says "incognito": "spanning", so this one worker also
//   receives events for incognito windows, and tab.incognito tells us which
//   kind it is. Chrome only does this after YOU switch on "Allow in
//   Incognito" for the extension; an extension can't turn that on itself.

import { domainFromUrl } from './lib/domain.js';
import { dayKey, addDays, splitByHour } from './lib/time.js';
import { effectiveEnd } from './lib/tracker-core.js';
import { addTime, addVisit, addPickup, addFirstUse, keysToPrune, emptyDay } from './lib/record.js';
import { mutateDays, allKeys, getSettings, getEnforce, saveEnforce, getPasscode } from './lib/storage.js';
import { categoryOf, DOMAIN_MAP } from './lib/categories.js';
import {
  normalizeLimits, freshEnforce, inList, targetOf, usageByTarget, exhaustedTargets, remainingMs,
  buildRules, ONE_MORE_MS,
} from './lib/limits.js';
import { verifyPasscode } from './lib/passcode.js';
import { advance, coolingDown, nextWake, endCooldown, timerFor } from './lib/timers.js';

const BLOCK_PAGE = chrome.runtime.getURL('blocked/blocked.html');
const ALARM_PAGE = 'offscreen/alarm.html';
const ALARM_MAX_MS = 5 * 60_000; // a ringing alarm stops by itself after 5 minutes

// After this many seconds without mouse/keyboard input, Chrome reports "idle"
// and we stop counting (unless the tab is playing audio, e.g. a video).
const IDLE_SECONDS = 120;
chrome.idle.setDetectionInterval(IDLE_SECONDS);

// Coming back to Chrome counts as a "pickup" only after being away this long.
const PICKUP_AWAY_MS = 15_000;

// ---------------------------------------------------------------------------
// A tiny queue so events are handled one at a time. Tab switches often fire
// two events back to back. Without this, both could read the same session
// and count the same seconds twice.
let queue = Promise.resolve();
function schedule(task) {
  queue = queue.then(task).catch((err) => console.error('[screen-time]', err));
  return queue;
}
const refreshSoon = () => schedule(refresh);

// ---------------------------------------------------------------------------
// What is the user looking at right now?
//   engaged: is the user actually using Chrome? (focused and not idle)
//   target:  the site to count, or null (e.g. on a chrome:// page)
async function lookAtScreen() {
  const idle = await chrome.idle.queryState(IDLE_SECONDS); // "active" | "idle" | "locked"
  if (idle === 'locked') return { engaged: false, target: null };

  let win;
  try {
    win = await chrome.windows.getLastFocused({ windowTypes: ['normal', 'popup'] });
  } catch {
    return { engaged: false, target: null }; // no windows open
  }
  if (!win || !win.focused) return { engaged: false, target: null }; // another app is in front

  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (!tab) return { engaged: idle === 'active', target: null };

  // Idle, but a video/music is playing in the tab you're looking at: still counts.
  if (idle === 'idle' && !tab.audible) return { engaged: false, target: null };

  const domain = domainFromUrl(tab.url || tab.pendingUrl);
  return { engaged: true, target: domain ? { domain, incognito: tab.incognito } : null };
}

// ---------------------------------------------------------------------------
// The heart of the tracker. Always called through schedule().
async function refresh() {
  const now = Date.now();
  const { st = {} } = await chrome.storage.session.get('st');
  const { engaged, target } = await lookAtScreen();

  // Collect all changes as [dayKey, fn] pairs, then write them in one go.
  const changes = [];

  // 1. Commit the time of the session that is ending.
  const cur = st.cur;
  if (cur) {
    const end = effectiveEnd(cur.start, now, st.lastSeen); // sleep/suspend guard
    for (const piece of splitByHour(cur.start, end)) {
      changes.push([piece.day, (r) => addTime(r, cur.domain, cur.incognito, piece.hour, piece.ms)]);
    }
  }

  // 2. Pickups: going from "not using Chrome" to "using Chrome".
  const today = dayKey(now);
  const hour = new Date(now).getHours();
  //    Switching between two Chrome windows briefly reports "nothing focused",
  //    so you must have been away for PICKUP_AWAY_MS for it to count.
  if (engaged && !st.engaged) {
    const awayFor = st.awaySince ? now - st.awaySince : Infinity;
    if (awayFor >= PICKUP_AWAY_MS) {
      changes.push([today, (r) => addPickup(r, hour)]);
      st.pendingFirst = true; // the next site we see is "first used after pickup"
    }
  }
  if (!engaged && st.engaged !== false) st.awaySince = now; // just left
  if (!engaged) st.pendingFirst = false;

  // 3. Start the next session.
  if (target) {
    const isNewVisit = !cur || cur.domain !== target.domain || cur.incognito !== target.incognito;
    if (isNewVisit) changes.push([today, (r) => addVisit(r, target.domain)]);
    if (st.pendingFirst) {
      changes.push([today, (r) => addFirstUse(r, target.domain)]);
      st.pendingFirst = false;
    }
    st.cur = { domain: target.domain, incognito: target.incognito, start: now };
  } else {
    st.cur = null;
  }
  st.engaged = engaged;
  st.lastSeen = now;

  if (changes.length) {
    await mutateDays(changes.map(([day]) => day), (days) => {
      for (const [day, apply] of changes) apply(days[day]);
    });
  }

  // 4. Blocking and Time Allowances. Don't count time on a page we just blocked.
  //    If this fails (e.g. Chrome hasn't granted the rules permission yet),
  //    keep tracking anyway: losing your time data would be worse.
  try {
    const isStopped = await enforce(now, st);
    if (st.cur && isStopped(st.cur.domain)) st.cur = null;
  } catch (err) {
    console.error('[screen-time] blocking is not active:', err);
  }

  await chrome.storage.session.set({ st });
}

// ---------------------------------------------------------------------------
// BLOCKING AND TIME ALLOWANCES
//
// The actual blocking is done by Chrome itself, through declarativeNetRequest
// rules (see buildRules in lib/limits.js). Chrome checks them on every page
// load, even while this worker is asleep, so no time is lost and no RAM is used.
// This function only (re)writes those rules when something changed, moves any
// open tab on a blocked site to our friendly block page, and sets an alarm for
// the moment the current site's allowance runs out.
async function enforce(now, st) {
  const day = dayKey(now);
  const got = await chrome.storage.local.get(['blocked', 'limits', 'enforce', 'overrides', 'timers', 'timerState', `d:${day}`]);
  const blocked = got.blocked || [];
  const limits = normalizeLimits(got.limits);
  const enf = freshEnforce(day, got.enforce);
  if (got.enforce && got.enforce.day !== day) await saveEnforce(enf); // midnight: start over

  const overrides = got.overrides || {};
  const catOf = (d) => categoryOf(d, overrides);
  const rec = got[`d:${day}`] || emptyDay();
  const usage = usageByTarget(rec, limits, catOf);
  const exhausted = new Set(exhaustedTargets(usage, limits, enf, now));

  // Every domain we know a category for, so category rules can list them.
  const known = [...new Set([
    ...Object.keys(DOMAIN_MAP), ...Object.keys(rec.sites), ...Object.keys(overrides), ...Object.keys(limits.sites),
  ])];
  // Site Timers: start the one for the site you're viewing, or ring it if its time is up.
  const timers = got.timers || {};
  const { state: timerState, fired } = advance(got.timerState, timers, now, st.cur ? st.cur.domain : null);
  if (JSON.stringify(timerState) !== JSON.stringify(got.timerState || {})) await chrome.storage.local.set({ timerState });
  const cooling = coolingDown(timerState, now);
  if (fired) await startAlarm();

  const rules = buildRules({ blocked, exhausted: [...exhausted], limits, known, catOf, timerBlocked: cooling });

  // Only touch Chrome's rules when they actually changed.
  const signature = JSON.stringify(rules);
  if (signature !== st.ruleSig) {
    const old = await chrome.declarativeNetRequest.getDynamicRules();
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules });
    st.ruleSig = signature;
  }

  const reasonFor = (domain) => {
    if (inList(domain, blocked)) return { kind: 'blocked' };
    const timerKey = timerFor(domain, timers);
    if (timerKey && cooling.includes(timerKey)) {
      const s = timerState[timerKey];
      return { kind: 'timer', target: timerKey, extra: { ms: s.ms, until: s.coolUntil } };
    }
    const target = targetOf(domain, limits, catOf);
    if (target && exhausted.has(target)) return { kind: 'limit', target };
    return null;
  };
  if (rules.length) await moveBlockedTabs(reasonFor);

  // Wake up exactly when the site you're on runs out of time.
  const target = st.cur ? targetOf(st.cur.domain, limits, catOf) : null;
  const left = remainingMs(target, usage, limits, enf, now);
  if (Number.isFinite(left) && left > 0) chrome.alarms.create('limit', { when: now + left + 1000 });
  else chrome.alarms.clear('limit');

  // ...and when the next timer ends or a cool-down is over.
  const wake = nextWake(timerState, now);
  if (wake) chrome.alarms.create('timer', { when: wake + 500 });
  else chrome.alarms.clear('timer');

  return (domain) => reasonFor(domain) != null;
}

/** Send every open tab that is on a blocked site to the block page. */
async function moveBlockedTabs(reasonFor) {
  for (const tab of await chrome.tabs.query({})) {
    const url = tab.pendingUrl || tab.url;
    const domain = domainFromUrl(url); // null for our own block page, so no loops
    const reason = domain && reasonFor(domain);
    if (!reason) continue;
    const params = new URLSearchParams({ kind: reason.kind, site: domain, url });
    if (reason.target) params.set('target', reason.target);
    for (const [k, v] of Object.entries(reason.extra || {})) params.set(k, v);
    try {
      await chrome.tabs.update(tab.id, { url: `${BLOCK_PAGE}?${params}` });
    } catch {
      // Chrome may refuse to open extension pages in incognito tabs. The site is
      // still blocked by the rules; you'll just see Chrome's own block page there.
    }
  }
}

// ---------------------------------------------------------------------------
// THE TIMER ALARM
// A service worker can't play sound, so we open an invisible "offscreen"
// page that plays it (offscreen/alarm.html), and close it to stop. It only
// exists while ringing.
async function isRinging() {
  const pages = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return pages.length > 0;
}

async function startAlarm() {
  if (await isRinging()) return;
  await chrome.offscreen.createDocument({
    url: ALARM_PAGE,
    reasons: ['AUDIO_PLAYBACK'],
    justification: 'Plays the alarm when a site timer finishes.',
  });
  chrome.alarms.create('alarm-off', { when: Date.now() + ALARM_MAX_MS });
}

async function stopAlarm() {
  chrome.alarms.clear('alarm-off');
  if (await isRinging()) await chrome.offscreen.closeDocument();
}

/** "End Cool-down" from the block page (asks for the passcode if one is set). */
async function endTimerCooldown(msg) {
  if (!(await verifyPasscode(msg.pin, await getPasscode()))) return { ok: false, reason: 'Wrong passcode.' };
  const { timerState = {} } = await chrome.storage.local.get('timerState');
  await chrome.storage.local.set({ timerState: endCooldown(timerState, msg.target) });
  await stopAlarm();
  return { ok: true };
}

/** "One More Minute" and "Ignore Limit for Today" from the block page. */
async function grant(msg) {
  const now = Date.now();
  const enf = await getEnforce(dayKey(now));
  if (msg.type === 'oneMoreMinute') {
    if (msg.target in enf.oneMore) return { ok: false, reason: 'One More Minute was already used today.' };
    enf.oneMore[msg.target] = now + ONE_MORE_MS;
  } else {
    if (!(await verifyPasscode(msg.pin, await getPasscode()))) return { ok: false, reason: 'Wrong passcode.' };
    if (!enf.ignored.includes(msg.target)) enf.ignored.push(msg.target);
  }
  await saveEnforce(enf);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Delete days older than the retention setting (once a day).
async function prune() {
  const { retentionDays } = await getSettings();
  const cutoff = addDays(dayKey(Date.now()), -(retentionDays - 1));
  const old = keysToPrune(await allKeys(), cutoff);
  if (old.length) await chrome.storage.local.remove(old);
}

// Alarms survive the worker sleeping. Create them if missing (cheap check on each wake).
async function ensureAlarms() {
  if (!(await chrome.alarms.get('tick'))) chrome.alarms.create('tick', { periodInMinutes: 1 });
  if (!(await chrome.alarms.get('prune'))) chrome.alarms.create('prune', { delayInMinutes: 1, periodInMinutes: 24 * 60 });
}
ensureAlarms();

// ---------------------------------------------------------------------------
// Event listeners. Registered at the top level so Chrome wakes us for them.

chrome.tabs.onActivated.addListener(refreshSoon); // switched tab
chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
  // Any tab changed URL (it may be heading to a blocked site), or the visible
  // tab started/stopped playing audio.
  if ('url' in info || (tab.active && 'audible' in info)) refreshSoon();
});
chrome.windows.onFocusChanged.addListener(refreshSoon); // switched window or app
chrome.idle.onStateChanged.addListener(refreshSoon); // went idle / locked / came back
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'tick' || alarm.name === 'limit' || alarm.name === 'timer') refreshSoon(); // checkpoint / time ran out
  if (alarm.name === 'alarm-off') stopAlarm();
  if (alarm.name === 'prune') schedule(prune);
});
chrome.runtime.onStartup.addListener(refreshSoon);
chrome.runtime.onInstalled.addListener(refreshSoon);

// The popup and dashboard send {type: "flush"} when they open, so the numbers
// they show include the last few seconds and not just the last minute's checkpoint.
// Pages also send "flush" after changing blocks/allowances, so the new rules
// are active before they navigate anywhere.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'flush') {
    refreshSoon().then(() => sendResponse({ ok: true }));
    return true; // tells Chrome we'll answer asynchronously
  }
  if (msg && msg.type === 'stopAlarm') {
    stopAlarm().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg && msg.type === 'alarmStatus') {
    isRinging().then((ringing) => sendResponse({ ringing }));
    return true;
  }
  if (msg && (msg.type === 'oneMoreMinute' || msg.type === 'ignoreToday' || msg.type === 'endCooldown')) {
    let result = { ok: false };
    schedule(async () => { result = msg.type === 'endCooldown' ? await endTimerCooldown(msg) : await grant(msg); });
    refreshSoon().then(() => sendResponse(result)); // rules updated before we answer
    return true;
  }
});

// Blocked list, allowances or categories changed (from any page): rebuild rules.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ['blocked', 'limits', 'overrides', 'timers'].some((k) => k in changes)) refreshSoon();
});

// Closing the "timer finished" tab also silences the alarm.
chrome.tabs.onRemoved.addListener(async () => {
  if (!(await isRinging())) return;
  const tabs = await chrome.tabs.query({});
  if (!tabs.some((t) => (t.url || '').startsWith(`${BLOCK_PAGE}?kind=timer`))) stopAlarm();
});
