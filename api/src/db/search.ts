import { normalize, words } from '../text/normalize';
import { closest, cosine, fingerprintWords, readFingerprint, unpack } from '../vectors';

/**
 * Search inside the selected book only. Uses the meaning (embedding) of each
 * passage, plus word search for a small boost. Vectors for a book are kept in
 * memory for a few minutes so most searches read nothing from the database
 * except the 3 winning passages.
 */

export interface Passage {
  id: number;
  page: number;
  chapter: number | null;
  text: string;
  score: number;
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

  const top = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, k);
  if (!top.length) return { passages: [], best: 0 };
  const ids = top.map(([id]) => id);
  const { results } = await db
    .prepare(`SELECT id, printed_page, chapter, text FROM passages WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string }>();
  const byId = new Map(results.map((r) => [r.id, r]));
  const passages: Passage[] = [];
  for (const [id, score] of top) {
    const r = byId.get(id);
    if (r) passages.push({ id, page: r.printed_page, chapter: r.chapter, text: r.text, score });
  }
  return { passages, best: top[0]![1] };
}

/** Passages of one printed page (used for "explain page 63"). */
export async function pagePassages(db: D1Database, bookId: string, page: number): Promise<Passage[]> {
  const { results } = await db
    .prepare('SELECT id, printed_page, chapter, text FROM passages WHERE book_id = ? AND printed_page = ? ORDER BY id LIMIT 3')
    .bind(bookId, page)
    .all<{ id: number; printed_page: number; chapter: number | null; text: string }>();
  return results.map((r) => ({ id: r.id, page: r.printed_page, chapter: r.chapter, text: r.text, score: 1 }));
}
