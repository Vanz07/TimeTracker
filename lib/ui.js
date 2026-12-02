// Small helpers shared by the popup, dashboard and settings pages.
// (Not used by the background worker: these need a real page with a DOM.)

import { categoryInfo } from './categories.js';
import { LOCAL_FILES } from './domain.js';

/**
 * Create an element in one line:
 *   el('div', { class: 'row', onclick: fn }, child1, 'some text')
 * Keys starting with "on" become event listeners; `text` sets textContent.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'style') node.style.cssText = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

/**
 * Site icon from Chrome's own favicon cache (needs the "favicon" permission).
 * No network request, so it works offline and doesn't leak what you browse.
 */
export function siteIcon(domain, size = 32) {
  if (domain === LOCAL_FILES) return el('div', { class: 'cat-icon', text: '📄' });
  const src = chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent('https://' + domain)}&size=${size}`);
  return el('img', { class: 'site-icon', src, alt: '', loading: 'lazy' });
}

export function categoryIcon(catId) {
  return el('div', { class: 'cat-icon', text: categoryInfo(catId).icon });
}

/** iOS-style segmented control. options: [{ value, label }] */
export function segmented(options, current, onChange, extraClass = '') {
  return el('div', { class: `seg ${extraClass}`, role: 'group' },
    options.map((o) => el('button', {
      type: 'button',
      'aria-pressed': String(o.value === current),
      onclick: () => o.value !== current && onChange(o.value),
      text: o.label,
    })));
}

/** Chart colours: top 3 categories, then "everything else". Defined in base.css
 *  as CSS variables, so they switch automatically between light and dark mode. */
export const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];

/** Ask the background worker to save the current session before we read. */
export async function flush() {
  try {
    await chrome.runtime.sendMessage({ type: 'flush' });
  } catch {
    // Worker not ready yet: we'll just show data up to the last checkpoint.
  }
}

/** Warning shown while "Allow in Incognito" is switched off. */
export async function incognitoBanner() {
  const allowed = await chrome.extension.isAllowedIncognitoAccess();
  if (allowed) return null;
  return el('div', { class: 'banner' },
    el('div', { text: '🕶️', style: 'font-size:20px' }),
    el('div', {},
      el('strong', { text: 'Incognito isn’t being tracked' }),
      'Chrome only lets extensions see incognito windows if you allow it. ',
      el('button', {
        class: 'link',
        text: 'Open extension settings',
        onclick: () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }),
      }),
      ' and turn on “Allow in Incognito”.'));
}

/**
 * Blocking needs the "declarativeNetRequest" permission. Chrome only reads new
 * permissions when the extension is reloaded, so after an update that added
 * blocking, sites stay reachable until you press Reload in chrome://extensions.
 */
export function blockingBanner() {
  if (chrome.declarativeNetRequest) return null;
  return el('div', { class: 'banner' },
    el('div', { text: '⚠️', style: 'font-size:20px' }),
    el('div', {},
      el('strong', { text: 'Blocking is off until you reload the extension' }),
      'Chrome hasn’t loaded the blocking permission yet. ',
      el('button', {
        class: 'link',
        text: 'Open extension settings',
        onclick: () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }),
      }),
      ' and click the reload ↻ button on Screen Time.'));
}

export async function openPage(path) {
  const url = chrome.runtime.getURL(path);
  try {
    await chrome.tabs.create({ url });
  } catch {
    await chrome.windows.create({ url }); // e.g. opened from an incognito window
  }
}
