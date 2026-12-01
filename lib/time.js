// Time helpers.
// Everything here is a *pure function*: no chrome.* calls, no globals. That's
// what lets tests/time.test.js run these in plain Node.
//
// All timestamps are milliseconds since 1970 (what Date.now() returns).
// Days are identified by a local-calendar "day key" like "2026-12-01".
// (Keys sort correctly as plain strings, which storage pruning relies on.)

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

const pad = (n) => String(n).padStart(2, '0');

/** Local day key for a timestamp, e.g. 1764583200000 -> "2026-12-01". */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-12-01" -> Date at local midnight of that day. */
export function parseDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Move a day key by n days (n may be negative). Calendar-safe across DST. */
export function addDays(key, n) {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}

/** List of `len` consecutive day keys starting at `start`. */
export function dayRange(start, len) {
  return Array.from({ length: len }, (_, i) => addDays(start, i));
}

/**
 * Split the time span [start, end) into pieces that never cross an hour
 * boundary. This is how one long session (say 23:40 -> 00:20) is spread
 * correctly over two hours AND two days.
 * Returns [{ day: "2026-12-01", hour: 23, ms: 1200000 }, ...]
 */
export function splitByHour(start, end) {
  const out = [];
  let t = start;
  while (t < end) {
    const d = new Date(t);
    // Start of the next local hour. Using the Date constructor (instead of
    // adding 3600000) makes daylight-saving changes come out right.
    const nextHour = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
    const stop = Math.min(nextHour, end);
    out.push({ day: dayKey(t), hour: d.getHours(), ms: stop - t });
    t = stop;
  }
  return out;
}

/**
 * First day of the week that contains `key`.
 * firstDay: 0 = Sunday, 1 = Monday ... 6 = Saturday.
 */
export function weekStartKey(key, firstDay = 0) {
  const d = parseDayKey(key);
  const back = (d.getDay() - firstDay + 7) % 7;
  d.setDate(d.getDate() - back);
  return dayKey(d.getTime());
}

/** Which weekday a locale starts its week on (0 = Sunday). Falls back to Sunday. */
export function localeFirstDay(locale) {
  try {
    const loc = new Intl.Locale(locale);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    if (info && info.firstDay) return info.firstDay % 7; // Intl uses 1 = Mon ... 7 = Sun
  } catch {
    // Unknown locale string: use the default below.
  }
  return 0;
}

/** Apple-style duration text: "45s", "12m", "3h", "3h 42m". */
export function formatDuration(ms) {
  if (!ms || ms < 1000) return '0m';
  if (ms < MINUTE_MS) return `${Math.floor(ms / 1000)}s`;
  const totalMin = Math.floor(ms / MINUTE_MS);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Short label for chart axes: "0", "30m", "2h". */
export function formatAxis(ms) {
  if (!ms) return '0';
  if (ms >= HOUR_MS) return `${+(ms / HOUR_MS).toFixed(1)}h`;
  return `${Math.round(ms / MINUTE_MS)}m`;
}
