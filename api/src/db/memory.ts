import type { Lang } from '../env';
import { normalize } from '../text/normalize';
import { numbersSignature } from '../text/numbers';
import { closest, cosine, fingerprint, fingerprintWords, quantize, readFingerprint, unpack } from '../vectors';

/**
 * Shared answer memory. Every answer the model writes for a self-contained
 * question is saved once and reused for everyone using the same book.
 *
 *  - only the same book, same language, same model and same book text version
 *  - numbers in the question must match exactly
 *  - reported or removed answers are never reused
 *  - only question and answer text are stored (no device id)
 */

export interface SavedAnswer {
  id: number;
  answer: string;
  question: string;
  kind: 'exercise' | 'chat';
  score: number;
}

export interface MemoryKey {
  bookId: string;
  lang: Lang;
  model: string;
  textVersion: number;
}

const USABLE = "status IN ('live','approved')";
const MAX_CANDIDATES = 3000;
/** Saved answers that get the full (exact) comparison after the fingerprint short list. */
const SHORTLIST = 10;

/**
 * Saved-answer fingerprints are kept in memory for 2 minutes per book, language and
 * number pattern, so a busy book does not read thousands of rows for every
 * question. Whether an answer is still usable (not reported or removed) is
 * always checked in the database before it is shown.
 */
const VEC_TTL_MS = 120_000;
const VEC_CACHE_MAX = 300;
interface Prints {
  ids: Int32Array;
  words: number;
  prints: Uint32Array;
}
const vecCache = new Map<string, { at: number; rows: Prints }>();

function vecKey(key: MemoryKey, sig: string): string {
  return [key.bookId, key.lang, key.model, key.textVersion, sig].join('|');
}

function forgetBook(bookId: string): void {
  for (const k of vecCache.keys()) if (k.startsWith(`${bookId}|`)) vecCache.delete(k);
}

export function clearMemoryCache(): void {
  vecCache.clear();
}

async function candidates(db: D1Database, key: MemoryKey, sig: string, now: number): Promise<Prints> {
  const k = vecKey(key, sig);
  const hit = vecCache.get(k);
  if (hit && now - hit.at < VEC_TTL_MS) return hit.rows;
  const { results } = await db
    .prepare(
      `SELECT id, bits FROM answers
       WHERE book_id = ?1 AND lang = ?2 AND numbers_sig = ?3 AND ${USABLE} AND bits IS NOT NULL
         AND book_text_version = ?4 AND (kind = 'exercise' OR model = ?5)
       ORDER BY hits DESC LIMIT ${MAX_CANDIDATES}`,
    )
    .bind(key.bookId, key.lang, sig, key.textVersion, key.model)
    .all<{ id: number; bits: string }>();
  const words = results.length ? results[0]!.bits.length / 8 : 0;
  const ok = results.filter((r) => r.bits.length === words * 8);
  const prints = new Uint32Array(ok.length * words);
  ok.forEach((r, i) => readFingerprint(r.bits, prints, i * words, words));
  const rows: Prints = { ids: Int32Array.from(ok.map((r) => r.id)), words, prints };
  if (vecCache.size >= VEC_CACHE_MAX) {
    const oldest = [...vecCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) vecCache.delete(oldest[0]);
  }
  vecCache.set(k, { at: now, rows });
  return rows;
}

export function questionNorm(q: string): string {
  return normalize(q).replace(/\s+/g, ' ').trim();
}

/** Exact text first (free), then meaning (needs the question's embedding). */
export async function findSaved(
  db: D1Database,
  key: MemoryKey,
  question: string,
  queryVec: Float32Array | null,
  threshold: number,
): Promise<SavedAnswer | null> {
  const norm = questionNorm(question);
  const sig = numbersSignature(question);

  const exact = await db
    .prepare(
      `SELECT id, answer, question, kind FROM answers
       WHERE book_id = ?1 AND lang = ?2 AND question_norm = ?3 AND numbers_sig = ?4 AND ${USABLE}
         AND book_text_version = ?5 AND (kind = 'exercise' OR model = ?6)
       ORDER BY kind = 'exercise' DESC, hits DESC LIMIT 1`,
    )
    .bind(key.bookId, key.lang, norm, sig, key.textVersion, key.model)
    .first<{ id: number; answer: string; question: string; kind: 'exercise' | 'chat' }>();
  if (exact) return { ...exact, score: 1 };

  if (!queryVec) return null;
  const c = await candidates(db, key, sig, Date.now());
  if (!c.ids.length || c.words !== Math.ceil(queryVec.length / 32)) return null;
  const short = closest(fingerprintWords(queryVec), c.prints, c.ids.length, SHORTLIST).map((i) => c.ids[i]!);
  // Exact comparison for the short list, and a check that each is still usable (not reported or removed).
  const { results: rows } = await db
    .prepare(`SELECT id, answer, question, kind, embedding FROM answers WHERE id IN (${short.map(() => '?').join(',')}) AND ${USABLE} AND embedding IS NOT NULL`)
    .bind(...short)
    .all<{ id: number; answer: string; question: string; kind: 'exercise' | 'chat'; embedding: ArrayBuffer | number[] }>();
  let best: SavedAnswer | null = null;
  for (const r of rows) {
    const score = cosine(queryVec, unpack(r.embedding));
    if (score >= threshold && (!best || score > best.score)) best = { id: r.id, answer: r.answer, question: r.question, kind: r.kind, score };
  }
  return best;
}

export async function recordHit(db: D1Database, id: number, now = Date.now()): Promise<void> {
  await db.prepare('UPDATE answers SET hits = hits + 1, last_hit_at = ? WHERE id = ?').bind(now, id).run();
}

export async function saveChatAnswer(
  db: D1Database,
  key: MemoryKey,
  question: string,
  answer: string,
  queryVec: Float32Array | null,
  now = Date.now(),
): Promise<number | null> {
  const row = await db
    .prepare(
      `INSERT INTO answers (book_id, lang, kind, question, question_norm, numbers_sig, embedding, answer, model, book_text_version, created_at, bits)
       VALUES (?1, ?2, 'chat', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
       ON CONFLICT DO NOTHING
       RETURNING id`,
    )
    .bind(
      key.bookId,
      key.lang,
      question.slice(0, 1000),
      questionNorm(question),
      numbersSignature(question),
      queryVec ? quantize(queryVec) : null,
      answer,
      key.model,
      key.textVersion,
      now,
      queryVec ? fingerprint(queryVec) : null,
    )
    .first<{ id: number }>();
  if (row?.id) vecCache.delete(vecKey(key, numbersSignature(question)));
  return row?.id ?? null;
}

export interface ExerciseAnswer {
  id: number;
  answer: string;
  question: string;
  lang: string;
}

/** Saved answer for a numbered book question, preferring the asked language. */
export async function findExercise(
  db: D1Database,
  bookId: string,
  textVersion: number,
  page: number,
  qno: string,
  langs: Lang[],
): Promise<ExerciseAnswer | null> {
  const { results } = await db
    .prepare(
      `SELECT id, answer, question, lang FROM answers
       WHERE book_id = ? AND kind = 'exercise' AND printed_page = ? AND question_no = ? AND book_text_version = ? AND ${USABLE}`,
    )
    .bind(bookId, page, qno, textVersion)
    .all<ExerciseAnswer>();
  for (const l of langs) {
    const hit = results.find((r) => r.lang === l);
    if (hit) return hit;
  }
  return null;
}

export async function saveExerciseAnswer(
  db: D1Database,
  p: {
    bookId: string;
    lang: Lang;
    page: number;
    qno: string;
    question: string;
    answer: string;
    model: string;
    textVersion: number;
    vec: Float32Array | null;
  },
  now = Date.now(),
): Promise<number | null> {
  // Replace an older answer for the same question and language.
  await db
    .prepare(
      `UPDATE answers SET status = 'removed' WHERE book_id = ? AND kind = 'exercise' AND printed_page = ? AND question_no = ? AND lang = ? AND status IN ('live','approved')`,
    )
    .bind(p.bookId, p.page, p.qno, p.lang)
    .run();
  const row = await db
    .prepare(
      `INSERT INTO answers (book_id, lang, kind, question, question_norm, numbers_sig, embedding, answer, printed_page, question_no, model, book_text_version, created_at, bits)
       VALUES (?1, ?2, 'exercise', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13) RETURNING id`,
    )
    .bind(
      p.bookId,
      p.lang,
      p.question,
      questionNorm(p.question),
      numbersSignature(p.question),
      p.vec ? quantize(p.vec) : null,
      p.answer,
      p.page,
      p.qno,
      p.model,
      p.textVersion,
      now,
      p.vec ? fingerprint(p.vec) : null,
    )
    .first<{ id: number }>();
  forgetBook(p.bookId);
  return row?.id ?? null;
}

/** A reported answer leaves the shared memory until the owner reviews it. */
export async function markReported(db: D1Database, answerId: number): Promise<boolean> {
  const r = await db.prepare("UPDATE answers SET status = 'reported' WHERE id = ? AND status = 'live'").bind(answerId).run();
  return r.meta.changes === 1;
}

/** Owner review: approve (back in memory, protected from new reports), remove, or edit. */
export async function reviewAnswer(
  db: D1Database,
  id: number,
  action: 'approve' | 'remove' | 'restore',
  newAnswer?: string,
): Promise<boolean> {
  const status = action === 'approve' ? 'approved' : action === 'remove' ? 'removed' : 'live';
  const r = newAnswer
    ? await db.prepare('UPDATE answers SET status = ?, answer = ? WHERE id = ?').bind(status, newAnswer, id).run()
    : await db.prepare('UPDATE answers SET status = ? WHERE id = ?').bind(status, id).run();
  return r.meta.changes === 1;
}

/** Remove a book's shared chat answers (e.g. after the book text or the model changed). */
export async function clearBookMemory(db: D1Database, bookId: string, includeExercise = false): Promise<number> {
  const r = await db
    .prepare(`DELETE FROM answers WHERE book_id = ? ${includeExercise ? '' : "AND kind = 'chat'"}`)
    .bind(bookId)
    .run();
  forgetBook(bookId);
  return r.meta.changes;
}
