import type { Prices } from '../config';
import { HARD_MAX_DAILY_USD } from '../config';
import { pkDay } from '../time';

/**
 * Hard daily spending cap. Before every paid AI call we RESERVE the most the
 * call could cost. The reservation only succeeds if it still fits under the cap,
 * in one atomic database update, so many calls at once can never push the day
 * over the limit. After the call we hand back what was not used.
 *
 * Money is counted in micro-dollars (1 USD = 1,000,000).
 */

export const MICRO = 1_000_000;

export function toMicro(usd: number): number {
  return Math.ceil(usd * MICRO);
}

export function chatCostUsd(prices: Prices, model: string, inTokens: number, outTokens: number): number {
  const p = prices[model] ?? { in: 1, out: 1 }; // unknown model: assume expensive
  return (inTokens * (p.in ?? 1) + outTokens * (p.out ?? 1)) / 1_000_000;
}

export function embedCostUsd(prices: Prices, model: string, tokens: number): number {
  const p = prices[model] ?? { in: 1 };
  return (tokens * (p.in ?? 1)) / 1_000_000;
}

export function imageCostUsd(prices: Prices, model: string, width: number, height: number, steps: number): number {
  const p = prices[model] ?? { tile: 0.01, step: 0.01 };
  const tiles = Math.ceil(width / 512) * Math.ceil(height / 512);
  return tiles * (p.tile ?? 0.01) + steps * (p.step ?? 0.01);
}

/**
 * Small extra room used ONLY for embeddings (about $0.000001 each), so that
 * saved answers can still be found by meaning after the cap is reached.
 * Worst case month: (2.95 + 0.05) x 31 + $5 plan = $98.
 */
export const EMBED_HEADROOM_USD = 0.05;

/**
 * Work made once in advance (answers, documents, pictures, search data) is paid
 * from a separate ONE-TIME budget that the owner approves and sets
 * (config one_time_budget_usd, default 0). It never uses the students' daily budget.
 */
export const ONE_TIME = 'one-time';
export const HARD_MAX_ONE_TIME_USD = 50;

export interface Ledger {
  key: string;
  capUsd: number;
}

function ledgerCap(ledger: Ledger | undefined, capUsd: number, headroomUsd: number): number {
  if (ledger) return toMicro(Math.min(ledger.capUsd, HARD_MAX_ONE_TIME_USD));
  return toMicro(Math.min(capUsd, HARD_MAX_DAILY_USD) + Math.min(Math.max(headroomUsd, 0), EMBED_HEADROOM_USD));
}

export async function reserve(db: D1Database, capUsd: number, usd: number, now = Date.now(), headroomUsd = 0, ledger?: Ledger): Promise<boolean> {
  const day = ledger?.key ?? pkDay(now);
  const cap = ledgerCap(ledger, capUsd, headroomUsd);
  const amount = toMicro(usd);
  if (amount <= 0) return true;
  const [, upd] = await db.batch([
    db.prepare('INSERT INTO spend_daily (day, micro_usd, calls) VALUES (?1, 0, 0) ON CONFLICT(day) DO NOTHING').bind(day),
    db
      .prepare('UPDATE spend_daily SET micro_usd = micro_usd + ?1, calls = calls + 1 WHERE day = ?2 AND micro_usd + ?1 <= ?3')
      .bind(amount, day, cap),
  ]);
  return (upd?.meta.changes ?? 0) === 1;
}

/**
 * After a call: give back the unused part of a reservation
 * (reserved - actual). If the call cost more than reserved, the difference is
 * added (this can only happen when a provider reports more tokens than allowed).
 */
export async function settle(db: D1Database, reservedUsd: number, actualUsd: number, now = Date.now(), ledger?: Ledger): Promise<void> {
  const delta = toMicro(actualUsd) - toMicro(reservedUsd);
  if (delta === 0) return;
  await db
    .prepare('UPDATE spend_daily SET micro_usd = MAX(0, micro_usd + ?1) WHERE day = ?2')
    .bind(delta, ledger?.key ?? pkDay(now))
    .run();
}

export async function oneTimeSpent(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT micro_usd FROM spend_daily WHERE day = ?').bind(ONE_TIME).first<{ micro_usd: number }>();
  return (row?.micro_usd ?? 0) / MICRO;
}

export async function spentToday(db: D1Database, now = Date.now()): Promise<number> {
  const row = await db.prepare('SELECT micro_usd FROM spend_daily WHERE day = ?').bind(pkDay(now)).first<{ micro_usd: number }>();
  return (row?.micro_usd ?? 0) / MICRO;
}

export async function capReached(db: D1Database, capUsd: number, now = Date.now()): Promise<boolean> {
  return (await spentToday(db, now)) >= Math.min(capUsd, HARD_MAX_DAILY_USD) - 0.001;
}
