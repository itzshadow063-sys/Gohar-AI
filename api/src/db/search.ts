import { normalize, words } from '../text/normalize';
import { closest, cosine, fingerprintWords, readFingerprint, unpack } from '../vectors';

/**
 * Search inside the selected book only. Uses the meaning (embedding) of each
 * passage, plus word search for a small boost. Vectors for a book are kept in
 * memory for a few minutes so most searches read nothing from the database
 * except the 3 winning passages.
 */

export type PassageSource = 'answers' | 'teacher' | 'text';

export interface Passage {
  id: number;
  page: number;
  chapter: number | null;
  text: string;
  score: number;
  /** 'answers' = the book's answer key, 'teacher' = teacher material, 'text' = lesson text. */
  source?: PassageSource;
}

/**
 * The book's own model answers are checked first, then teacher material, then the lesson text.
 * A passage only gets the boost when it already matches the question; the boost decides the
 * order between passages that match about as well.
 */
export const SOURCE_BOOST: Record<PassageSource, number> = { answers: 0.08, teacher: 0.03, text: 0 };
const SOURCE_RANK: Record<PassageSource, number> = { answers: 0, teacher: 1, text: 2 };

function asSource(s: unknown): PassageSource {
  return s === 'answers' || s === 'teacher' ? s : 'text';
}

/** Model answers first, then teacher material, then lesson text (stable within each group). */
export function sourceFirst<T extends { source?: PassageSource }>(ps: T[]): T[] {
  return ps
    .map((p, i) => ({ p, i }))
    .sort((a, b) => SOURCE_RANK[a.p.source ?? 'text'] - SOURCE_RANK[b.p.source ?? 'text'] || a.i - b.i)
    .map((x) => x.p);
}

/** One book's passage fingerprints, kept in memory for 10 minutes. */
interface BookPrints {
  at: number;
  ids: Int32Array;
  words: number; // 32-bit words per fingerprint
  prints: Uint32Array; // all fingerprints, one after another
}

const CACHE = new Map<string, BookPrints>();
const CACHE_MAX_BOOKS = 24;
const CACHE_TTL_MS = 10 * 60_000;
/** How many passages get the full (exact) comparison after the fingerprint short list. */
const SHORTLIST = 24;

async function bookPrints(db: D1Database, bookId: string, now = Date.now()): Promise<BookPrints> {
  const hit = CACHE.get(bookId);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit;
  const { results } = await db
    .prepare('SELECT id, bits FROM passages WHERE book_id = ? AND bits IS NOT NULL ORDER BY id')
    .bind(bookId)
    .all<{ id: number; bits: string }>();
  const words = results.length ? results[0]!.bits.length / 8 : 0;
  const rows = results.filter((r) => r.bits.length === words * 8);
  const prints = new Uint32Array(rows.length * words);
  rows.forEach((r, i) => readFingerprint(r.bits, prints, i * words, words));
  const bp: BookPrints = { at: now, ids: Int32Array.from(rows.map((r) => r.id)), words, prints };
  if (CACHE.size >= CACHE_MAX_BOOKS) {
    const oldest = [...CACHE.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) CACHE.delete(oldest[0]);
  }
  CACHE.set(bookId, bp);
  return bp;
}

export function clearSearchCache(bookId?: string): void {
  if (bookId) CACHE.delete(bookId);
  else CACHE.clear();
}

const FTS_STOP = new Set([
  'the', 'and', 'for', 'with', 'what', 'who', 'whom', 'how', 'why', 'when', 'where', 'which', 'are', 'was', 'were', 'this', 'that',
  'these', 'those', 'from', 'have', 'has', 'had', 'does', 'did', 'you', 'your', 'can', 'will', 'would', 'should', 'about', 'into',
  'explain', 'tell', 'please', 'give', 'answer', 'question', 'page', 'book', 'chapter', 'kya', 'hai', 'hain', 'kaise', 'kyun', 'aur',
  'mein', 'main', 'kia', 'hota', 'hoti', 'batao', 'samjhao', 'کیا', 'ہے', 'میں', 'کی', 'کا', 'کے', 'اور', 'سے', 'کو', 'یہ', 'وہ',
  'ہیں', 'کیسے', 'کیوں', 'بتائیں',
]);

/** Builds a safe FTS5 query: each meaningful word quoted, joined with OR. */
export function ftsQuery(text: string): string | null {
  const w = words(normalize(text))
    .filter((x) => x.length >= 3 && !/^\d+$/.test(x) && !FTS_STOP.has(x))
    .slice(0, 12)
    .map((x) => `"${x.replace(/"/g, '')}"`);
  return w.length ? w.join(' OR ') : null;
}

const LEXICAL_BOOST = 0.06;

export async function searchBook(
  db: D1Database,
  bookId: string,
  query: string,
  queryVec: Float32Array | null,
  k = 3,
): Promise<{ passages: Passage[]; best: number }> {
  const scores = new Map<number, number>();

  // Word search (FTS) and the fingerprint short list run side by side.
  const fts = ftsQuery(query);
  const [bp, ftsIds] = await Promise.all([
    queryVec ? bookPrints(db, bookId) : Promise.resolve(null),
    fts
      ? db
          .prepare('SELECT passage_id AS id FROM passages_fts WHERE passages_fts MATCH ?1 AND book_id = ?2 ORDER BY rank LIMIT 8')
          .bind(fts, bookId)
          .all<{ id: number }>()
          .then((r) => r.results.map((x) => x.id))
          .catch(() => [] as number[]) // a strange query must never break the chat
      : Promise.resolve([] as number[]),
  ]);
  // a book whose passages are not embedded yet falls back to word search alone
  const useVec = !!(queryVec && bp && bp.ids.length && bp.words === Math.ceil(queryVec.length / 32));

  if (useVec) {
    const q = fingerprintWords(queryVec!);
    const short = closest(q, bp!.prints, bp!.ids.length, SHORTLIST).map((i) => bp!.ids[i]!);
    // Exact score only for the short list and the word-search hits.
    const ids = [...new Set([...short, ...ftsIds])];
    const { results } = await db
      .prepare(`SELECT id, embedding FROM passages WHERE id IN (${ids.map(() => '?').join(',')}) AND embedding IS NOT NULL`)
      .bind(...ids)
      .all<{ id: number; embedding: ArrayBuffer | number[] }>();
    for (const r of results) scores.set(r.id, cosine(queryVec!, unpack(r.embedding)));
  }
  ftsIds.forEach((id, i) => {
    const base = useVec ? (scores.get(id) ?? 0) : 0.5 - i * 0.03; // without vectors, word rank alone
    scores.set(id, base + (useVec ? LEXICAL_BOOST : 0));
  });

  // Read a few more than k, then let the book's model answers and teacher notes move up.
  const pre = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, k + 5);
  if (!pre.length) return { passages: [], best: 0 };
  const ids = pre.map(([id]) => id);
  const { results } = await db
    .prepare(`SELECT id, printed_page, chapter, text, source FROM passages WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string; source: string | null }>();
  const byId = new Map(results.map((r) => [r.id, r]));
  const ranked: Passage[] = [];
  for (const [id, score] of pre) {
    const r = byId.get(id);
    if (!r) continue;
    const source = asSource(r.source);
    ranked.push({ id, page: r.printed_page, chapter: r.chapter, text: r.text, source, score: score + SOURCE_BOOST[source] });
  }
  ranked.sort((a, b) => b.score - a.score);
  const passages = sourceFirst(ranked.slice(0, k));
  return { passages, best: ranked.length ? Math.max(...ranked.map((p) => p.score)) : 0 };
}

/**
 * Passages of one printed page (used for "explain page 63" and "page 63 question 2").
 * The book's model answers for exercises on that page come first; when a question number is
 * given, the answer part that holds "(2)" comes before the others.
 */
export async function pagePassages(db: D1Database, bookId: string, page: number, question?: string, limit = 3): Promise<Passage[]> {
  const { results } = await db
    .prepare(
      "SELECT id, printed_page, chapter, text, source FROM passages WHERE book_id = ? AND printed_page = ? " +
        "ORDER BY CASE source WHEN 'answers' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END, id LIMIT 12",
    )
    .bind(bookId, page)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string; source: string | null }>();
  let ps: Passage[] = results.map((r) => ({ id: r.id, page: r.printed_page, chapter: r.chapter, text: r.text, score: 1, source: asSource(r.source) }));
  const num = question?.match(/^\d+/)?.[0];
  if (num) {
    const has = (p: Passage) => p.source === 'answers' && new RegExp(`\\(\\s*${num}\\s*\\)`).test(p.text);
    ps = [...ps.filter(has), ...ps.filter((p) => !has(p))];
  }
  // Keep at least one passage of the page's own text when there is one.
  const rest = ps.filter((p) => p.source !== 'answers');
  const answers = ps.filter((p) => p.source === 'answers').slice(0, rest.length ? Math.max(1, limit - 1) : limit);
  return sourceFirst([...answers, ...rest].slice(0, limit));
}

/** The book's model-answer passages for one exercise (and part), e.g. Exercise 1.1 part A. */
export async function exercisePassages(db: D1Database, bookId: string, exercise: string, part?: string): Promise<Passage[]> {
  const label = `Exercise ${exercise}${part ? ` part ${part}` : ''}`;
  const { results } = await db
    .prepare(
      "SELECT id, printed_page, chapter, text, source FROM passages WHERE book_id = ? AND source = 'answers' " +
        "AND (text LIKE ? OR text LIKE ?) ORDER BY id LIMIT 6",
    )
    .bind(bookId, `%${label} (%`, `%${label} part %`)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string; source: string | null }>();
  return results.map((r) => ({ id: r.id, page: r.printed_page, chapter: r.chapter, text: r.text, score: 1, source: 'answers' as const }));
}

export interface Chapter {
  number: number;
  title: string;
  startPage: number;
  endPage: number | null;
}

const CHAPTER_CACHE = new Map<string, { at: number; chapters: Chapter[] }>();

/** The book's units / chapters, kept in memory for 10 minutes. */
export async function bookChapters(db: D1Database, bookId: string, now = Date.now()): Promise<Chapter[]> {
  const hit = CHAPTER_CACHE.get(bookId);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.chapters;
  const { results } = await db
    .prepare('SELECT number, title, start_page, end_page FROM chapters WHERE book_id = ? ORDER BY number')
    .bind(bookId)
    .all<{ number: number; title: string; start_page: number; end_page: number | null }>();
  const chapters = results.map((r) => ({ number: r.number, title: r.title, startPage: r.start_page, endPage: r.end_page }));
  if (CHAPTER_CACHE.size >= CACHE_MAX_BOOKS * 2) CHAPTER_CACHE.clear();
  CHAPTER_CACHE.set(bookId, { at: now, chapters });
  return chapters;
}

export function clearChapterCache(): void {
  CHAPTER_CACHE.clear();
}

/** "Unit 1: Respect Your Elders (from page 9)" lines for the prompt. */
export function contentsText(chapters: Chapter[]): string {
  return chapters
    .slice(0, 40)
    .map((c) => `Unit/Chapter ${c.number}: ${c.title} (pages ${c.startPage}${c.endPage ? `-${c.endPage}` : ''})`)
    .join('\n');
}

/**
 * The passages of one chapter, in book order, for "summarise chapter 2" or "unit 1 exercise".
 * A long chapter is sampled evenly (its first pages always), so the model sees the whole span.
 */
export async function chapterPassages(db: D1Database, bookId: string, chapter: Chapter, limit = 10): Promise<Passage[]> {
  const end = chapter.endPage ?? chapter.startPage + 15;
  const { results } = await db
    .prepare(
      "SELECT id, printed_page, chapter, text, source FROM passages WHERE book_id = ? AND printed_page BETWEEN ? AND ? AND source != 'answers' ORDER BY printed_page, id LIMIT 80",
    )
    .bind(bookId, chapter.startPage, end)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string; source: string | null }>();
  let rows = results;
  if (rows.length > limit) {
    const step = rows.length / limit;
    rows = Array.from({ length: limit }, (_, i) => rows[Math.floor(i * step)]!);
  }
  return rows.map((r) => ({ id: r.id, page: r.printed_page, chapter: r.chapter, text: r.text, score: 1, source: asSource(r.source) }));
}
