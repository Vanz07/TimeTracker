// Shown instead of a blocked site. The background worker sends tabs here with
// ?kind=limit|blocked&site=youtube.com&target=site:youtube.com&url=<where you were going>

import { el, flush, openPage } from '../lib/ui.js';
import { getBlocked, setBlocked, getEnforce } from '../lib/storage.js';
import { requirePasscode } from '../lib/dialog.js';
import { categoryInfo, candidates } from '../lib/categories.js';
import { inList } from '../lib/limits.js';
import { dayKey } from '../lib/time.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const kind = params.get('kind') === 'blocked' ? 'blocked' : 'limit';
const site = params.get('site') || 'this site';
const target = params.get('target') || '';
const url = params.get('url') || '';
// Only ever go back to a normal web page (never some other scheme from the URL).
const backUrl = /^https?:\/\//i.test(url) ? url : '';

const note = el('p', { class: 'note' });

function targetName() {
  if (target.startsWith('cat:')) return `your ${categoryInfo(target.slice(4)).name} limit`;
  if (target === 'others') return 'your limit for All Others';
  return `your limit on ${site}`;
}

async function leave() {
  // "OK": like closing the app on iPhone. Go to a fresh New Tab page.
  // (A page can't link to chrome:// addresses itself, but the tabs API can.)
  const tab = await chrome.tabs.getCurrent();
  chrome.tabs.update(tab.id, { url: 'chrome://newtab/' });
}

function goBack() {
  if (backUrl) location.replace(backUrl);
  else leave();
}

async function oneMoreMinute() {
  const res = await chrome.runtime.sendMessage({ type: 'oneMoreMinute', target });
  if (res && res.ok) goBack();
  else note.textContent = (res && res.reason) || 'Something went wrong.';
}

async function ignoreToday() {
  const pin = await requirePasscode('Enter your passcode to ignore this limit for today.');
  if (pin == null) return;
  const res = await chrome.runtime.sendMessage({ type: 'ignoreToday', target, pin });
  if (res && res.ok) goBack();
  else note.textContent = (res && res.reason) || 'Something went wrong.';
}

async function unblock() {
  const pin = await requirePasscode(`Enter your passcode to unblock ${site}.`);
  if (pin == null) return;
  const blocked = await getBlocked();
  // Remove the entry that matched (it may be a parent like "google.com").
  await setBlocked(blocked.filter((d) => !candidates(site).includes(d)));
  await flush(); // wait until Chrome's rules are updated
  if (inList(site, await getBlocked())) note.textContent = 'Still blocked.';
  else goBack();
}

async function render() {
  const icon = el('div', { class: `hourglass tile ${kind === 'limit' ? 'orange' : 'blue'}`, text: kind === 'limit' ? '⌛' : '⛔' });
  if (kind === 'blocked') {
    document.title = 'Blocked';
    app.replaceChildren(icon,
      el('h1', { text: 'Blocked' }),
      el('p', { class: 'message', text: `${site} is on your Blocked list.` }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', text: 'OK', onclick: leave }),
        el('button', { class: 'btn', text: 'Unblock', onclick: unblock })),
      note);
    return;
  }

  document.title = 'Time Limit';
  const enforce = await getEnforce(dayKey(Date.now()));
  const usedOneMore = target in enforce.oneMore;
  app.replaceChildren(...[icon,
    el('h1', { text: 'Time Limit' }),
    el('p', { class: 'message', text: `You’ve reached ${targetName()}.` }),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', text: 'OK', onclick: leave }),
      usedOneMore ? null : el('button', { class: 'btn', text: 'One More Minute', onclick: oneMoreMinute }),
      el('button', { class: 'btn', text: 'Ignore Limit for Today', onclick: ignoreToday }),
      el('button', { class: 'btn', text: 'Change Time Allowances', onclick: () => openPage('dashboard/dashboard.html#allowances') })),
    note].filter(Boolean));
}

render();
