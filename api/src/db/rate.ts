/**
 * Simple fixed-window counters in D1.
 * key: e.g. 'chat-min:<device>' ; window: start of the window in seconds.
 */

export interface RateResult {
  ok: boolean;
  count: number;
  limit: number;
  retryAfter: number;
}

export async function hit(
  db: D1Database,
  key: string,
  windowSec: number,
  limit: number,
  now = Date.now(),
  amount = 1,
): Promise<RateResult> {
  const nowSec = Math.floor(now / 1000);
  const win = nowSec - (nowSec % windowSec);
  const row = await db
    .prepare(
      'INSERT INTO rate (key, win, count) VALUES (?1, ?2, ?3) ON CONFLICT(key, win) DO UPDATE SET count = count + ?3 RETURNING count',
    )
    .bind(key, win, amount)
    .first<{ count: number }>();
  const count = row?.count ?? amount;
  return { ok: count <= limit, count, limit, retryAfter: win + windowSec - nowSec };
}

/** Read a counter without changing it. */
export async function peek(db: D1Database, key: string, windowSec: number, now = Date.now()): Promise<number> {
  const nowSec = Math.floor(now / 1000);
  const win = nowSec - (nowSec % windowSec);
  const row = await db.prepare('SELECT count FROM rate WHERE key = ? AND win = ?').bind(key, win).first<{ count: number }>();
  return row?.count ?? 0;
}

/** Give back one use, e.g. when a picture failed to generate. */
export async function refund(db: D1Database, key: string, windowSec: number, now = Date.now()): Promise<void> {
  const nowSec = Math.floor(now / 1000);
  const win = nowSec - (nowSec % windowSec);
  await db.prepare('UPDATE rate SET count = MAX(0, count - 1) WHERE key = ? AND win = ?').bind(key, win).run();
}

/** Daily windows follow Pakistan midnight. */
export function pkDayWindow(now = Date.now()): { now: number; windowSec: number } {
  // Shift time so that the 86400-second window starts at Pakistan midnight.
  return { now: now + 5 * 3600_000, windowSec: 86_400 };
}

export async function cleanupRate(db: D1Database, now = Date.now()): Promise<void> {
  const cutoff = Math.floor(now / 1000) - 3 * 86_400;
  await db.prepare('DELETE FROM rate WHERE win < ?').bind(cutoff).run();
}
