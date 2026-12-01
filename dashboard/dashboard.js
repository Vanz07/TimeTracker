// The full "See All Activity" page.
//
// Pattern used: ONE `state` object plus ONE `render()` function that rebuilds
// the page from the state. Every button just changes `state` and calls
// render(). It's the same idea React uses, done by hand in ~350 lines.

import { el, siteIcon, categoryIcon, segmented, flush, incognitoBanner, openPage, COLORS } from '../lib/ui.js';
import { getDays, getOverrides, setOverride } from '../lib/storage.js';
import { CATEGORIES, categoryInfo, categoryOf } from '../lib/categories.js';
import { summarizeDay, combine, ranked, segmentsFor, percentChange } from '../lib/aggregate.js';
import { dayKey, addDays, dayRange, parseDayKey, weekStartKey, localeFirstDay, formatDuration, formatAxis } from '../lib/time.js';
import { renderBars, timeScale, countScale, disposeCharts } from './charts.js';

const app = document.getElementById('app');
const FIRST_DAY = localeFirstDay(navigator.language);
const MOST_USED_PREVIEW = 8;

// ---------------------------------------------------------------------------
// State

const saved = loadPrefs();
const state = {
  mode: saved.mode === 'day' ? 'day' : 'week', // "week" | "day"
  filter: ['all', 'normal', 'incognito'].includes(saved.filter) ? saved.filter : 'all',
  anchor: null, // first day of the period being shown
  site: null, // domain when the site detail page is open
  showCats: false, // "Most Used" shows categories instead of sites
  showAll: false, // "Show More" pressed
};

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem('prefs')) || {}; } catch { return {}; }
}
function savePrefs() {
  try { localStorage.setItem('prefs', JSON.stringify({ mode: state.mode, filter: state.filter })); } catch { /* ignore */ }
}

const today = () => dayKey(Date.now());
const periodLength = () => (state.mode === 'week' ? 7 : 1);
const defaultAnchor = () => (state.mode === 'week' ? weekStartKey(today(), FIRST_DAY) : today());

function update(patch) {
  Object.assign(state, patch);
  savePrefs();
  render();
}

// ---------------------------------------------------------------------------
// Date labels

const dateFmt = (key, opts) => parseDayKey(key).toLocaleDateString(undefined, opts);
const hourName = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

function periodTitle() {
  const t = today();
  if (state.mode === 'day') {
    if (state.anchor === t) return 'Today';
    if (state.anchor === addDays(t, -1)) return 'Yesterday';
    return dateFmt(state.anchor, { weekday: 'long', day: 'numeric', month: 'long' });
  }
  const thisWeek = weekStartKey(t, FIRST_DAY);
  if (state.anchor === thisWeek) return 'This Week';
  if (state.anchor === addDays(thisWeek, -7)) return 'Last Week';
  const end = addDays(state.anchor, 6);
  return `${dateFmt(state.anchor, { day: 'numeric', month: 'short' })} – ${dateFmt(end, { day: 'numeric', month: 'short' })}`;
}

// ---------------------------------------------------------------------------
// Rendering

let renderToken = 0;

async function render() {
  const token = ++renderToken;
  if (!state.anchor) state.anchor = defaultAnchor();

  const len = periodLength();
  const keys = dayRange(state.anchor, len);
  const prevKeys = dayRange(addDays(state.anchor, -len), len);
  const [records, overrides, banner] = await Promise.all([
    getDays([...prevKeys, ...keys]), getOverrides(), incognitoBanner(),
  ]);
  if (token !== renderToken) return; // a newer render started while we waited

  const cache = new Map();
  const catOf = (d) => {
    if (!cache.has(d)) cache.set(d, categoryOf(d, overrides));
    return cache.get(d);
  };
  const summarize = (k) => summarizeDay(records[k], state.filter, catOf, state.site);
  const days = keys.map((k) => ({ key: k, s: summarize(k) }));
  const prevDays = prevKeys.map((k) => ({ key: k, s: summarize(k) }));

  const ctx = { keys, days, prevDays, catOf, overrides, banner };
  const page = state.site ? siteView(ctx) : mainView(ctx);

  disposeCharts(app);
  app.replaceChildren(...page.filter(Boolean)); // drop optional parts that are null
}

/** Shared numbers for the selected period. */
function periodStats({ keys, days, prevDays }) {
  const t = today();
  const period = combine(days.map((d) => d.s));
  const prev = combine(prevDays.map((d) => d.s));
  const daysSoFar = Math.max(1, keys.filter((k) => k <= t).length);
  const avg = state.mode === 'week' ? period.total / daysSoFar : period.total;
  const prevAvg = state.mode === 'week' ? prev.total / 7 : prev.total;
  const topCats = ranked(period.cats).slice(0, 3).map(([c]) => c);
  return { period, prev, daysSoFar, avg, prevAvg, topCats };
}

function header() {
  return [
    el('header', { class: 'top' },
      el('h1', { text: 'Screen Time' }),
      segmented([
        { value: 'all', label: 'All' },
        { value: 'normal', label: 'Normal' },
        { value: 'incognito', label: 'Incognito' },
      ], state.filter, (filter) => update({ filter }))),
    segmented([{ value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }], state.mode,
      (mode) => { state.mode = mode; update({ anchor: defaultAnchor() }); }, 'wide mode-seg'),
  ];
}

function periodNav() {
  const len = periodLength();
  const next = addDays(state.anchor, len);
  return el('nav', { class: 'period-nav' },
    el('button', { class: 'nav-btn', 'aria-label': 'Previous', text: '‹',
      onclick: () => update({ anchor: addDays(state.anchor, -len) }) }),
    el('span', { class: 'period-title', text: periodTitle() }),
    el('button', { class: 'nav-btn', 'aria-label': 'Next', text: '›', disabled: next > today(),
      onclick: () => update({ anchor: next }) }));
}

function deltaLine(current, previous) {
  const pct = percentChange(current, previous);
  if (pct == null || state.anchor === today()) return null; // nothing fair to compare
  const up = pct >= 0;
  const what = state.mode === 'week' ? 'last week' : 'the day before';
  return el('div', { class: 'delta' },
    el('span', { class: `delta-icon ${up ? 'up' : 'down'}`, text: up ? '↑' : '↓' }),
    `${Math.abs(pct)}% from ${what}`);
}

/** Bars for the main chart: 7 days (week) or 24 hours (day). */
function usageBars(days, colorize) {
  if (state.mode === 'week') {
    return days.map(({ key, s }) => ({
      label: dateFmt(key, { weekday: 'narrow' }),
      title: dateFmt(key, { weekday: 'long', day: 'numeric', month: 'short' }),
      total: s.total,
      segments: colorize(s.cats, s.total),
      current: key === today(),
    }));
  }
  return days[0].s.hours.map((h, i) => ({
    label: i % 6 === 0 ? hourName(i) : '',
    title: `${hourName(i)} – ${hourName((i + 1) % 24)}`,
    total: h.total,
    segments: colorize(h.cats, h.total),
  }));
}

function chartBox(opts) {
  const box = el('div', { class: 'chart-box' });
  renderBars(box, opts);
  return box;
}

function usageCard(ctx, stats, { single = null } = {}) {
  const { days } = ctx;
  const { period, avg, prevAvg, topCats } = stats;
  const colorize = single
    ? (_cats, total) => [{ value: total, color: single }]
    : (cats) => segmentsFor(cats, topCats, COLORS);

  const chart = chartBox({
    bars: usageBars(days, colorize),
    scale: timeScale,
    yFormat: formatAxis,
    tipFormat: formatDuration,
    avg: state.mode === 'week' ? avg : 0,
    xAlign: state.mode === 'week' ? 'middle' : 'start',
    onSelect: state.mode === 'week'
      ? (i) => update({ mode: 'day', anchor: days[i].key })
      : null,
  });

  const legend = single ? null : el('div', { class: 'legend' },
    topCats.map((cat, i) => el('div', { class: 'legend-item' },
      el('div', { class: 'legend-name', style: `color:${COLORS[i]}`, text: categoryInfo(cat).name }),
      el('div', { class: 'legend-value', text: formatDuration(period.cats[cat]) }))));

  return el('section', { class: 'card card-pad usage-card' },
    el('div', { class: 'stat-label', text: state.mode === 'week' ? 'Daily Average' : dateFmt(state.anchor, { weekday: 'long', day: 'numeric', month: 'long' }) }),
    el('div', { class: 'stat-row' },
      el('div', { class: 'big', text: formatDuration(avg) }),
      deltaLine(avg, prevAvg)),
    chart,
    legend,
    state.mode === 'week' ? el('div', { class: 'total-row' },
      el('span', { text: 'Total Screen Time' }),
      el('span', { class: 'muted', text: formatDuration(period.total) })) : null,
    el('div', { class: 'updated', text: `Updated today at ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` }));
}

function usageRow({ icon, name, ms, max, color, onclick, sub }) {
  return el('div', { class: `row usage-row${onclick ? ' clickable' : ''}`, onclick },
    icon,
    el('div', { class: 'grow' },
      el('div', { class: 'usage-head' },
        el('span', { class: 'usage-name', text: name }),
        el('span', { class: 'value', text: formatDuration(ms) })),
      sub ? el('div', { class: 'small muted', text: sub }) : null,
      el('div', { class: 'usage-bar' },
        el('span', { style: `width:${max ? Math.max(2, (ms / max) * 100) : 0}%;background:${color}` }))),
    onclick ? el('span', { class: 'chevron', text: '›' }) : null);
}

function mostUsedCard(ctx, stats) {
  const { period, topCats } = stats;
  const colorOfCat = (cat) => COLORS[topCats.indexOf(cat)] || COLORS[3];
  const items = state.showCats ? ranked(period.cats) : ranked(period.sites);
  const max = items.length ? items[0][1] : 0;
  const shown = state.showAll ? items : items.slice(0, MOST_USED_PREVIEW);

  const rows = shown.map(([key, ms]) => (state.showCats
    ? usageRow({ icon: categoryIcon(key), name: categoryInfo(key).name, ms, max, color: colorOfCat(key) })
    : usageRow({
      icon: siteIcon(key), name: key, ms, max, color: colorOfCat(ctx.catOf(key)),
      onclick: () => { update({ site: key }); window.scrollTo(0, 0); },
    })));

  return [
    el('div', { class: 'section-title' },
      el('span', { text: 'Most Used' }),
      el('button', { class: 'link', text: state.showCats ? 'Show Sites' : 'Show Categories',
        onclick: () => update({ showCats: !state.showCats, showAll: false }) })),
    el('section', { class: 'card', style: '--sep-inset:58px' },
      rows.length ? rows : el('div', { class: 'row muted', text: 'No activity yet.' }),
      items.length > MOST_USED_PREVIEW && !state.showAll
        ? el('div', { class: 'row' }, el('button', { class: 'link', text: 'Show More', onclick: () => update({ showAll: true }) }))
        : null),
  ];
}

function pickupsCard(ctx, stats) {
  const { days } = ctx;
  const { period, daysSoFar } = stats;
  const bars = state.mode === 'week'
    ? days.map(({ key, s }) => ({
      label: dateFmt(key, { weekday: 'narrow' }),
      title: dateFmt(key, { weekday: 'long', day: 'numeric', month: 'short' }),
      total: s.pickups, segments: [{ value: s.pickups, color: COLORS[0] }], current: key === today(),
    }))
    : days[0].s.pickupHours.map((n, i) => ({
      label: i % 6 === 0 ? hourName(i) : '',
      title: `${hourName(i)} – ${hourName((i + 1) % 24)}`,
      total: n, segments: [{ value: n, color: COLORS[0] }],
    }));
  const value = state.mode === 'week' ? Math.round(period.pickups / daysSoFar) : period.pickups;
  const firstUsed = ranked(period.first).slice(0, 5);
  const firstMax = firstUsed.length ? firstUsed[0][1] : 0;

  return [
    el('div', { class: 'section-title' }, el('span', { text: 'Pickups' })),
    el('section', { class: 'card card-pad' },
      el('div', { class: 'stat-label', text: state.mode === 'week' ? 'Daily Average' : 'Total' }),
      el('div', { class: 'big', text: String(value) }),
      chartBox({
        bars, scale: countScale, yFormat: String, height: 130,
        tipFormat: (n) => `${n} pickup${n === 1 ? '' : 's'}`,
        avg: state.mode === 'week' ? period.pickups / daysSoFar : 0,
        xAlign: state.mode === 'week' ? 'middle' : 'start',
      })),
    el('div', { class: 'section-title' }, el('span', { text: 'First Used After Pickup' })),
    el('section', { class: 'card', style: '--sep-inset:58px' },
      firstUsed.length
        ? firstUsed.map(([domain, n]) => el('div', { class: 'row usage-row' },
          siteIcon(domain),
          el('div', { class: 'grow' },
            el('div', { class: 'usage-head' },
              el('span', { class: 'usage-name', text: domain }),
              el('span', { class: 'value', text: String(n) })),
            el('div', { class: 'usage-bar' }, el('span', { style: `width:${(n / firstMax) * 100}%;background:var(--c4)` })))))
        : el('div', { class: 'row muted', text: 'No pickups yet.' })),
  ];
}

function mainView(ctx) {
  const stats = periodStats(ctx);
  return [
    ...header(),
    ctx.banner,
    periodNav(),
    usageCard(ctx, stats),
    ...mostUsedCard(ctx, stats),
    ...pickupsCard(ctx, stats),
    el('footer', { class: 'foot' },
      el('button', { class: 'link', text: 'Settings & Categories', onclick: () => openPage('settings/settings.html') }),
      el('div', { class: 'small muted', text: 'All data stays on this computer.' })),
  ];
}

// ---------------------------------------------------------------------------
// Site detail page

function siteView(ctx) {
  const domain = state.site;
  const stats = periodStats(ctx);
  const cat = ctx.catOf(domain);
  const isCustom = Object.prototype.hasOwnProperty.call(ctx.overrides, domain);
  // The category this site would have without an override of its own.
  const { [domain]: _mine, ...otherOverrides } = ctx.overrides;
  const inherited = categoryOf(domain, otherOverrides);

  const select = el('select', {
    class: 'cat-select',
    onchange: async (e) => {
      // Picking the category it would have anyway just removes the override.
      const value = e.target.value === inherited ? null : e.target.value;
      await setOverride(domain, value);
      render();
    },
  }, CATEGORIES.map((c) => el('option', { value: c.id, selected: c.id === cat, text: `${c.icon}  ${c.name}` })));

  return [
    el('button', { class: 'link back', text: '‹ Screen Time', onclick: () => update({ site: null }) }),
    el('header', { class: 'site-head' },
      siteIcon(domain, 64),
      el('div', {},
        el('h1', { text: domain }),
        el('div', { class: 'muted', text: categoryInfo(cat).name }))),
    segmented([{ value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }], state.mode,
      (mode) => { state.mode = mode; update({ anchor: defaultAnchor() }); }, 'wide mode-seg'),
    periodNav(),
    usageCard(ctx, stats, { single: 'var(--c1)' }),
    el('div', { class: 'section-title' }, el('span', { text: 'Info' })),
    el('section', { class: 'card' },
      el('div', { class: 'row' }, el('span', { class: 'grow', text: 'Category' }), select),
      isCustom ? el('div', { class: 'row' },
        el('span', { class: 'grow muted small', text: 'You picked this category.' }),
        el('button', { class: 'link', text: 'Reset', onclick: async () => { await setOverride(domain, null); render(); } })) : null,
      el('div', { class: 'row' },
        el('span', { class: 'grow', text: state.mode === 'week' ? 'Visits this week' : 'Visits' }),
        el('span', { class: 'value', text: String(stats.period.visits) })),
      el('div', { class: 'row' },
        el('span', { class: 'grow', text: 'Total time' }),
        el('span', { class: 'value', text: formatDuration(stats.period.total) }))),
  ];
}

// ---------------------------------------------------------------------------
// Live updates: redraw when the background worker saves new data.

let pending = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  clearTimeout(pending);
  pending = setTimeout(render, 400);
});

// Roll over to the new day/week if the page stays open past midnight.
let lastToday = today();
setInterval(() => {
  if (today() !== lastToday) {
    lastToday = today();
    state.anchor = defaultAnchor();
    render();
  }
}, 60_000);

await flush();
render();
