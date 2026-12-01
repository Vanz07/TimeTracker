// Settings: incognito status, categories for every site you've visited,
// how long data is kept, export and delete.

import { el, siteIcon, openPage } from '../lib/ui.js';
import { getOverrides, setOverride, getSettings, saveSettings, allKeys, getPasscode, setPasscode } from '../lib/storage.js';
import { createPasscode, requirePasscode } from '../lib/dialog.js';
import { CATEGORIES, categoryOf } from '../lib/categories.js';
import { DAY_PREFIX } from '../lib/record.js';
import { dayKey, formatDuration } from '../lib/time.js';

const app = document.getElementById('app');
const LIST_LIMIT = 150;

let sites = []; // [[domain, totalMs]] for every site in storage, biggest first
let overrides = {};
let query = '';

async function loadSites() {
  const keys = (await allKeys()).filter((k) => k.startsWith(DAY_PREFIX));
  const days = await chrome.storage.local.get(keys);
  const totals = {};
  for (const rec of Object.values(days)) {
    for (const [domain, s] of Object.entries(rec.sites || {})) totals[domain] = (totals[domain] || 0) + s.n + s.i;
  }
  sites = Object.entries(totals).sort((a, b) => b[1] - a[1]);
}

// ---- Incognito ----
async function incognitoCard() {
  const allowed = await chrome.extension.isAllowedIncognitoAccess();
  return [
    el('div', { class: 'section-title' }, el('span', { text: 'Incognito' })),
    el('section', { class: 'card' },
      el('div', { class: 'row' },
        el('span', { class: 'grow', text: 'Track incognito windows' }),
        el('span', { class: allowed ? 'status-on' : 'status-off', text: allowed ? 'On' : 'Off' })),
      allowed ? null : el('div', { class: 'row' },
        el('span', { class: 'grow small muted', text: 'Turn on “Allow in Incognito” on the extension’s details page.' }),
        el('button', { class: 'link', text: 'Open',
          onclick: () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }) }))),
  ];
}

// ---- Screen Time Passcode ----
const passcodeBox = el('div');

async function renderPasscode() {
  const isOn = !!(await getPasscode());
  const row = (label, onclick, cls = 'link') => el('div', { class: 'row' }, el('button', { class: cls, text: label, onclick }));
  passcodeBox.replaceChildren(
    el('div', { class: 'section-title' }, el('span', { text: 'Screen Time Passcode' })),
    el('section', { class: 'card' },
      isOn
        ? [
          row('Change Screen Time Passcode', async () => {
            if ((await requirePasscode('Enter your current passcode.')) == null) return;
            const next = await createPasscode();
            if (next) { await setPasscode(next); renderPasscode(); }
          }),
          row('Turn Off Screen Time Passcode', async () => {
            if ((await requirePasscode('Enter your passcode to turn it off.')) == null) return;
            await setPasscode(null);
            renderPasscode();
          }, 'link danger'),
        ]
        : row('Use Screen Time Passcode', async () => {
          const next = await createPasscode();
          if (next) { await setPasscode(next); renderPasscode(); }
        })),
    el('div', { class: 'note', text: 'The passcode is needed to unblock websites, give yourself more time, or ignore a limit. Blocking and lowering limits never need it. It’s a self-control lock: removing the extension from chrome://extensions still works.' }));
}

// ---- Categories ----
const list = el('section', { class: 'card', style: '--sep-inset:58px' });

function renderList() {
  const q = query.trim().toLowerCase();
  const matches = sites.filter(([d]) => d.includes(q));
  const rows = matches.slice(0, LIST_LIMIT).map(([domain, ms]) => {
    const current = categoryOf(domain, overrides);
    const { [domain]: _own, ...others } = overrides;
    const inherited = categoryOf(domain, others);
    const custom = Object.prototype.hasOwnProperty.call(overrides, domain);
    return el('div', { class: 'row' },
      siteIcon(domain),
      el('div', { class: 'grow' },
        el('div', { class: 'usage-name', text: domain }),
        el('div', { class: 'small muted', text: formatDuration(ms) })),
      custom ? el('span', { class: 'custom-dot', title: 'You picked this category' }) : null,
      el('select', {
        class: 'inline',
        'aria-label': `Category for ${domain}`,
        onchange: async (e) => {
          await setOverride(domain, e.target.value === inherited ? null : e.target.value);
          overrides = await getOverrides();
          renderList();
        },
      }, CATEGORIES.map((c) => el('option', { value: c.id, selected: c.id === current, text: `${c.icon}  ${c.name}` }))));
  });
  list.replaceChildren(...(rows.length ? rows : [el('div', { class: 'row muted', text: sites.length ? 'No matching sites.' : 'No sites tracked yet.' })]));
  if (matches.length > LIST_LIMIT) {
    list.append(el('div', { class: 'row small muted', text: `Showing ${LIST_LIMIT} of ${matches.length}. Search to find others.` }));
  }
}

function categoriesCard() {
  return [
    el('div', { class: 'section-title' }, el('span', { text: 'Categories' })),
    el('input', {
      class: 'search', type: 'search', placeholder: 'Search sites', 'aria-label': 'Search sites',
      oninput: (e) => { query = e.target.value; renderList(); },
    }),
    list,
    el('div', { class: 'note', text: 'A blue dot means you picked the category. Picking the default again removes your choice. Changes apply to past days too.' }),
  ];
}

// ---- Data ----
async function dataCard() {
  const { retentionDays } = await getSettings();
  return [
    el('div', { class: 'section-title' }, el('span', { text: 'Data' })),
    el('section', { class: 'card' },
      el('div', { class: 'row' },
        el('span', { class: 'grow', text: 'Keep history for' }),
        el('select', {
          class: 'inline',
          onchange: (e) => saveSettings({ retentionDays: Number(e.target.value) }),
        }, [30, 90, 180, 365].map((n) => el('option', { value: n, selected: n === retentionDays, text: `${n} days` })))),
      el('div', { class: 'row' },
        el('button', { class: 'link', text: 'Export data (JSON)', onclick: exportData })),
      el('div', { class: 'row' },
        el('button', { class: 'link danger', text: 'Delete all screen time data', onclick: clearData }))),
    el('div', { class: 'note', text: 'Everything is stored in your Chrome profile on this computer. Nothing is sent anywhere.' }),
  ];
}

async function exportData() {
  const data = await chrome.storage.local.get(null);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `screen-time-${dayKey(Date.now())}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function clearData() {
  if (!confirm('Delete all screen time history? Your category choices are kept.')) return;
  const keys = (await allKeys()).filter((k) => k.startsWith(DAY_PREFIX));
  await chrome.storage.local.remove(keys);
  await loadSites();
  renderList();
}

// ---- How it works ----
function howCard() {
  return [
    el('div', { class: 'section-title' }, el('span', { text: 'How it works' })),
    el('section', { class: 'card card-pad how small' },
      el('p', { text: 'Time counts only for the active tab of the focused Chrome window.' }),
      el('p', { text: 'Counting pauses after 2 minutes without mouse or keyboard input, unless the tab is playing sound (e.g. a video). It also pauses when your screen is locked or the computer sleeps.' }),
      el('p', { text: 'A “pickup” is coming back to Chrome after at least 15 seconds away.' })),
  ];
}

async function init() {
  [overrides] = await Promise.all([getOverrides(), loadSites()]);
  app.replaceChildren(...[
    el('button', { class: 'link', text: '‹ Screen Time', style: 'font-size:17px;margin-bottom:14px', onclick: () => openPage('dashboard/dashboard.html') }),
    el('h1', { text: 'Settings' }),
    ...(await incognitoCard()),
    passcodeBox,
    ...categoriesCard(),
    ...(await dataCard()),
    ...howCard(),
  ].filter(Boolean));
  renderList();
  renderPasscode();
}

init();
