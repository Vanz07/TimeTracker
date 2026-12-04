// DEV ONLY: a fake `chrome` object with two weeks of made-up data, so the
// pages can be opened in a normal browser tab to work on the design:
//
//   cd screen-time
//   python -m http.server 8123
//   open http://localhost:8123/dev/dashboard.html   (also popup.html, settings.html)
//
// Add ?incognito=off to the URL to see the "incognito not allowed" banner,
// and ?today=full to fill all of today with data (handy for screenshots).
// The real extension never loads this file.

import { emptyDay, addTime, addVisit, addPickup, addFirstUse, DAY_PREFIX } from '../lib/record.js';
import { dayKey, addDays } from '../lib/time.js';

// Small seeded random generator, so the fake data is the same on every reload.
let seed = 7;
const fullToday = new URLSearchParams(location.search).get('today') === 'full';
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const SITES = [
  ['youtube.com', 50], ['instagram.com', 30], ['github.com', 35], ['chatgpt.com', 22], ['reddit.com', 20],
  ['mail.google.com', 12], ['docs.google.com', 14], ['netflix.com', 18], ['x.com', 10], ['leetcode.com', 12],
  ['wikipedia.org', 8], ['amazon.in', 6], ['web.whatsapp.com', 9], ['stackoverflow.com', 8], ['chess.com', 7],
];

function fakeData() {
  const store = {};
  const today = dayKey(Date.now());
  const nowHour = new Date().getHours();
  for (let back = 13; back >= 0; back--) {
    const day = addDays(today, -back);
    const rec = emptyDay();
    const lastHour = back === 0 && !fullToday ? nowHour : 23;
    for (let h = 8; h <= lastHour; h++) {
      if (rand() < 0.25) continue;
      addPickup(rec, h);
      let first = true;
      for (const [domain, weight] of SITES) {
        if (rand() > weight / 60) continue;
        const ms = rand() * weight * 25_000;
        addTime(rec, domain, rand() < 0.12, h, ms);
        addVisit(rec, domain);
        if (first) { addFirstUse(rec, domain); first = false; }
      }
    }
    store[DAY_PREFIX + day] = rec;
  }
  store.overrides = { 'leetcode.com': 'education' };
  store.blocked = ['x.com', 'reddit.com'];
  const now = Date.now();
  store.timers = {
    'youtube.com': { ms: 20 * 60_000, coolMs: 30 * 60_000 },
    'reddit.com': { ms: 10 * 60_000, coolMs: 60 * 60_000 },
    'netflix.com': { ms: 45 * 60_000, coolMs: 15 * 60_000 },
  };
  store.timerState = {
    'youtube.com': { ms: 20 * 60_000, endsAt: now + 12 * 60_000 },
    'reddit.com': { ms: 10 * 60_000, endsAt: now - 5 * 60_000, coolUntil: now + 40 * 60_000 },
  };
  store.limits = { sites: { 'youtube.com': 60 * 60_000, 'instagram.com': 40 * 60_000 }, cats: {}, others: null };
  return store;
}

function makeArea(initial) {
  const data = initial;
  const pick = (keys) => {
    if (keys == null) return structuredClone(data);
    const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    const out = {};
    for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
    return out;
  };
  return {
    get: async (keys) => pick(keys),
    getKeys: async () => Object.keys(data),
    set: async (items) => { Object.assign(data, structuredClone(items)); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete data[k]; },
    clear: async () => { for (const k of Object.keys(data)) delete data[k]; },
  };
}

const incognitoAllowed = new URLSearchParams(location.search).get('incognito') !== 'off';

globalThis.chrome = {
  runtime: {
    id: 'dev-preview',
    // Real favicons come from Chrome's cache; in the preview we borrow a public favicon service.
    getURL: (path) => {
      const m = path.match(/pageUrl=([^&]+)/);
      if (m) return `https://www.google.com/s2/favicons?sz=64&domain=${new URL(decodeURIComponent(m[1])).hostname}`;
      return new URL('../' + path.replace(/^\//, ''), location.href).href;
    },
    sendMessage: async (msg) => (msg && msg.type === 'alarmStatus' ? { ringing: true } : { ok: true }),
  },
  storage: {
    local: makeArea(fakeData()),
    session: makeArea({}),
    onChanged: { addListener() {} },
  },
  extension: { isAllowedIncognitoAccess: async () => incognitoAllowed },
  declarativeNetRequest: { getDynamicRules: async () => [], updateDynamicRules: async () => {} },
  tabs: {
    create: async ({ url }) => { location.href = url.replace(/\/(dashboard|settings|popup|blocked)\/\1\.html/, '/dev/$1.html'); },
    getCurrent: async () => ({ id: 1 }),
    update: async () => {},
  },
  windows: { create: async () => {} },
};
