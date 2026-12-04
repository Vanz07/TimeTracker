// Shown instead of a blocked site. The background worker sends tabs here with
// ?kind=blocked|limit|timer&site=instagram.com&target=site:instagram.com&url=<where you were going>
// (timer pages also get &ms=<timer length>&until=<end of the cool-down>)
//
// The site itself is blocked by Chrome's declarativeNetRequest rules, so even
// if this page is closed or reloaded, the site can't load. This page only
// explains why and offers the way out.

import { el, flush } from '../lib/ui.js';
import { getBlocked, setBlocked, getEnforce } from '../lib/storage.js';
import { requirePasscode } from '../lib/dialog.js';
import { categoryInfo, candidates } from '../lib/categories.js';
import { inList } from '../lib/limits.js';
import { dayKey } from '../lib/time.js';
import { formatTimer } from '../lib/timers.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const kind = ['limit', 'timer'].includes(params.get('kind')) ? params.get('kind') : 'blocked';
const site = params.get('site') || 'This website';
const target = params.get('target') || '';
const url = params.get('url') || '';
// Only ever go back to a normal web page (never some other scheme from the URL).
const backUrl = /^https?:\/\//i.test(url) ? url : '';

const note = el('p', { class: 'note', role: 'status' });

// ---- Symbols (drawn as SVG so they look the same on every computer) ----
const SVG = 'http://www.w3.org/2000/svg';
function svg(viewBox, cls, shapes) {
  const root = document.createElementNS(SVG, 'svg');
  root.setAttribute('viewBox', viewBox);
  root.setAttribute('class', `symbol ${cls}`);
  root.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    root.append(node);
  }
  return root;
}
// A circle with a diagonal line: the universal "prohibited" sign.
const prohibitedSign = () => svg('0 0 100 100', 'blocked', [
  ['circle', { cx: 50, cy: 50, r: 43, fill: 'none', stroke: 'currentColor', 'stroke-width': 8 }],
  ['line', { x1: 20, y1: 20, x2: 80, y2: 80, stroke: 'currentColor', 'stroke-width': 8 }],
]);
const hourglass = () => svg('0 0 100 100', 'limit', [
  ['path', {
    d: 'M28 12h44M28 88h44M32 12c0 22 36 26 36 38S32 66 32 88M68 12c0 22-36 26-36 38s36 16 36 38',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }],
  ['path', { d: 'M40 80c2-8 18-8 20 0z', fill: 'currentColor' }],
]);

// A stopwatch, for "Your 20 min timer has finished".
const stopwatch = () => svg('0 0 100 100', 'blocked', [
  ['circle', { cx: 50, cy: 56, r: 36, fill: 'none', stroke: 'currentColor', 'stroke-width': 8 }],
  ['path', { d: 'M40 10h20M50 10v10M50 56V36M78 26l6-6', fill: 'none', stroke: 'currentColor', 'stroke-width': 8, 'stroke-linecap': 'round' }],
]);

// ---- Actions ----
function goBack() {
  if (backUrl) location.replace(backUrl);
  else closeTab();
}

async function closeTab() {
  // A page can't open chrome:// addresses itself, but the tabs API can.
  const tab = await chrome.tabs.getCurrent();
  chrome.tabs.update(tab.id, { url: 'chrome://newtab/' });
}

async function allowWebsite() {
  const pin = await requirePasscode(`Enter your Screen Time passcode to allow “${site}”.`);
  if (pin == null) return;
  // Remove the entry that matched; it may be a parent ("google.com" blocks "mail.google.com").
  const blocked = await getBlocked();
  await setBlocked(blocked.filter((d) => !candidates(site).includes(d)));
  await flush(); // wait until Chrome's rules are updated before going back
  if (inList(site, await getBlocked())) note.textContent = 'Couldn’t remove it from the Blocked list.';
  else goBack();
}

async function oneMoreMinute() {
  const res = await chrome.runtime.sendMessage({ type: 'oneMoreMinute', target });
  if (res && res.ok) goBack();
  else note.textContent = (res && res.reason) || 'Something went wrong.';
}

async function ignoreToday() {
  const pin = await requirePasscode('Enter your Screen Time passcode to ignore this limit for today.');
  if (pin == null) return;
  const res = await chrome.runtime.sendMessage({ type: 'ignoreToday', target, pin });
  if (res && res.ok) goBack();
  else note.textContent = (res && res.reason) || 'Something went wrong.';
}

async function stopAlarm(button) {
  await chrome.runtime.sendMessage({ type: 'stopAlarm' });
  button.remove();
}

async function endCooldown() {
  const pin = await requirePasscode(`Enter your Screen Time passcode to open “${site}” before the cool-down ends.`);
  if (pin == null) return;
  const res = await chrome.runtime.sendMessage({ type: 'endCooldown', target, pin });
  if (res && res.ok) goBack();
  else note.textContent = (res && res.reason) || 'Something went wrong.';
}

function limitText() {
  if (target.startsWith('cat:')) return `You’ve reached your ${categoryInfo(target.slice(4)).name} limit.`;
  if (target === 'others') return 'You’ve reached your limit for All Others.';
  return `You’ve reached your limit on “${site}”.`;
}

// ---- Page ----
async function render() {
  if (kind === 'blocked') {
    document.title = 'This Website is Blocked';
    app.replaceChildren(
      el('div', { class: 'center' },
        prohibitedSign(),
        el('h1', { text: 'This Website is Blocked' }),
        el('p', { class: 'message', text: `“${site}” is a restricted website.` })),
      el('div', { class: 'bottom' },
        note,
        el('button', { class: 'pill', type: 'button', text: 'Add Website to Allow List', onclick: allowWebsite })));
    return;
  }

  if (kind === 'timer') return renderTimer();

  document.title = 'Time Limit';
  const enforce = await getEnforce(dayKey(Date.now()));
  const usedOneMore = target in enforce.oneMore;
  app.replaceChildren(
    el('div', { class: 'center' },
      hourglass(),
      el('h1', { text: 'Time Limit' }),
      el('p', { class: 'message', text: limitText() })),
    el('div', { class: 'bottom' },
      note,
      usedOneMore ? null : el('button', { class: 'pill', type: 'button', text: 'One More Minute', onclick: oneMoreMinute }),
      el('button', { class: 'pill', type: 'button', text: 'Ignore Limit for Today', onclick: ignoreToday }),
      el('button', { class: 'text-btn', type: 'button', text: 'OK', onclick: closeTab })));
}

async function renderTimer() {
  const ms = Number(params.get('ms')) || 0;
  const until = Number(params.get('until')) || 0;
  const title = ms ? `Your ${formatTimer(ms)} timer has finished` : 'Your timer has finished';
  document.title = title;
  const at = new Date(until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const message = el('p', { class: 'message', text: `“${site}” is available again at ${at}.` });
  const stopBtn = el('button', { class: 'pill', type: 'button', text: 'Stop Alarm' });
  stopBtn.onclick = () => stopAlarm(stopBtn);
  const { ringing } = (await chrome.runtime.sendMessage({ type: 'alarmStatus' })) || {};
  const actions = el('div', { class: 'bottom' },
    note,
    ringing ? stopBtn : null,
    el('button', { class: 'pill', type: 'button', text: 'End Cool-down', onclick: endCooldown }),
    el('button', { class: 'text-btn', type: 'button', text: 'OK', onclick: closeTab }));

  app.replaceChildren(
    el('div', { class: 'center' }, stopwatch(), el('h1', { text: title }), message),
    actions);

  // When the cool-down is over, the site works again: offer to go back to it.
  const showOpen = () => {
    message.textContent = `“${site}” is available again.`;
    actions.replaceChildren(note, el('button', { class: 'pill', type: 'button', text: `Open ${site}`, onclick: goBack }));
  };
  if (until <= Date.now()) showOpen();
  else setTimeout(showOpen, until - Date.now() + 1500); // + a moment for the rules to update
}

render();
