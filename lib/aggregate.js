// Turns raw day records into the numbers the screens need:
// totals, per-site and per-category time, per-hour bars and pickups.
// Pure functions again, so they're tested in tests/aggregate.test.js.
//
// filter: "all" | "normal" | "incognito"

export function siteMs(site, filter) {
  if (filter === 'normal') return site.n;
  if (filter === 'incognito') return site.i;
  return site.n + site.i;
}

export function siteHourMs(site, hour, filter) {
  const all = site.h[hour] || 0;
  const inc = (site.hi && site.hi[hour]) || 0;
  if (filter === 'normal') return all - inc;
  if (filter === 'incognito') return inc;
  return all;
}

/**
 * Summarise one day.
 * @param rec         a day record (lib/record.js)
 * @param filter      "all" | "normal" | "incognito"
 * @param catOf       domain -> category id
 * @param onlyDomain  optional: only count this one site (the site detail page)
 */
export function summarizeDay(rec, filter, catOf, onlyDomain = null) {
  const out = {
    total: 0,
    sites: {}, // domain -> ms
    cats: {}, // category -> ms
    visits: 0,
    hours: Array.from({ length: 24 }, () => ({ total: 0, cats: {} })),
    pickups: rec.pickups || 0,
    pickupHours: Array.from({ length: 24 }, (_, h) => (rec.ph && rec.ph[h]) || 0),
    first: rec.first || {},
  };
  for (const [domain, site] of Object.entries(rec.sites || {})) {
    if (onlyDomain && domain !== onlyDomain) continue;
    const ms = siteMs(site, filter);
    if (ms <= 0) continue;
    const cat = catOf(domain);
    out.total += ms;
    out.visits += site.v || 0;
    out.sites[domain] = ms;
    out.cats[cat] = (out.cats[cat] || 0) + ms;
    for (const h of Object.keys(site.h)) {
      const v = siteHourMs(site, h, filter);
      if (v <= 0) continue;
      const slot = out.hours[h];
      slot.total += v;
      slot.cats[cat] = (slot.cats[cat] || 0) + v;
    }
  }
  return out;
}

/** Add up several day summaries (for a week). */
export function combine(summaries) {
  const out = { total: 0, sites: {}, cats: {}, visits: 0, pickups: 0, first: {} };
  for (const s of summaries) {
    out.total += s.total;
    out.visits += s.visits;
    out.pickups += s.pickups;
    for (const [k, v] of Object.entries(s.sites)) out.sites[k] = (out.sites[k] || 0) + v;
    for (const [k, v] of Object.entries(s.cats)) out.cats[k] = (out.cats[k] || 0) + v;
    for (const [k, v] of Object.entries(s.first)) out.first[k] = (out.first[k] || 0) + v;
  }
  return out;
}

/** { a: 3, b: 9 } -> [["b", 9], ["a", 3]]  (biggest first, zeros dropped) */
export function ranked(map) {
  return Object.entries(map).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

/**
 * Turn a {category: ms} map into stacked-bar segments, Apple style:
 * the period's top 3 categories get the 3 accent colours, the rest are grey.
 */
export function segmentsFor(cats, topCats, colors) {
  const segs = topCats.map((cat, i) => ({ value: cats[cat] || 0, color: colors[i] }));
  let rest = 0;
  for (const [cat, v] of Object.entries(cats)) if (!topCats.includes(cat)) rest += v;
  segs.push({ value: rest, color: colors[3] });
  return segs;
}

/** Percentage change, or null when there's nothing to compare against. */
export function percentChange(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}
