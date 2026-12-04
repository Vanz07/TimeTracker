// The small window that opens from the toolbar icon: today at a glance.
// It only exists while it's open, so it costs no memory the rest of the time.

import { el, siteIcon, flush, incognitoBanner, openPage, COLORS } from '../lib/ui.js';
import { getDays, getOverrides, getLimits, getEnforce, getTimers, getTimerState } from '../lib/storage.js';
import { timerFor, formatTimer } from '../lib/timers.js';
import { usageByTarget, targetOf, remainingMs } from '../lib/limits.js';
import { categoryOf, categoryInfo } from '../lib/categories.js';
import { summarizeDay, ranked, segmentsFor } from '../lib/aggregate.js';
import { dayKey, formatDuration, formatAxis } from '../lib/time.js';
import { renderBars, timeScale } from '../dashboard/charts.js';

const app = document.getElementById('app');
const hourName = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

async function render() {
  await flush(); // include the last few seconds
  const today = dayKey(Date.now());
  const [records, overrides, banner, limits, enforce, timers, timerState] = await Promise.all([
    getDays([today]), getOverrides(), incognitoBanner(), getLimits(), getEnforce(today), getTimers(), getTimerState(),
  ]);
  const catOf = (d) => categoryOf(d, overrides);
  // "12m left" for sites that have a Time Allowance.
  const usage = usageByTarget(records[today], limits, catOf);
  // ...and "⏱ 8 min left" for sites whose timer is running.
  const leftText = (domain) => {
    const parts = [];
    const t = timerState[timerFor(domain, timers)];
    if (t && t.coolUntil == null && t.endsAt > Date.now()) parts.push(`⏱ ${formatTimer(t.endsAt - Date.now())} left`);
    const left = remainingMs(targetOf(domain, limits, catOf), usage, limits, enforce, Date.now());
    if (Number.isFinite(left)) parts.push(left > 0 ? `${formatDuration(left)} left today` : 'Time limit reached');
    return parts.length ? parts.join(' · ') : null;
  };
  const s = summarizeDay(records[today], 'all', catOf);
  const incognitoMs = summarizeDay(records[today], 'incognito', catOf).total;
  const topCats = ranked(s.cats).slice(0, 3).map(([c]) => c);
  const colorOfCat = (cat) => COLORS[topCats.indexOf(cat)] || COLORS[3];

  const chart = el('div');
  const top = ranked(s.sites).slice(0, 3);
  const max = top.length ? top[0][1] : 0;

  app.replaceChildren(...[
    el('header', { class: 'pop-head' },
      el('div', {},
        el('div', { class: 'stat-label', text: 'Today' }),
        el('div', { class: 'big', text: formatDuration(s.total) })),
      el('button', { class: 'icon-btn', title: 'Settings', 'aria-label': 'Settings', text: '⚙',
        onclick: () => openPage('settings/settings.html').then(() => window.close()) })),
    el('section', { class: 'card chart-card' },
      chart,
      topCats.length ? el('div', { class: 'legend' },
        topCats.map((cat, i) => el('span', {},
          el('b', { style: `color:${COLORS[i]}`, text: categoryInfo(cat).name }), ' ', formatDuration(s.cats[cat])))) : null),
    incognitoMs ? el('div', { class: 'incog-note', text: `Includes ${formatDuration(incognitoMs)} in incognito.` }) : null,
    banner,
    el('section', { class: 'card', style: '--sep-inset:58px' },
      top.length
        ? top.map(([domain, ms]) => el('div', { class: 'row usage-row' },
          siteIcon(domain),
          el('div', { class: 'grow' },
            el('div', { class: 'usage-head' },
              el('span', { class: 'usage-name', text: domain }),
              el('span', { class: 'value', text: formatDuration(ms) })),
            leftText(domain) ? el('div', { class: 'small muted', text: leftText(domain) }) : null,
            el('div', { class: 'usage-bar' },
              el('span', { style: `width:${Math.max(2, (ms / max) * 100)}%;background:${colorOfCat(catOf(domain))}` })))))
        : el('div', { class: 'row muted', text: 'Nothing yet today. Go browse!' })),
    el('button', { class: 'see-all', text: 'See All Activity',
      onclick: () => openPage('dashboard/dashboard.html').then(() => window.close()) }),
  ].filter(Boolean)); // drop optional parts that are null

  // Draw the chart after it's in the page, so it can measure its width.
  renderBars(chart, {
    bars: s.hours.map((h, i) => ({
      label: i % 6 === 0 ? hourName(i) : '',
      title: `${hourName(i)} – ${hourName((i + 1) % 24)}`,
      total: h.total,
      segments: segmentsFor(h.cats, topCats, COLORS),
    })),
    scale: timeScale, yFormat: formatAxis, tipFormat: formatDuration, height: 110, xAlign: 'start',
  });
}

render();
