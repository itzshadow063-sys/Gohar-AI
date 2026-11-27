import { CapReached, completeAnswer, embedOne, makeImage } from '../ai/runner';
import { R } from '../chat/replies';
import { getBook } from '../db/books';
import { hit, refund } from '../db/rate';
import { searchBook } from '../db/search';
import { logStep } from '../db/stats';
import type { Book, Lang } from '../env';
import { HttpError, json, readJson, str } from '../http';
import { detectLang, normalize } from '../text/normalize';
import { isUnsafeImagePrompt } from '../text/safety';
import { cosine, quantize, unpack } from '../vectors';
import { device, type ReqCtx } from './context';

const PK_SHIFT = 5 * 3600_000;
const IMAGE_REUSE_THRESHOLD = 0.86;

function imageMsg(kind: 'unsafe' | 'quota' | 'off_topic' | 'limit', lang: Lang, book: Book, limit = 2): string {
  if (kind === 'off_topic') return R.offTopic(book, lang);
  if (kind === 'limit') return R.limitReached(lang);
  if (kind === 'quota') {
    if (lang === 'ur') return `آج آپ ${limit} تصویریں بنا چکے ہیں۔ کل مزید بنا سکیں گے۔ پہلے سے بنی تصویریں اب بھی دیکھ سکتے ہیں۔`;
    if (lang === 'roman') return `Aaj aap ${limit} tasveerein bana chuke hain. Kal mazeed bana sakein ge.`;
    return `You've made ${limit} pictures today. You can make more tomorrow.`;
  }
  if (lang === 'ur') return 'یہ تصویر نہیں بنائی جا سکتی۔ اپنی کتاب کے کسی سبق کی تصویر مانگیں۔';
  if (lang === 'roman') return 'Yeh tasveer nahi banayi ja sakti. Apni kitab ke kisi topic ki tasveer maangein.';
  return "I can't make that picture. Ask for a picture of a topic from your book.";
}

/** POST /v1/image {bookId, prompt, uiLang} -> {id, url, source:'saved'|'new'} or {code, message} */
export async function imageRoute(c: ReqCtx): Promise<Response> {
  const body = await readJson<{ bookId?: unknown; prompt?: unknown; uiLang?: unknown }>(c.req);
  const bookId = str(body.bookId, 'bookId', 1, 80);
  const prompt = str(body.prompt, 'prompt', 3, 300);
  const dev = await device(c);
  const book = await getBook(c.db, bookId);
  if (!book) throw new HttpError(404, 'no_book', 'Book not found');
  const lang: Lang = detectLang(prompt) ?? (body.uiLang === 'ur' ? 'ur' : 'en');
  const fail = (code: 'unsafe' | 'quota' | 'off_topic' | 'limit', status: number, limit?: number) =>
    json({ ok: false, code, message: imageMsg(code, lang, book, limit) }, status);

  if (isUnsafeImagePrompt(prompt)) {
    await logStep(c.db, 'blocked');
    return fail('unsafe', 422);
  }

  // Pictures must be about this book.
  const vec = await embedOne(c, prompt);
  const found = await searchBook(c.db, book.id, prompt, vec, 1);
  if (found.best < c.cfg.search_low) {
    await logStep(c.db, 'blocked');
    return fail('off_topic', 422);
  }

  // Reuse a saved picture with the same meaning (free, does not count towards the daily pictures).
  const norm = normalize(prompt);
  const exact = await c.db
    .prepare("SELECT id FROM images WHERE book_id = ? AND prompt_norm = ? AND status = 'live' LIMIT 1")
    .bind(book.id, norm)
    .first<{ id: string }>();
  let reuse = exact?.id ?? null;
  if (!reuse && vec) {
    const { results } = await c.db
      .prepare("SELECT id, embedding FROM images WHERE book_id = ? AND status = 'live' AND embedding IS NOT NULL LIMIT 500")
      .bind(book.id)
      .all<{ id: string; embedding: ArrayBuffer }>();
    let best = 0;
    for (const r of results) {
      const s = cosine(vec, unpack(r.embedding));
      if (s >= IMAGE_REUSE_THRESHOLD && s > best) {
        best = s;
        reuse = r.id;
      }
    }
  }
  if (reuse) {
    await logStep(c.db, 'image_saved');
    return json({ ok: true, id: reuse, url: `/v1/image/${reuse}`, source: 'saved' });
  }

  const limit = dev.role === 'teacher' ? c.cfg.teacher_images_per_day : c.cfg.student_images_per_day;
  const quota = await hit(c.db, `img:${dev.dKey}`, 86_400, limit, Date.now() + PK_SHIFT);
  if (!quota.ok) return fail('quota', 429, limit);

  const fullPrompt =
    `Clear, friendly educational illustration for a school textbook: ${prompt}. ` +
    'Simple shapes, soft colours, clean white background, accurate and suitable for children. No text, no letters, no logos.';
  try {
    const img = await makeImage(c, fullPrompt);
    const id = crypto.randomUUID().replace(/-/g, '');
    await c.db
      .prepare(
        "INSERT INTO images (id, book_id, chapter, kind, prompt, prompt_norm, mime, data, embedding, created_at) VALUES (?, ?, ?, 'user', ?, ?, ?, ?, ?, ?)",
      )
      .bind(id, book.id, found.passages[0]?.chapter ?? null, prompt, norm, img.mime, img.bytes, vec ? quantize(vec) : null, Date.now())
      .run();
    await logStep(c.db, 'image_new');
    return json({ ok: true, id, url: `/v1/image/${id}`, source: 'new', left: Math.max(0, limit - quota.count) });
  } catch (e) {
    await refund(c.db, `img:${dev.dKey}`, 86_400, Date.now() + PK_SHIFT);
    if (e instanceof CapReached) return fail('limit', 429);
    throw e;
  }
}

/** GET /v1/image/:id */
export async function imageGetRoute(c: ReqCtx, id: string): Promise<Response> {
  if (!/^[a-z0-9]{8,64}$/i.test(id)) throw new HttpError(404, 'not_found', 'Not found');
  const row = await c.db.prepare("SELECT mime, data FROM images WHERE id = ? AND status = 'live'").bind(id).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) throw new HttpError(404, 'not_found', 'Not found');
  // D1 can return a BLOB as an array of numbers: turn it back into bytes.
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : Uint8Array.from(row.data);
  return new Response(bytes, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
}

/** GET /v1/chapters?bookId= : chapter list for the teacher tools. */
export async function chaptersRoute(c: ReqCtx): Promise<Response> {
  const bookId = c.url.searchParams.get('bookId') ?? '';
  const { results } = await c.db
    .prepare('SELECT number, title, start_page, end_page FROM chapters WHERE book_id = ? ORDER BY number')
    .bind(bookId)
    .all<{ number: number; title: string; start_page: number | null; end_page: number | null }>();
  return json({ chapters: results }, 200, { 'cache-control': 'public, max-age=300' });
}

// ---------- POST /v1/document ----------

export type DocKind = 'worksheet' | 'test' | 'lesson_plan';
export interface DocItem {
  text: string;
  answer?: string;
  options?: string[];
  marks?: number;
}
export interface DocSection {
  heading: string;
  instructions?: string;
  items: DocItem[];
}
export interface DocBody {
  kind: DocKind;
  title: string;
  subtitle: string;
  lang: 'en' | 'ur';
  totalMarks?: number;
  sections: DocSection[];
}

const DOC_SPEC: Record<DocKind, string> = {
  worksheet:
    'a one-page practice WORKSHEET with 3 or 4 sections (for example: fill in the blanks, true or false, multiple choice, short questions). 4-6 items per section. Give the correct answer for every item in "answer".',
  test: 'a TEST PAPER with sections A (multiple choice, 1 mark each), B (short questions, 2-3 marks each) and C (one or two long questions, 5 marks each). Put "marks" on every item and the right answer in "answer".',
  lesson_plan:
    'a 40-minute LESSON PLAN with sections: Learning objectives, Materials, Introduction (5 min), Teaching (15 min), Activity (10 min), Check for understanding (5 min), Homework (5 min). Each item is one clear step for the teacher.',
};

/** Parses and checks the model's JSON. Returns null when it is unusable. */
export function parseDocJson(raw: string, kind: DocKind, title: string, subtitle: string, lang: 'en' | 'ur'): DocBody | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: { title?: unknown; sections?: unknown };
  try {
    j = JSON.parse(m[0]) as typeof j;
  } catch {
    return null;
  }
  if (!Array.isArray(j.sections)) return null;
  const sections: DocSection[] = [];
  for (const s of j.sections as { heading?: unknown; instructions?: unknown; items?: unknown }[]) {
    if (!s || typeof s.heading !== 'string' || !Array.isArray(s.items)) continue;
    const items: DocItem[] = [];
    for (const it of s.items as Record<string, unknown>[]) {
      const text = typeof it === 'string' ? it : typeof it?.text === 'string' ? it.text : typeof it?.q === 'string' ? it.q : null;
      if (!text) continue;
      const item: DocItem = { text: String(text).slice(0, 600) };
      if (typeof it?.answer === 'string') item.answer = it.answer.slice(0, 600);
      if (Array.isArray(it?.options)) item.options = (it.options as unknown[]).filter((o) => typeof o === 'string').slice(0, 6) as string[];
      if (typeof it?.marks === 'number' && it.marks > 0 && it.marks <= 20) item.marks = it.marks;
      items.push(item);
    }
    if (items.length) sections.push({ heading: s.heading.slice(0, 120), instructions: typeof s.instructions === 'string' ? s.instructions.slice(0, 300) : undefined, items });
  }
  if (!sections.length) return null;
  const doc: DocBody = { kind, title: typeof j.title === 'string' && j.title ? j.title.slice(0, 120) : title, subtitle, lang, sections };
  if (kind === 'test') doc.totalMarks = sections.reduce((n, s) => n + s.items.reduce((m, it) => m + (it.marks ?? 0), 0), 0);
  return doc;
}

export async function generateDocument(c: ReqCtx, book: Book, chapter: { number: number; title: string }, kind: DocKind, lang: 'en' | 'ur'): Promise<DocBody | null> {
  const { results } = await c.db
    .prepare('SELECT id, printed_page, chapter, text FROM passages WHERE book_id = ? AND chapter = ? ORDER BY printed_page, id LIMIT 40')
    .bind(book.id, chapter.number)
    .all<{ id: number; printed_page: number; chapter: number; text: string }>();
  if (!results.length) return null;
  // Spread up to 6 passages over the chapter.
  const step = Math.max(1, Math.floor(results.length / 6));
  const chosen = results.filter((_, i) => i % step === 0).slice(0, 6);
  const kindName = kind === 'lesson_plan' ? 'Lesson plan' : kind === 'test' ? 'Test paper' : 'Worksheet';
  const title = `${kindName}: ${chapter.title}`;
  const subtitle = `${book.labelEn} · Chapter ${chapter.number}`;
  const system = [
    `You write teaching material for Gohar Publishers' book "${book.titleEn}" (${book.labelEn}), chapter ${chapter.number}: "${chapter.title}".`,
    `Make ${DOC_SPEC[kind]}`,
    'Use ONLY the chapter text below. Suitable for the class level. Write in ' + (lang === 'ur' ? 'Urdu (Urdu script).' : 'simple English.'),
    'Reply only with JSON in this shape, nothing else:',
    '{"title": "...", "sections": [{"heading": "...", "instructions": "...", "items": [{"text": "...", "options": ["..."], "answer": "...", "marks": 1}]}]}',
    '',
    'CHAPTER TEXT:',
    ...chosen.map((p) => `[p. ${p.printed_page}] ${p.text.replace(/\s+/g, ' ').slice(0, 900)}`),
  ].join('\n');
  const r = await completeAnswer(c, [
    { role: 'system', content: system },
    { role: 'user', content: `Make the ${kindName.toLowerCase()} now.${c.cfg.chat_model.includes('qwen3') ? '\n/no_think' : ''}` },
  ], 2200);
  return parseDocJson(r.text, kind, title, subtitle, lang);
}

export async function documentRoute(c: ReqCtx): Promise<Response> {
  const body = await readJson<{ bookId?: unknown; chapter?: unknown; kind?: unknown; lang?: unknown }>(c.req);
  const dev = await device(c);
  if (dev.role !== 'teacher') throw new HttpError(403, 'teacher_only', 'Teacher mode is needed');
  const bookId = str(body.bookId, 'bookId', 1, 80);
  const kind = body.kind === 'test' || body.kind === 'lesson_plan' ? body.kind : body.kind === 'worksheet' ? 'worksheet' : null;
  if (!kind) throw new HttpError(400, 'bad_request', 'Unknown document type');
  const chapterNo = Number(body.chapter);
  if (!Number.isInteger(chapterNo) || chapterNo < 0) throw new HttpError(400, 'bad_request', 'Chapter is required');
  const lang = body.lang === 'ur' ? 'ur' : 'en';
  const book = await getBook(c.db, bookId);
  if (!book) throw new HttpError(404, 'no_book', 'Book not found');

  const saved = await c.db
    .prepare('SELECT body FROM documents WHERE book_id = ? AND chapter = ? AND kind = ? AND lang = ?')
    .bind(book.id, chapterNo, kind, lang)
    .first<{ body: string }>();
  if (saved) {
    await logStep(c.db, 'document_saved');
    return json({ ok: true, source: 'saved', document: JSON.parse(saved.body) as DocBody });
  }

  const chapter = await c.db.prepare('SELECT number, title FROM chapters WHERE book_id = ? AND number = ?').bind(book.id, chapterNo).first<{ number: number; title: string }>();
  if (!chapter) throw new HttpError(404, 'no_chapter', 'Chapter not found');
  const r = await hit(c.db, `doc:${dev.dKey}`, 86_400, 20, Date.now() + PK_SHIFT);
  if (!r.ok) throw new HttpError(429, 'rate', 'Too many documents today');
  try {
    const doc = await generateDocument(c, book, chapter, kind, lang);
    if (!doc) throw new HttpError(502, 'doc_failed', 'Could not make the document. Please try again.');
    await c.db
      .prepare('INSERT OR REPLACE INTO documents (book_id, chapter, kind, lang, body, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(book.id, chapterNo, kind, lang, JSON.stringify(doc), c.cfg.chat_model, Date.now())
      .run();
    await logStep(c.db, 'document_new');
    return json({ ok: true, source: 'new', document: doc });
  } catch (e) {
    if (e instanceof CapReached) return json({ ok: false, code: 'limit', message: R.limitReached(lang) }, 429);
    throw e;
  }
}
