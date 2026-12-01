// Turns a tab URL into the "site" name we track, e.g.
//   https://www.youtube.com/watch?v=abc  ->  "youtube.com"
//   https://m.facebook.com/              ->  "facebook.com"
//   https://mail.google.com/mail/u/0     ->  "mail.google.com"  (kept: Gmail != Google Search)
//   chrome://settings, the New Tab page   ->  null  (not counted)

export const LOCAL_FILES = 'Local files';

// Only real websites (and local files) are counted. Browser pages
// (chrome://, extension pages, about:blank, the New Tab page...) are not.
const COUNTED = new Set(['http:', 'https:', 'file:']);

// Leading labels that are just "versions" of the same site.
const NOISE_PREFIX = /^(www\d*|m|mobile)\./;

export function domainFromUrl(url) {
  if (!url) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null; // not a valid URL
  }
  if (!COUNTED.has(u.protocol)) return null;
  if (u.protocol === 'file:') return LOCAL_FILES;

  let host = u.hostname.toLowerCase().replace(/\.$/, ''); // "example.com." -> "example.com"
  if (!host) return null;

  const stripped = host.replace(NOISE_PREFIX, '');
  // Only strip "www."/"m." when something site-like is left ("m.co" stays as is).
  if (stripped.includes('.')) host = stripped;
  return host;
}
