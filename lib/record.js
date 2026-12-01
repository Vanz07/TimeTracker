// The shape of one day's data, and the small pure functions that change it.
//
// One record per local day, stored under the key "d:2026-12-01":
// {
//   sites: {
//     "youtube.com": {
//       n:  1840000,             // ms spent in normal windows
//       i:  300000,              // ms spent in incognito windows
//       h:  { "14": 900000 },    // ms per hour of the day (normal + incognito)
//       hi: { "14": 300000 },    // incognito part of each hour (so the filter works per hour)
//       v:  6                    // visits (times you switched to this site)
//     }
//   },
//   pickups: 23,                 // times you came back to Chrome (focus or after idle)
//   ph: { "9": 4 },              // pickups per hour
//   first: { "youtube.com": 5 }  // the first site you opened after each pickup
// }
//
// Categories are NOT stored here. They're worked out when the data is shown,
// so changing a site's category instantly updates all past days too.

export const DAY_PREFIX = 'd:';

export function emptyDay() {
  return { sites: {}, pickups: 0, ph: {}, first: {} };
}

function siteOf(rec, domain) {
  if (!rec.sites[domain]) rec.sites[domain] = { n: 0, i: 0, h: {}, hi: {}, v: 0 };
  return rec.sites[domain];
}

export function addTime(rec, domain, incognito, hour, ms) {
  ms = Math.round(ms);
  if (ms <= 0) return;
  const s = siteOf(rec, domain);
  if (incognito) {
    s.i += ms;
    s.hi[hour] = (s.hi[hour] || 0) + ms;
  } else {
    s.n += ms;
  }
  s.h[hour] = (s.h[hour] || 0) + ms;
}

export function addVisit(rec, domain) {
  siteOf(rec, domain).v += 1;
}

export function addPickup(rec, hour) {
  rec.pickups += 1;
  rec.ph[hour] = (rec.ph[hour] || 0) + 1;
}

export function addFirstUse(rec, domain) {
  rec.first[domain] = (rec.first[domain] || 0) + 1;
}

/**
 * Which storage keys hold days before `cutoffDayKey` (and should be deleted).
 * Plain string comparison works because day keys are "YYYY-MM-DD".
 */
export function keysToPrune(keys, cutoffDayKey) {
  return keys.filter((k) => k.startsWith(DAY_PREFIX) && k.slice(DAY_PREFIX.length) < cutoffDayKey);
}
