/** Pakistan time is UTC+5 all year (no daylight saving). Limits reset at midnight in Pakistan. */
export function pkDay(now = Date.now()): string {
  return new Date(now + 5 * 3600_000).toISOString().slice(0, 10);
}

/** Seconds until the next Pakistan midnight. */
export function secondsToPkMidnight(now = Date.now()): number {
  const pk = now + 5 * 3600_000;
  const next = Math.floor(pk / 86_400_000 + 1) * 86_400_000;
  return Math.ceil((next - pk) / 1000);
}
