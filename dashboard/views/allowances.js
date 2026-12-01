// "Time Allowances" and its "Manage Categories" picker.

import { el, siteIcon, categoryIcon } from '../../lib/ui.js';
import { CATEGORIES, categoryInfo } from '../../lib/categories.js';
import { domainFromUrl } from '../../lib/domain.js';
import { stepUp, stepDown, formatAllowance, DEFAULT_ALLOWANCE, OTHERS } from '../../lib/limits.js';
import { formatDuration } from '../../lib/time.js';
import { allowanceTile, othersTile, stepper, setAllowance, seenDomains } from '../limits-ui.js';

const view = { editing: false, query: '' };

function usedText(ms) {
  return ms ? ` · ${formatDuration(ms)} used today` : '';
}

function allowanceRow({ icon, name, kind, id, ms, used, rerender }) {
  const right = view.editing && kind !== 'others'
    ? el('button', {
      class: 'remove-btn', 'aria-label': `Remove ${name}`, text: 'Remove',
      onclick: async () => { if (await setAllowance(kind, id, null)) rerender(); },
    })
    : stepper({
      label: `Allowance for ${name}`,
      // Sites and categories stop at 8 hr; only All Others can be "Unlimited".
      plusDisabled: kind === 'others' ? ms == null : stepUp(ms) == null,
      minusDisabled: ms != null && stepDown(ms) === ms,
      onMinus: async () => { if (await setAllowance(kind, id, stepDown(ms))) rerender(); },
      onPlus: async () => { if (await setAllowance(kind, id, stepUp(ms))) rerender(); },
    });
  return el('div', { class: 'row allowance-row' },
    icon,
    el('div', { class: 'grow' },
      el('div', { class: 'usage-name', text: name }),
      el('div', { class: 'small muted', text: formatAllowance(ms) + usedText(used) })),
    right);
}

export function allowancesView({ limits, usage, rerender, backLink }) {
  const cats = CATEGORIES.filter((c) => limits.cats[c.id] != null);
  const sites = Object.keys(limits.sites).filter((s) => limits.sites[s] != null).sort();

  // Up to three little icons next to "Manage Categories", like on iPhone.
  const stack = [
    ...cats.map((c) => categoryIcon(c.id)),
    ...sites.map((s) => siteIcon(s)),
  ].slice(0, 3);

  const rows = [
    ...cats.map((c) => allowanceRow({
      icon: categoryIcon(c.id), name: c.name, kind: 'cat', id: c.id,
      ms: limits.cats[c.id], used: usage[`cat:${c.id}`], rerender,
    })),
    ...sites.map((s) => allowanceRow({
      icon: siteIcon(s), name: s, kind: 'site', id: s,
      ms: limits.sites[s], used: usage[`site:${s}`], rerender,
    })),
    allowanceRow({
      icon: othersTile(), name: 'All Others', kind: 'others', id: OTHERS,
      ms: limits.others, used: limits.others != null ? usage[OTHERS] : 0, rerender,
    }),
  ];

  return [
    el('div', { class: 'top-row' }, backLink),
    el('section', { class: 'card hero' },
      allowanceTile(true),
      el('h2', { text: 'Time Allowances' }),
      el('p', { class: 'muted', text: 'Set how long you can use categories of websites, or single websites, each day.' }),
      el('div', { class: 'row clickable hero-row', onclick: () => { location.hash = 'allowances/manage'; } },
        el('span', { class: 'grow', text: 'Manage Categories' }),
        el('span', { class: 'icon-stack' }, stack),
        el('span', { class: 'chevron', text: '›' }))),
    el('div', { class: 'section-title' },
      el('span', { text: 'Time Allowances' }),
      cats.length || sites.length
        ? el('button', { class: 'link', text: view.editing ? 'Done' : 'Edit', onclick: () => { view.editing = !view.editing; rerender(); } })
        : null),
    el('section', { class: 'card', style: '--sep-inset:58px' }, rows),
    el('p', { class: 'footnote', text: 'A website uses its own allowance first, then its category’s, then All Others. Sites and categories set to Unlimited can be used any time. Allowances reset at midnight.' }),
  ];
}

// ---------------------------------------------------------------------------
// Manage Categories: tick the categories and websites that get an allowance.

export async function manageView({ limits, rerender, backLink }) {
  const seen = await seenDomains();
  const listBox = el('section', { class: 'card', style: '--sep-inset:58px' });

  const toggle = async (kind, id, on) => {
    if (await setAllowance(kind, id, on ? null : DEFAULT_ALLOWANCE)) rerender();
  };

  const checkRow = (icon, name, on, onclick) => el('div', { class: 'row clickable', onclick },
    icon,
    el('span', { class: 'grow usage-name', text: name }),
    el('span', { class: `tick${on ? ' on' : ''}`, text: on ? '✓' : '' }));

  function fillSites() {
    const q = view.query.trim().toLowerCase();
    let domains = seen.map(([d]) => d);
    // Sites with an allowance always show, even if not visited lately.
    for (const s of Object.keys(limits.sites)) if (!domains.includes(s)) domains.unshift(s);
    domains = q ? domains.filter((d) => d.includes(q)) : domains.slice(0, 25);

    const rows = domains.map((d) => {
      const on = limits.sites[d] != null;
      return checkRow(siteIcon(d), d, on, () => toggle('site', d, on));
    });
    // Typed a site you've never visited? Offer to add it.
    const typed = q && domainFromUrl(`https://${q}`);
    if (typed && /\./.test(typed) && !domains.includes(typed)) {
      rows.push(el('div', { class: 'row clickable', onclick: () => toggle('site', typed, false) },
        el('div', { class: 'tile grey', text: '+' }),
        el('span', { class: 'grow link', text: `Add allowance for “${typed}”` })));
    }
    listBox.replaceChildren(...(rows.length ? rows : [el('div', { class: 'row muted', text: 'No websites yet.' })]));
  }
  fillSites();

  return [
    el('div', { class: 'top-row' }, backLink),
    el('h1', { class: 'page-title', text: 'Manage Categories' }),
    el('p', { class: 'muted', text: 'Ticked items get a daily allowance (1 hr to start). Change it with − and + on the Time Allowances page.' }),
    el('div', { class: 'section-title' }, el('span', { text: 'Categories' })),
    el('section', { class: 'card', style: '--sep-inset:58px' },
      CATEGORIES.map((c) => {
        const on = limits.cats[c.id] != null;
        return checkRow(categoryIcon(c.id), categoryInfo(c.id).name, on, () => toggle('cat', c.id, on));
      })),
    el('div', { class: 'section-title' }, el('span', { text: 'Websites' })),
    el('input', {
      class: 'search', type: 'search', placeholder: 'Search or type a website', value: view.query,
      'aria-label': 'Search websites',
      oninput: (e) => { view.query = e.target.value; fillSites(); },
    }),
    listBox,
  ];
}
