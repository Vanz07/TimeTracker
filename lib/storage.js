// Thin wrapper around chrome.storage.local, the extension's own on-disk store.
// It lives in your Chrome profile and never leaves your computer.
//
// Keys:
//   "d:2026-12-01"  one day record (see lib/record.js for its shape)
//   "settings"      { retentionDays }
//   "overrides"     { "example.com": "social", ... } categories you picked yourself
//   "blocked", "limits", "enforce", "passcode"   blocking & allowances (lib/limits.js)

import { DAY_PREFIX, emptyDay } from './record.js';
import { normalizeLimits, freshEnforce } from './limits.js';

export const DEFAULT_SETTINGS = { retentionDays: 90 };

const storageKey = (day) => DAY_PREFIX + day;

/** Load several days at once. Missing days come back as empty records. */
export async function getDays(dayKeys) {
  const got = await chrome.storage.local.get(dayKeys.map(storageKey));
  const out = {};
  for (const day of dayKeys) out[day] = got[storageKey(day)] || emptyDay();
  return out;
}

/**
 * Read the given days, let `mutate(days)` change them in memory, then write
 * them back in ONE storage call. Fewer writes = less disk work.
 */
export async function mutateDays(dayKeys, mutate) {
  const unique = [...new Set(dayKeys)];
  const days = await getDays(unique);
  mutate(days);
  await chrome.storage.local.set(Object.fromEntries(unique.map((d) => [storageKey(d), days[d]])));
}

/** Every storage key (used for pruning and the settings page). */
export async function allKeys() {
  // getKeys() (Chrome 130+) lists keys without loading all the values into RAM.
  if (chrome.storage.local.getKeys) return chrome.storage.local.getKeys();
  return Object.keys(await chrome.storage.local.get(null));
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  await chrome.storage.local.set({ settings: { ...current, ...patch } });
}

export async function getOverrides() {
  const { overrides } = await chrome.storage.local.get('overrides');
  return overrides || {};
}

// ---- Blocking and Time Allowances (see lib/limits.js for the rules) ----

export async function getBlocked() {
  const { blocked } = await chrome.storage.local.get('blocked');
  return blocked || [];
}

export async function setBlocked(list) {
  await chrome.storage.local.set({ blocked: [...new Set(list)].sort() });
}

export async function getLimits() {
  const { limits } = await chrome.storage.local.get('limits');
  return normalizeLimits(limits);
}

export async function saveLimits(limits) {
  await chrome.storage.local.set({ limits: normalizeLimits(limits) });
}

export async function getEnforce(day) {
  const { enforce } = await chrome.storage.local.get('enforce');
  return freshEnforce(day, enforce);
}

export async function saveEnforce(enforce) {
  await chrome.storage.local.set({ enforce });
}

// ---- Site Timers (see lib/timers.js) ----

/** { "youtube.com": { ms, coolMs } } */
export async function getTimers() {
  const { timers } = await chrome.storage.local.get('timers');
  return timers || {};
}

export async function saveTimers(timers) {
  await chrome.storage.local.set({ timers });
}

/** What's running right now: { "youtube.com": { ms, endsAt, coolUntil? } } */
export async function getTimerState() {
  const { timerState } = await chrome.storage.local.get('timerState');
  return timerState || {};
}

export async function getPasscode() {
  const { passcode } = await chrome.storage.local.get('passcode');
  return passcode || null;
}

/** Pass { salt, hash } from lib/passcode.js, or null to turn the passcode off. */
export async function setPasscode(stored) {
  if (stored) await chrome.storage.local.set({ passcode: stored });
  else await chrome.storage.local.remove('passcode');
}

/** Set a site's category, or pass null to go back to the built-in one. */
export async function setOverride(domain, categoryId) {
  const overrides = await getOverrides();
  if (categoryId) overrides[domain] = categoryId;
  else delete overrides[domain];
  await chrome.storage.local.set({ overrides });
}
