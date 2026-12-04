// Pieces shared by the Apps & Websites page, the Time Allowances pages and the
// site detail page: icon tiles, the − / + stepper, and the functions that change
// blocks/allowances (asking for the passcode when a change makes things LESS strict).

import { el, flush } from '../lib/ui.js';
import { getLimits, saveLimits, getBlocked, setBlocked, allKeys, getTimers, saveTimers } from '../lib/storage.js';
import { requirePasscode } from '../lib/dialog.js';
import { DAY_PREFIX } from '../lib/record.js';

export const appsTile = (big = false) => el('div', { class: `tile blue${big ? ' big' : ''}`, text: '✓', 'aria-hidden': 'true' });
export const allowanceTile = (big = false) => el('div', { class: `tile orange${big ? ' big' : ''}`, text: '⌛', 'aria-hidden': 'true' });
export const timerTile = (big = false) => el('div', { class: `tile green${big ? ' big' : ''}`, text: '⏱', 'aria-hidden': 'true' });
export const othersTile = () => el('div', { class: 'tile grey', text: '•••', style: 'font-size:11px', 'aria-hidden': 'true' });

/** iOS-style "− | +" pill. */
export function stepper({ onMinus, onPlus, minusDisabled = false, plusDisabled = false, label = '' }) {
  return el('div', { class: 'stepper', role: 'group', 'aria-label': label },
    el('button', { type: 'button', 'aria-label': 'Less time', text: '−', disabled: minusDisabled, onclick: onMinus }),
    el('span', { class: 'stepper-sep' }),
    el('button', { type: 'button', 'aria-label': 'More time', text: '+', disabled: plusDisabled, onclick: onPlus }));
}

// ---- Allowances ------------------------------------------------------------
// kind: "site" | "cat" | "others";  ms: number, or null = remove / Unlimited

function currentAllowance(limits, kind, id) {
  if (kind === 'others') return limits.others;
  return (kind === 'site' ? limits.sites : limits.cats)[id] ?? null;
}

/** Change one allowance. Returns false if the passcode was needed and not given. */
export async function setAllowance(kind, id, ms) {
  const limits = await getLimits();
  const from = currentAllowance(limits, kind, id);
  const looser = from != null && (ms == null || ms > from);
  if (looser) {
    const pin = await requirePasscode('Enter your passcode to give yourself more time.');
    if (pin == null) return false;
  }
  if (kind === 'others') limits.others = ms;
  else {
    const bucket = kind === 'site' ? limits.sites : limits.cats;
    if (ms == null) delete bucket[id];
    else bucket[id] = ms;
  }
  await saveLimits(limits);
  await flush(); // the background worker rebuilds Chrome's rules right away
  return true;
}

// ---- Timers ------------------------------------------------------------------

/**
 * Add, change or (with null) remove a site's timer: { ms, coolMs }.
 * A longer timer, a shorter cool-down or removing it needs the passcode.
 */
export async function setTimer(domain, next) {
  const timers = await getTimers();
  const cur = timers[domain];
  const looser = cur && (next == null || next.ms > cur.ms || next.coolMs < cur.coolMs);
  if (looser) {
    const pin = await requirePasscode(next == null
      ? `Enter your passcode to remove the timer for ${domain}.`
      : 'Enter your passcode to make this timer less strict.');
    if (pin == null) return false;
  }
  if (next == null) delete timers[domain];
  else timers[domain] = { ms: next.ms, coolMs: next.coolMs };
  await saveTimers(timers);
  await flush();
  return true;
}

// ---- Blocked list ----------------------------------------------------------

export async function blockSites(domains) {
  await setBlocked([...(await getBlocked()), ...domains]);
  await flush();
}

/** Unblocking needs the passcode (if one is set). */
export async function unblockSites(domains) {
  const pin = await requirePasscode(domains.length === 1
    ? `Enter your passcode to unblock ${domains[0]}.`
    : `Enter your passcode to unblock ${domains.length} websites.`);
  if (pin == null) return false;
  await setBlocked((await getBlocked()).filter((d) => !domains.includes(d)));
  await flush();
  return true;
}

// ---- Every site you've ever visited (within the retention window) ----------

const HOST = /^[a-z0-9.-]+$/;

/** [[domain, totalMs], ...] biggest first. Only real host names (can be blocked). */
export async function seenDomains() {
  const keys = (await allKeys()).filter((k) => k.startsWith(DAY_PREFIX));
  const days = await chrome.storage.local.get(keys);
  const totals = {};
  for (const rec of Object.values(days)) {
    for (const [d, s] of Object.entries(rec.sites || {})) {
      if (HOST.test(d)) totals[d] = (totals[d] || 0) + s.n + s.i;
    }
  }
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
}
