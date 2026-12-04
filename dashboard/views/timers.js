// "Timers": a timer starts by itself when you open one of these sites. When it
// runs out (while you're looking at the site), an alarm rings and the site is
// blocked for its cool-down. The rules live in lib/timers.js.

import { el, siteIcon } from '../../lib/ui.js';
import { domainFromUrl } from '../../lib/domain.js';
import { askText } from '../../lib/dialog.js';
import { formatTimer, timerUp, timerDown, TIMER_MIN, TIMER_MAX, DEFAULT_TIMER, DEFAULT_COOLDOWN } from '../../lib/timers.js';
import { getSound, saveSound, clearSound } from '../../lib/sound-store.js';
import { playAlarm } from '../../lib/alarm-sound.js';
import { timerTile, stepper, setTimer, seenDomains } from '../limits-ui.js';

// Remembered while you move around the dashboard.
const view = { editing: false, stopPreview: null };

const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$|^localhost$/;
const parseSite = (text) => {
  const d = domainFromUrl(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  return d && HOST.test(d) ? d : null;
};

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "Starts when you open it", "12 min left", "Finished: rings when you open it", "Cooling down until 18:30" */
function statusText(s, now) {
  if (!s) return 'Starts when you open it';
  if (s.coolUntil != null) return `Blocked until ${clock(s.coolUntil)}`;
  if (s.endsAt > now) return `${formatTimer(s.endsAt - now)} left`;
  return 'Finished: rings when you open it';
}

function timerRow(domain, t, s, rerender) {
  const now = Date.now();
  const change = (patch) => async () => { if (await setTimer(domain, { ...t, ...patch })) rerender(); };
  const line = (label, ms, key) => el('div', { class: 'timer-line' },
    el('span', { class: 'muted', text: label }),
    el('span', { class: 'grow timer-value', text: formatTimer(ms) }),
    stepper({
      label: `${label} for ${domain}`,
      minusDisabled: ms <= TIMER_MIN,
      plusDisabled: ms >= TIMER_MAX,
      onMinus: change({ [key]: timerDown(ms) }),
      onPlus: change({ [key]: timerUp(ms) }),
    }));

  return el('div', { class: 'row timer-row' },
    el('div', { class: 'timer-head' },
      siteIcon(domain),
      el('div', { class: 'grow' },
        el('div', { class: 'usage-name', text: domain }),
        el('div', { class: 'small muted', text: statusText(s, now) })),
      view.editing
        ? el('button', { class: 'remove-btn', text: 'Remove', onclick: async () => { if (await setTimer(domain, null)) rerender(); } })
        : null),
    view.editing ? null : line('Timer', t.ms, 'ms'),
    view.editing ? null : line('Cool-down', t.coolMs, 'coolMs'));
}

async function soundCard(rerender) {
  const sound = await getSound().catch(() => null);
  const status = el('p', { class: 'note-line small' });
  const picker = el('input', { type: 'file', accept: 'audio/*', hidden: true });
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    try {
      await saveSound(file);
      rerender();
    } catch (err) {
      status.textContent = err.message;
    }
  };

  const playing = view.stopPreview != null;
  const preview = el('button', {
    class: 'link', text: playing ? '■ Stop' : '▶ Play',
    onclick: async () => {
      if (view.stopPreview) { view.stopPreview(); view.stopPreview = null; }
      else view.stopPreview = await playAlarm();
      rerender();
    },
  });

  return el('section', { class: 'card', style: '--sep-inset:58px' },
    el('div', { class: 'row' },
      el('div', { class: 'tile grey', text: '🔔', 'aria-hidden': 'true' }),
      el('div', { class: 'grow' },
        el('div', { class: 'usage-name', text: sound ? sound.name : 'Default Chime' }),
        el('div', { class: 'small muted', text: 'Rings until you press Stop' })),
      preview),
    el('div', { class: 'row clickable', onclick: () => picker.click() },
      el('span', { class: 'grow link-text', text: 'Choose Your Own Sound…' }),
      picker),
    sound
      ? el('div', { class: 'row clickable', onclick: async () => { await clearSound(); rerender(); } },
        el('span', { class: 'grow link-text', text: 'Use Default Chime' }))
      : null,
    status);
}

async function addTimer(timers, rerender) {
  const text = await askText({
    title: 'Add a Timer',
    message: 'The timer starts each time you open this website (and its subdomains).',
    placeholder: 'youtube.com',
    okLabel: 'Add',
    validate: (v) => {
      const d = parseSite(v);
      if (!d) return 'Enter a website address, like youtube.com';
      return timers[d] ? 'That website already has a timer.' : '';
    },
  });
  if (text == null) return;
  if (await setTimer(parseSite(text), { ms: DEFAULT_TIMER, coolMs: DEFAULT_COOLDOWN })) rerender();
}

export async function timersView({ timers, timerState, rerender, backLink }) {
  const domains = Object.keys(timers).sort();
  // A few sites you use a lot that don't have a timer yet: one click to add.
  const suggestions = (await seenDomains()).map(([d]) => d).filter((d) => !timers[d]).slice(0, 4);

  return [
    el('div', { class: 'top-row' }, backLink),
    el('section', { class: 'card hero' },
      timerTile(true),
      el('h2', { text: 'Timers' }),
      el('p', { class: 'muted', text: 'A timer starts when you open a website. When it runs out, an alarm rings and the website is blocked for a cool-down.' })),

    el('div', { class: 'section-title' }, el('span', { text: 'Alarm Sound' })),
    await soundCard(rerender),

    el('div', { class: 'section-title' },
      el('span', { text: 'Timers' }),
      domains.length
        ? el('button', { class: 'link', text: view.editing ? 'Done' : 'Edit', onclick: () => { view.editing = !view.editing; rerender(); } })
        : null),
    el('section', { class: 'card', style: '--sep-inset:58px' },
      domains.map((d) => timerRow(d, timers[d], timerState[d], rerender)),
      el('div', { class: 'row clickable', onclick: () => addTimer(timers, rerender) },
        el('div', { class: 'tile add', text: '+', 'aria-hidden': 'true' }),
        el('span', { class: 'grow link-text', text: 'Add Timer' })),
      suggestions.map((d) => el('div', {
        class: 'row clickable',
        onclick: async () => { if (await setTimer(d, { ms: DEFAULT_TIMER, coolMs: DEFAULT_COOLDOWN })) rerender(); },
      },
      siteIcon(d),
      el('span', { class: 'grow', text: d }),
      el('span', { class: 'small muted', text: `Add ${formatTimer(DEFAULT_TIMER)} timer` })))),
    el('p', { class: 'footnote', text: 'The timer keeps counting if you switch away, but it only goes off while you’re looking at that website, so two alarms never ring at once. After the cool-down, your next visit starts a new timer.' }),
  ];
}
