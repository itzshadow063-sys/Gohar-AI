import { pkDay } from '../time';

/**
 * Which step answered each message. The owner sees these counts to know how
 * much the free steps save.
 */
export type Step =
  | 'smalltalk'
  | 'page_question'
  | 'memory'
  | 'not_in_book'
  | 'blocked'
  | 'model'
  | 'model_followup'
  | 'limit_reached'
  /** Cloudflare refused: free daily amount and prepaid AI credits used up. */
  | 'no_credit'
  | 'rate_limited'
  | 'error'
  | 'voice';

export const FREE_STEPS: Step[] = ['smalltalk', 'page_question', 'memory', 'not_in_book', 'blocked'];

export async function logStep(db: D1Database, step: Step, now = Date.now()): Promise<void> {
  await db
    .prepare('INSERT INTO step_stats (day, step, count) VALUES (?1, ?2, 1) ON CONFLICT(day, step) DO UPDATE SET count = count + 1')
    .bind(pkDay(now), step)
    .run();
}
