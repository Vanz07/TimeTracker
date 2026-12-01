// The one subtle rule of the tracker, kept pure so it can be tested.
//
// The background worker gets a "tick" alarm every minute. Alarms do not fire
// while the computer is asleep, so if the last sign of life was long ago, the
// machine was probably suspended with Chrome still "focused". In that case we
// only count up to one tick past the last sign of life, not the whole gap.

export const TICK_MS = 60_000;
export const MAX_GAP_MS = 3 * TICK_MS;

/**
 * @param start     when the current session started (ms)
 * @param now       current time (ms)
 * @param lastSeen  last time the worker ran for any reason (ms)
 * @returns the time up to which the session should be counted
 */
export function effectiveEnd(start, now, lastSeen) {
  const ref = Math.max(start, lastSeen || 0);
  if (now - ref > MAX_GAP_MS) return Math.min(now, ref + TICK_MS);
  return Math.max(start, now);
}
