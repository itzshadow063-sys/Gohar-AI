import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { HARD_MAX_DAILY_USD } from '../src/config';
import { hit, peek, refund } from '../src/db/rate';
import { capReached, chatCostUsd, EMBED_HEADROOM_USD, imageCostUsd, reserve, settle, spentToday } from '../src/db/spend';
import { pkDay, secondsToPkMidnight } from '../src/time';

const db = () => env.DB;
const NOW = Date.UTC(2026, 10, 28, 10, 0, 0); // 28 Nov 2026, 15:00 in Pakistan

describe('spending cap', () => {
  it('prices calls from the price list', () => {
    const prices = { m: { in: 0.051, out: 0.335 } };
    expect(chatCostUsd(prices, 'm', 1_000_000, 0)).toBeCloseTo(0.051);
    expect(chatCostUsd(prices, 'm', 1000, 500)).toBeCloseTo(0.000051 + 0.0001675, 9);
    expect(chatCostUsd({}, 'unknown', 1000, 1000)).toBeGreaterThan(0.001); // unknown model counts as expensive
    expect(imageCostUsd({ f: { tile: 0.000053, step: 0.00011 } }, 'f', 1024, 1024, 4)).toBeCloseTo(4 * 0.000053 + 4 * 0.00011, 9);
  });

  it('reserves while under the cap and refuses above it', async () => {
    expect(await reserve(db(), 1, 0.6, NOW)).toBe(true);
    expect(await reserve(db(), 1, 0.3, NOW)).toBe(true);
    expect(await reserve(db(), 1, 0.2, NOW)).toBe(false); // 0.9 + 0.2 > 1
    expect(await spentToday(db(), NOW)).toBeCloseTo(0.9);
    expect(await reserve(db(), 1, 0.1, NOW)).toBe(true); // exactly 1.0 is allowed
    expect(await reserve(db(), 1, 0.000001, NOW)).toBe(false);
    expect(await capReached(db(), 1, NOW)).toBe(true);
  });

  it('gives back unused money after a call', async () => {
    const t = NOW + 86_400_000; // next day
    expect(await reserve(db(), 1, 0.5, t)).toBe(true);
    await settle(db(), 0.5, 0.1, t);
    expect(await spentToday(db(), t)).toBeCloseTo(0.1);
    await settle(db(), 0.1, 0.25, t); // cost more than reserved: added
    expect(await spentToday(db(), t)).toBeCloseTo(0.25);
  });

  it('never goes above the cap when many calls arrive at once', async () => {
    const t = NOW + 2 * 86_400_000;
    const results = await Promise.all(Array.from({ length: 40 }, () => reserve(db(), 0.1, 0.004, t)));
    const accepted = results.filter(Boolean).length;
    expect(accepted).toBe(25); // 25 x 0.004 = 0.1
    expect(await spentToday(db(), t)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('cannot be raised above $2.95 a day, whatever the setting says', async () => {
    const t = NOW + 3 * 86_400_000;
    expect(await reserve(db(), 50, 2.9, t)).toBe(true);
    expect(await reserve(db(), 50, 0.1, t)).toBe(false);
    expect(await spentToday(db(), t)).toBeLessThanOrEqual(HARD_MAX_DAILY_USD);
  });

  it('keeps a tiny extra room only for embeddings', async () => {
    const t = NOW + 4 * 86_400_000;
    expect(await reserve(db(), 1, 1, t)).toBe(true);
    expect(await reserve(db(), 1, 0.00001, t)).toBe(false);
    expect(await reserve(db(), 1, 0.00001, t, EMBED_HEADROOM_USD)).toBe(true);
    expect(await reserve(db(), 1, 0.06, t, 10)).toBe(false); // headroom itself is capped at $0.05
  });

  it('a whole month stays under $100 including the $5 plan', () => {
    expect((HARD_MAX_DAILY_USD + EMBED_HEADROOM_USD) * 31 + 5).toBeLessThan(100);
  });

  it('days follow Pakistan time', () => {
    expect(pkDay(Date.UTC(2026, 10, 28, 18, 59))).toBe('2026-11-28');
    expect(pkDay(Date.UTC(2026, 10, 28, 19, 0))).toBe('2026-11-29');
    expect(secondsToPkMidnight(Date.UTC(2026, 10, 28, 18, 0))).toBe(3600);
  });
});

describe('rate limits', () => {
  it('allows up to the limit in a window', async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await hit(db(), 'k1', 60, 3, NOW)).ok);
    expect(results).toEqual([true, true, true, false, false]);
  });

  it('starts fresh in the next window', async () => {
    for (let i = 0; i < 3; i++) await hit(db(), 'k2', 60, 3, NOW);
    expect((await hit(db(), 'k2', 60, 3, NOW)).ok).toBe(false);
    expect((await hit(db(), 'k2', 60, 3, NOW + 60_000)).ok).toBe(true);
  });

  it('keeps devices apart', async () => {
    for (let i = 0; i < 3; i++) await hit(db(), 'devA', 60, 3, NOW);
    expect((await hit(db(), 'devA', 60, 3, NOW)).ok).toBe(false);
    expect((await hit(db(), 'devB', 60, 3, NOW)).ok).toBe(true);
  });

  it('can give a use back', async () => {
    await hit(db(), 'k3', 86_400, 2, NOW);
    await hit(db(), 'k3', 86_400, 2, NOW);
    await refund(db(), 'k3', 86_400, NOW);
    expect(await peek(db(), 'k3', 86_400, NOW)).toBe(1);
    expect((await hit(db(), 'k3', 86_400, 2, NOW)).ok).toBe(true);
  });

  it('says when to try again', async () => {
    const r = await hit(db(), 'k4', 60, 0, NOW + 15_000);
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBe(45);
  });
});
