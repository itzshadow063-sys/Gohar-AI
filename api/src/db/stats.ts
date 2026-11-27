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
  | 'rate_limited'
  | 'error'
  | 'image_saved'
  | 'image_new'
  | 'document_saved'
  | 'document_new';

export const FREE_STEPS: Step[] = ['smalltalk', 'page_question', 'memory', 'not_in_book', 'blocked', 'image_saved', 'document_saved'];

export async function logStep(db: D1Database, step: Step, now = Date.now()): Promise<void> {
  await db
    .prepare('INSERT INTO step_stats (day, step, count) VALUES (?1, ?2, 1) ON CONFLICT(day, step) DO UPDATE SET count = count + 1')
    .bind(pkDay(now), step)
    .run();
}
