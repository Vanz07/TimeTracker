// "Apps & Websites": Allowed / Blocked lists, A–Z, with search, "+" and Select.

import { el, siteIcon, segmented } from '../../lib/ui.js';
import { domainFromUrl } from '../../lib/domain.js';
import { inList } from '../../lib/limits.js';
import { askText } from '../../lib/dialog.js';
import { appsTile, blockSites, unblockSites, seenDomains } from '../limits-ui.js';

// Remembered while you move around the dashboard.
const view = { tab: 'allowed', query: '', selecting: false, selected: new Set() };

const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$|^localhost$/;

function parseSite(text) {
  const domain = domainFromUrl(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  return domain && HOST.test(domain) ? domain : null;
}

/** Group sorted domains by first letter: [["A", [...]], ["B", [...]], ["#", [...]]] */
function byLetter(domains) {
  const groups = new Map();
  for (const d of domains) {
    const letter = /[a-z]/.test(d[0]) ? d[0].toUpperCase() : '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(d);
  }
  return [...groups].sort(([a], [b]) => (a === '#') - (b === '#') || a.localeCompare(b));
}

export async function websitesView({ blocked, rerender, backLink }) {
  const seen = (await seenDomains()).map(([d]) => d);
  const allowed = seen.filter((d) => !inList(d, blocked));

  const listBox = el('div');
  const bar = el('div', { class: 'bottom-bar' });

  const currentList = () => (view.tab === 'allowed' ? allowed : blocked);

  function fillList() {
    const q = view.query.trim().toLowerCase();
    const domains = currentList().filter((d) => d.includes(q)).sort();
    if (!domains.length) {
      const empty = view.tab === 'blocked'
        ? 'No blocked websites. Tap + to block one.'
        : (q ? 'No matching websites.' : 'Websites you visit will appear here.');
      listBox.replaceChildren(el('section', { class: 'card' }, el('div', { class: 'row muted', text: empty })));
      return;
    }
    listBox.replaceChildren(...byLetter(domains).flatMap(([letter, items]) => [
      el('div', { class: 'letter', text: letter }),
      el('section', { class: 'card', style: '--sep-inset:58px' }, items.map((d) => {
        const picked = view.selected.has(d);
        return el('div', {
          class: 'row clickable',
          onclick: () => {
            if (!view.selecting) { location.hash = `site=${encodeURIComponent(d)}`; return; }
            if (picked) view.selected.delete(d); else view.selected.add(d);
            fillList();
            fillBar();
          },
        },
        view.selecting ? el('span', { class: `check${picked ? ' on' : ''}`, text: picked ? '✓' : '' }) : null,
        siteIcon(d),
        el('span', { class: 'grow usage-name', text: d }),
        view.selecting ? null : el('span', { class: 'chevron', text: '›' }));
      })),
    ]));
  }

  function fillBar() {
    if (view.selecting) {
      const n = view.selected.size;
      const verb = view.tab === 'allowed' ? 'Block' : 'Unblock';
      bar.replaceChildren(el('button', {
        class: `bar-action${view.tab === 'allowed' ? ' danger-bg' : ''}`,
        disabled: !n,
        text: n ? `${verb} ${n} Website${n === 1 ? '' : 's'}` : `Select websites to ${verb.toLowerCase()}`,
        onclick: async () => {
          const list = [...view.selected];
          const done = view.tab === 'allowed' ? (await blockSites(list), true) : await unblockSites(list);
          if (!done) return;
          view.selecting = false;
          view.selected.clear();
          rerender();
        },
      }));
      return;
    }
    const search = el('input', {
      class: 'bar-search', type: 'search', placeholder: 'Search Websites', value: view.query,
      'aria-label': 'Search websites',
      oninput: (e) => { view.query = e.target.value; fillList(); },
    });
    bar.replaceChildren(
      el('label', { class: 'bar-field' }, el('span', { class: 'muted', text: '⌕', 'aria-hidden': 'true' }), search),
      el('button', {
        class: 'bar-plus', 'aria-label': 'Block a website', title: 'Block a website', text: '+',
        onclick: async () => {
          const text = await askText({
            title: 'Block a Website',
            message: 'It will be blocked in normal and incognito windows, including its subdomains.',
            placeholder: 'example.com',
            okLabel: 'Block',
            validate: (v) => (parseSite(v) ? '' : 'Enter a website address, like example.com'),
          });
          if (text == null) return;
          await blockSites([parseSite(text)]);
          view.tab = 'blocked';
          rerender();
        },
      }));
  }

  fillList();
  fillBar();

  return [
    el('div', { class: 'top-row' },
      backLink,
      el('button', {
        class: 'pill-btn', text: view.selecting ? 'Done' : 'Select',
        onclick: () => { view.selecting = !view.selecting; view.selected.clear(); rerender(); },
      })),
    el('section', { class: 'card hero' },
      appsTile(true),
      el('h2', { text: 'Apps & Websites' }),
      el('p', { class: 'muted', text: 'Limit access to certain websites. Blocked sites can’t be opened in normal or incognito windows.' })),
    segmented([
      { value: 'allowed', label: 'Allowed' },
      { value: 'blocked', label: `Blocked${blocked.length ? ` (${blocked.length})` : ''}` },
    ], view.tab, (tab) => { view.tab = tab; view.selected.clear(); rerender(); }, 'wide big-seg'),
    listBox,
    el('div', { class: 'bar-spacer' }),
    bar,
  ];
}
