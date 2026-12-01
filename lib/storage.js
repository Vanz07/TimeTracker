// Thin wrapper around chrome.storage.local, the extension's own on-disk store.
// It lives in your Chrome profile and never leaves your computer.
//
// Keys:
//   "d:2026-12-01"  one day record (see lib/record.js for its shape)
//   "settings"      { retentionDays }
//   "overrides"     { "example.com": "social", ... } categories you picked yourself

import { DAY_PREFIX, emptyDay } from './record.js';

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

/** Set a site's category, or pass null to go back to the built-in one. */
export async function setOverride(domain, categoryId) {
  const overrides = await getOverrides();
  if (categoryId) overrides[domain] = categoryId;
  else delete overrides[domain];
  await chrome.storage.local.set({ overrides });
}
