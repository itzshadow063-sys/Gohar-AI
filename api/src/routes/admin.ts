import { CapReached, completeAnswer, embedMany, embedOne } from '../ai/runner';
import { isAdmin } from '../auth';
import { chapterMessages, parseChapters, withEndPages } from '../chat/chapters';
import { EXERCISE_HINT, exerciseMessages, parseExercises } from '../chat/exercises';
import { buildMessages, dropFillerOpening, looksUnanswered, maxTokensFor, systemPrompt } from '../chat/prompts';
import { clearSmallTalkCache } from '../chat/pipeline';
import { clearConfigCache, GATEWAY_ID_RE, HARD_MAX_DAILY_USD } from '../config';
import { clearBookCache, getBook } from '../db/books';
import { clearBookMemory, reviewAnswer, saveExerciseAnswer } from '../db/memory';
import { bookChapters, clearChapterCache, clearSearchCache, contentsText, pagePassages, searchBook, sourceFirst } from '../db/search';
import { HARD_MAX_ONE_TIME_USD, MICRO, ONE_TIME, oneTimeSpent, spentToday } from '../db/spend';
import { FREE_STEPS } from '../db/stats';
import type { Lang } from '../env';
import { HttpError, json, readJson, str } from '../http';
import { detectLang, normalize } from '../text/normalize';
import { fingerprint, quantize } from '../vectors';
import type { ReqCtx } from './context';
import { ADMIN_HTML } from './admin-page';

/**
 * Owner tools. Every call needs the ADMIN_TOKEN secret:
 *   Authorization: Bearer <ADMIN_TOKEN>
 */
export async function adminRoute(c: ReqCtx, path: string): Promise<Response> {
  if (path === '/admin' || path === '/admin/') {
    return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  if (!isAdmin(c.env, c.req)) throw new HttpError(401, 'admin_only', 'Admin token needed');
  const m = c.req.method;
  const q = c.url.searchParams;

  if (m === 'GET' && path === '/admin/stats') return stats(c, Math.min(Number(q.get('days') ?? 7) || 7, 60));
  if (m === 'GET' && path === '/admin/answers/top') return topAnswers(c, q.get('bookId'), Math.min(Number(q.get('limit') ?? 100) || 100, 500), q.get('status'));
  if (m === 'GET' && path === '/admin/reports') return reports(c, q.get('status') ?? 'open');
  if (m === 'GET' && path === '/admin/shadow') return shadow(c, Math.min(Number(q.get('limit') ?? 50) || 50, 200));
  if (m === 'GET' && path === '/admin/books') return books(c);

  const idMatch = /^\/admin\/answers\/(\d+)$/.exec(path);
  if (m === 'POST' && idMatch) {
    const b = await readJson<{ action?: string; answer?: string }>(c.req);
    if (b.action !== 'approve' && b.action !== 'remove' && b.action !== 'restore') throw new HttpError(400, 'bad_request', 'action must be approve, remove or restore');
    const ok = await reviewAnswer(c.db, Number(idMatch[1]), b.action, typeof b.answer === 'string' && b.answer.trim() ? b.answer.trim() : undefined);
    await c.db.prepare("UPDATE reports SET status = 'closed' WHERE answer_id = ?").bind(Number(idMatch[1])).run();
    return json({ ok });
  }
  const repMatch = /^\/admin\/reports\/(\d+)\/close$/.exec(path);
  if (m === 'POST' && repMatch) {
    await c.db.prepare("UPDATE reports SET status = 'closed' WHERE id = ?").bind(Number(repMatch[1])).run();
    return json({ ok: true });
  }
  const clearMatch = /^\/admin\/books\/([\w-]+)\/clear-memory$/.exec(path);
  if (m === 'POST' && clearMatch) {
    const b = await readJson<{ includeExercise?: boolean }>(c.req).catch(() => ({}) as { includeExercise?: boolean });
    const n = await clearBookMemory(c.db, clearMatch[1]!, !!b.includeExercise);
    return json({ ok: true, removed: n });
  }
  const verMatch = /^\/admin\/books\/([\w-]+)\/text-updated$/.exec(path);
  if (m === 'POST' && verMatch) {
    // New book text: bump the version (old saved answers stop being used) and clear them.
    await c.db.prepare('UPDATE books SET text_version = text_version + 1 WHERE id = ?').bind(verMatch[1]).run();
    const n = await clearBookMemory(c.db, verMatch[1]!, false);
    clearBookCache();
    clearSearchCache(verMatch[1]);
    return json({ ok: true, removed: n });
  }
  if (m === 'POST' && path === '/admin/config') return setConfig(c);
  if (m === 'POST' && path === '/admin/smalltalk') return addSmallTalk(c);
  // Work made in advance is paid from the one-time budget, never from the students' daily budget.
  const oneTime: ReqCtx = { ...c, ledger: { key: ONE_TIME, capUsd: Math.min(c.cfg.one_time_budget_usd, HARD_MAX_ONE_TIME_USD) } };
  if (m === 'POST' && path === '/admin/embed') return embedBook(oneTime);
  if (m === 'POST' && path === '/admin/pregenerate') return pregenerate(oneTime);
  if (m === 'POST' && path === '/admin/model-test') return modelTest(oneTime);
  if (m === 'POST' && path === '/admin/find-chapters') return findChapters(oneTime);
  if (m === 'GET' && path === '/admin/exercise-pages') return exercisePages(c);
  if (m === 'GET' && path === '/admin/search-test') return searchTest(c);
  if (m === 'POST' && path === '/admin/read-exercises') return readExercises(oneTime);
  throw new HttpError(404, 'not_found', 'Unknown admin path');
}

async function stats(c: ReqCtx, days: number): Promise<Response> {
  const [steps, spend, arl] = await c.db.batch([
    c.db.prepare('SELECT day, step, count FROM step_stats ORDER BY day DESC LIMIT ?').bind(days * 20),
    c.db.prepare("SELECT day, micro_usd, calls FROM spend_daily WHERE day != 'one-time' ORDER BY day DESC LIMIT ?").bind(days),
    c.db.prepare('SELECT * FROM arl_stats ORDER BY day DESC LIMIT ?').bind(days),
  ]);
  const byDay: Record<string, { free: number; paid: number; steps: Record<string, number>; usd: number }> = {};
  for (const r of (steps?.results ?? []) as { day: string; step: string; count: number }[]) {
    const d = (byDay[r.day] ??= { free: 0, paid: 0, steps: {}, usd: 0 });
    d.steps[r.step] = r.count;
    if ((FREE_STEPS as string[]).includes(r.step)) d.free += r.count;
    else if (r.step === 'model' || r.step === 'model_followup') d.paid += r.count;
  }
  for (const r of (spend?.results ?? []) as { day: string; micro_usd: number }[]) {
    if (r.day === ONE_TIME) continue;
    (byDay[r.day] ??= { free: 0, paid: 0, steps: {}, usd: 0 }).usd = r.micro_usd / MICRO;
  }
  const price = c.cfg.prices[c.cfg.chat_model]?.in ?? 0;
  const arlRows = ((arl?.results ?? []) as { day: string; calls: number; ok: number; fallbacks: number; original_input_tokens: number; sent_input_tokens: number }[]).map((r) => ({
    ...r,
    measured_tokens_saved: Math.max(0, r.original_input_tokens - r.sent_input_tokens),
    measured_usd_saved: (Math.max(0, r.original_input_tokens - r.sent_input_tokens) * price) / 1_000_000,
  }));
  return json({
    today_spent_usd: await spentToday(c.db),
    daily_cap_usd: Math.min(c.cfg.daily_cap_usd, HARD_MAX_DAILY_USD),
    one_time_spent_usd: await oneTimeSpent(c.db),
    one_time_budget_usd: Math.min(c.cfg.one_time_budget_usd, HARD_MAX_ONE_TIME_USD),
    arl_mode: c.cfg.arl_mode,
    chat_model: c.cfg.chat_model,
    days: byDay,
    arl: arlRows,
  });
}

async function topAnswers(c: ReqCtx, bookId: string | null, limit: number, status: string | null): Promise<Response> {
  const st = status && ['live', 'reported', 'approved', 'removed'].includes(status) ? status : null;
  const { results } = await c.db
    .prepare(
      `SELECT id, book_id, lang, kind, question, answer, printed_page, question_no, status, hits, created_at, model
       FROM answers WHERE (?1 IS NULL OR book_id = ?1) AND (?2 IS NULL OR status = ?2) AND status != 'removed'
       ORDER BY hits DESC, created_at DESC LIMIT ?3`,
    )
    .bind(bookId, st, limit)
    .all();
  return json({ answers: results });
}

async function reports(c: ReqCtx, status: string): Promise<Response> {
  const { results } = await c.db
    .prepare(
      `SELECT r.id, r.answer_id, r.book_id, r.question, r.answer, r.reason, r.status, r.created_at, a.status AS answer_status
       FROM reports r LEFT JOIN answers a ON a.id = r.answer_id WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 200`,
    )
    .bind(status === 'closed' ? 'closed' : 'open')
    .all();
  return json({ reports: results });
}

async function shadow(c: ReqCtx, limit: number): Promise<Response> {
  const { results } = await c.db.prepare('SELECT * FROM arl_shadow ORDER BY created_at DESC LIMIT ?').bind(limit).all();
  return json({ pairs: results });
}

async function books(c: ReqCtx): Promise<Response> {
  const { results } = await c.db
    .prepare(
      `SELECT b.id, b.class_id, b.subject_id, b.syllabus, b.title_en, b.language, b.text_version, b.active,
        (SELECT COUNT(*) FROM pages p WHERE p.book_id = b.id) AS pages,
        (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions,
        (SELECT COUNT(*) FROM passages s WHERE s.book_id = b.id) AS passages,
        (SELECT COUNT(*) FROM passages s WHERE s.book_id = b.id AND s.bits IS NULL) AS passages_not_embedded,
        (SELECT COUNT(*) FROM answers a WHERE a.book_id = b.id AND a.kind = 'exercise' AND a.status IN ('live','approved')) AS exercise_answers,
        (SELECT COUNT(*) FROM answers a WHERE a.book_id = b.id AND a.kind = 'chat' AND a.status IN ('live','approved')) AS saved_chat_answers
       FROM books b ORDER BY b.class_id, b.subject_id`,
    )
    .all();
  return json({ books: results });
}

const CONFIG_KEYS = new Set([
  'chat_model', 'backup_model', 'embed_model', 'speech_model', 'ai_gateway_id', 'daily_cap_usd', 'arl_mode', 'arl_timeout_ms', 'match_threshold',
  'one_time_budget_usd', 'search_high', 'search_low', 'chat_per_minute', 'chat_per_day',
  'ip_per_minute', 'max_answer_words', 'prices', 'app_version',
]);

async function setConfig(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ key?: string; value?: unknown }>(c.req);
  if (!b.key || !CONFIG_KEYS.has(b.key)) throw new HttpError(400, 'bad_request', 'Unknown setting');
  if (b.key === 'daily_cap_usd' && !(typeof b.value === 'number' && b.value >= 0 && b.value <= HARD_MAX_DAILY_USD)) {
    throw new HttpError(400, 'bad_request', `daily_cap_usd must be between 0 and ${HARD_MAX_DAILY_USD}`);
  }
  if (b.key === 'one_time_budget_usd' && !(typeof b.value === 'number' && b.value >= 0 && b.value <= HARD_MAX_ONE_TIME_USD)) {
    throw new HttpError(400, 'bad_request', `one_time_budget_usd must be between 0 and ${HARD_MAX_ONE_TIME_USD}`);
  }
  if (b.key === 'ai_gateway_id' && !(typeof b.value === 'string' && GATEWAY_ID_RE.test(b.value))) {
    throw new HttpError(400, 'bad_request', 'ai_gateway_id must be the gateway name (lowercase letters, digits, dashes) or "" for none');
  }
  if (b.key === 'arl_mode' && !['off', 'shadow', 'active'].includes(String(b.value))) throw new HttpError(400, 'bad_request', 'arl_mode must be off, shadow or active');
  await c.db.prepare('INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)').bind(b.key, JSON.stringify(b.value)).run();
  clearConfigCache();
  return json({ ok: true, note: b.key === 'chat_model' ? 'Saved answers made by the old model are no longer used.' : undefined });
}

async function addSmallTalk(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ pattern?: string; intent?: string; reply?: string; lang?: string }>(c.req);
  const intents = ['greet', 'how_are_you', 'thanks', 'ok', 'bye', 'who', 'help'];
  if (!b.intent || !intents.includes(b.intent)) throw new HttpError(400, 'bad_request', `intent must be one of ${intents.join(', ')}`);
  if (b.pattern) await c.db.prepare('INSERT OR REPLACE INTO smalltalk_patterns (pattern, intent) VALUES (?, ?)').bind(normalize(b.pattern), b.intent).run();
  if (b.reply) {
    const lang = b.lang === 'ur' || b.lang === 'roman' ? b.lang : 'en';
    await c.db.prepare('INSERT INTO smalltalk_replies (intent, lang, reply) VALUES (?, ?, ?)').bind(b.intent, lang, b.reply.slice(0, 500)).run();
  }
  clearSmallTalkCache();
  return json({ ok: true });
}

/** Fills in missing passage vectors for a book, a batch at a time. Run repeatedly until remaining = 0. */
async function embedBook(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ bookId?: string; batch?: number }>(c.req);
  const bookId = str(b.bookId, 'bookId', 1, 80);
  const batch = Math.min(Math.max(Number(b.batch) || 50, 1), 100);
  const { results } = await c.db.prepare('SELECT id, text FROM passages WHERE book_id = ? AND bits IS NULL LIMIT ?').bind(bookId, batch).all<{ id: number; text: string }>();
  if (results.length) {
    try {
      const vecs = await embedMany(c, results.map((r) => r.text.slice(0, 2000)));
      await c.db.batch(results.map((r, i) => c.db.prepare('UPDATE passages SET embedding = ?, bits = ? WHERE id = ?').bind(quantize(vecs[i]!), fingerprint(vecs[i]!), r.id)));
    } catch (e) {
      if (e instanceof CapReached) return json({ ok: false, code: 'limit', message: 'One-time budget used up' }, 429);
      throw e;
    }
  }
  clearSearchCache(bookId);
  const left = await c.db.prepare('SELECT COUNT(*) AS n FROM passages WHERE book_id = ? AND bits IS NULL').bind(bookId).first<{ n: number }>();
  return json({ ok: true, done: results.length, remaining: left?.n ?? 0 });
}

/**
 * Makes content in advance, a few items per call (run repeatedly):
 *   kind 'answers'   : an answer for every exercise question without one
 * dryRun: true only counts what is missing.
 */
async function pregenerate(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ bookId?: string; kind?: string; limit?: number; dryRun?: boolean; lang?: string; redo?: boolean }>(c.req);
  const book = await getBook(c.db, str(b.bookId, 'bookId', 1, 80));
  if (!book) throw new HttpError(404, 'no_book', 'Book not found');
  const limit = Math.min(Math.max(Number(b.limit) || 5, 1), 20);
  const lang: Lang = b.lang === 'ur' ? 'ur' : b.lang === 'en' ? 'en' : book.language;

  if (b.kind === 'answers') {
    // redo: also remake answers written by an older model (a teacher-approved answer is always kept).
    const { results } = await c.db
      .prepare(
        `SELECT q.printed_page, q.number, q.text FROM questions q
         WHERE q.book_id = ?1 AND NOT EXISTS (
           SELECT 1 FROM answers a WHERE a.book_id = q.book_id AND a.kind = 'exercise' AND a.printed_page = q.printed_page
             AND a.question_no = q.number AND a.lang = ?2 AND a.status IN ('live','approved','unanswered') AND a.book_text_version = ?3
             AND (?5 = 0 OR a.status = 'approved' OR a.model = ?6))
         ORDER BY q.printed_page, q.number LIMIT ?4`,
      )
      .bind(book.id, lang, book.textVersion, b.dryRun ? 100000 : limit, b.redo ? 1 : 0, c.cfg.chat_model)
      .all<{ printed_page: number; number: string; text: string }>();
    if (b.dryRun) return json({ ok: true, missing: results.length });
    const made: { page: number; q: string; usd: number }[] = [];
    for (const q of results) {
      try {
        const [vec] = await embedMany(c, [q.text]);
        const v = vec ? Float32Array.from(vec) : null;
        // Same book text as a live answer gets: the question's page (answer key first), then a search.
        const pagePs = await pagePassages(c.db, book.id, q.printed_page, q.number, 4);
        const found = await searchBook(c.db, book.id, q.text, v, 6);
        const seen = new Set<number>();
        const keyed = pagePs.filter((p) => p.source === 'answers').slice(0, 1);
        const passages = sourceFirst(
          [...keyed, ...pagePs.filter((p) => p.source !== 'answers').slice(0, 2), ...found.passages].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))),
        ).slice(0, 8);
        const contents = contentsText(await bookChapters(c.db, book.id));
        const sys = systemPrompt(book, lang, passages, c.cfg.max_answer_words, `Answer book question ${q.number} on page ${q.printed_page} fully, like a model answer for the exercise.`, true, contents);
        const msgs = buildMessages(sys, [], q.text, c.cfg.chat_model);
        const maxT = maxTokensFor(lang, c.cfg.max_answer_words, false);
        // A short hidden check first; if the thinking runs long and leaves no answer, answer straight.
        let r = await completeAnswer(c, msgs, maxT, undefined, true);
        if (!r.text.trim()) r = await completeAnswer(c, msgs, maxT);
        const answer = dropFillerOpening(r.text.trim());
        const id = await saveExerciseAnswer(c.db, { bookId: book.id, lang, page: q.printed_page, qno: q.number, question: q.text, answer, model: r.model, textVersion: book.textVersion, vec: v });
        // Not an answer ("the book does not say…"): kept out of use, and not retried by the next batch.
        // Short is fine here: "True", "Safe" and "53 is prime." are whole answers to exercise questions.
        const unanswered = !answer || looksUnanswered(answer);
        if (unanswered && id) await c.db.prepare("UPDATE answers SET status = 'unanswered' WHERE id = ?").bind(id).run();
        made.push({ page: q.printed_page, q: q.number, usd: r.costUsd, ...(unanswered ? { unanswered: true } : {}) });
      } catch (e) {
        if (e instanceof CapReached) return json({ ok: false, code: 'limit', made });
        throw e;
      }
    }
    const left = await c.db
      .prepare(
        `SELECT COUNT(*) AS n FROM questions q WHERE q.book_id = ?1 AND NOT EXISTS (
           SELECT 1 FROM answers a WHERE a.book_id = q.book_id AND a.kind = 'exercise' AND a.printed_page = q.printed_page
             AND a.question_no = q.number AND a.lang = ?2 AND a.status IN ('live','approved','unanswered') AND a.book_text_version = ?3
             AND (?4 = 0 OR a.status = 'approved' OR a.model = ?5))`,
      )
      .bind(book.id, lang, book.textVersion, b.redo ? 1 : 0, c.cfg.chat_model)
      .first<{ n: number }>();
    return json({ ok: true, made, remaining: left?.n ?? 0 });
  }

  throw new HttpError(400, 'bad_request', 'kind must be answers');
}

/**
 * Runs the same book questions on several models (nothing is saved),
 * so the owner can compare answers side by side before choosing.
 */
async function modelTest(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ questions?: { bookId: string; message: string }[]; models?: string[] }>(c.req);
  const questions = (b.questions ?? []).slice(0, 25);
  const models = (b.models ?? [c.cfg.chat_model, c.cfg.backup_model]).slice(0, 3);
  const out: unknown[] = [];
  for (const q of questions) {
    const book = await getBook(c.db, q.bookId);
    if (!book) {
      out.push({ ...q, error: 'no_book' });
      continue;
    }
    const lang: Lang = detectLang(q.message) ?? book.language;
    const [vec] = await embedMany(c, [q.message]);
    const found = await searchBook(c.db, book.id, q.message, vec ? Float32Array.from(vec) : null, 3);
    const row: Record<string, unknown> = { ...q, lang, searchBest: Number(found.best.toFixed(3)), pages: found.passages.map((p) => p.page) };
    for (const model of models) {
      const sys = systemPrompt(book, lang, found.passages, c.cfg.max_answer_words);
      const t0 = Date.now();
      try {
        const r = await completeAnswer(c, buildMessages(sys, [], q.message, model), maxTokensFor(lang, c.cfg.max_answer_words, false), model);
        row[model] = { text: r.text, ms: Date.now() - t0, inTokens: r.usage.inTokens, outTokens: r.usage.outTokens, usd: r.costUsd };
      } catch (e) {
        row[model] = { error: e instanceof Error ? e.message : String(e) };
      }
    }
    out.push(row);
  }
  return json({ models, results: out });
}

/** Pages of a book worth reading for exercise questions: exercise words, or questions found before. */
async function exercisePages(c: ReqCtx): Promise<Response> {
  const bookId = str(c.url.searchParams.get('bookId'), 'bookId', 1, 80);
  const [pages, old] = await c.db.batch([
    c.db.prepare('SELECT printed_page, text FROM pages WHERE book_id = ? ORDER BY printed_page').bind(bookId),
    c.db.prepare('SELECT DISTINCT printed_page FROM questions WHERE book_id = ?').bind(bookId),
  ]);
  const had = new Set((old!.results as { printed_page: number }[]).map((r) => r.printed_page));
  const list = (pages!.results as { printed_page: number; text: string }[])
    .filter((p) => had.has(p.printed_page) || EXERCISE_HINT.test(p.text))
    .map((p) => p.printed_page);
  return json({ bookId, pages: list, total: pages!.results.length });
}

/**
 * Reads one page with the AI and replaces that page's exercise questions.
 * Paid from the one-time budget (the owner sets it after approving the cost).
 */
async function readExercises(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ bookId?: string; page?: number; model?: string; debug?: boolean }>(c.req);
  const bookId = str(b.bookId, 'bookId', 1, 80);
  const page = Number(b.page);
  if (!Number.isInteger(page)) throw new HttpError(400, 'bad_request', 'page must be a whole number');
  const modelOverride = typeof b.model === 'string' && b.model.startsWith('@cf/') ? b.model : undefined;
  const book = await getBook(c.db, bookId);
  if (!book) throw new HttpError(404, 'not_found', 'No such book');
  const row = await c.db.prepare('SELECT text, chapter FROM pages WHERE book_id = ? AND printed_page = ?').bind(bookId, page).first<{ text: string; chapter: number | null }>();
  if (!row) throw new HttpError(404, 'not_found', 'No such page');
  let reply;
  try {
    reply = await completeAnswer(c, exerciseMessages(book.titleEn, book.language, page, row.text.slice(0, 6000), modelOverride ?? c.cfg.chat_model), 1400, modelOverride);
  } catch (e) {
    if (e instanceof CapReached) return json({ ok: false, code: e.reason === 'credits' ? 'no_credit' : 'limit' }, 429);
    if (b.debug) return json({ ok: false, error: e instanceof Error ? e.message.slice(0, 500) : String(e) }, 502);
    throw e;
  }
  const items = parseExercises(reply.text);
  if (b.debug) return json({ ok: true, debug: true, model: reply.model, costUsd: reply.costUsd, raw: reply.text.slice(0, 3000), parsed: items });
  await c.db.batch([
    c.db.prepare('DELETE FROM questions WHERE book_id = ? AND printed_page = ?').bind(bookId, page),
    ...items.map((q) => c.db.prepare('INSERT INTO questions (book_id, printed_page, number, chapter, text) VALUES (?, ?, ?, ?, ?)').bind(bookId, page, q.number, row.chapter, q.text)),
  ]);
  return json({ ok: true, page, found: items.length, numbers: items.map((q) => q.number), costUsd: reply.costUsd, model: reply.model });
}

/**
 * Finds a book's units / chapters with the AI (it reads the start of every page) and, with
 * apply: true, saves them and files every page, passage and question under its chapter.
 * Without apply it only shows what it found. Paid from the one-time budget (about $0.01 a book).
 */
async function findChapters(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ bookId?: string; apply?: boolean; debug?: boolean }>(c.req);
  const bookId = str(b.bookId, 'bookId', 1, 80);
  const book = await getBook(c.db, bookId);
  if (!book) throw new HttpError(404, 'not_found', 'No such book');
  const { results: pages } = await c.db
    .prepare('SELECT printed_page AS page, substr(text, 1, 400) AS text FROM pages WHERE book_id = ? ORDER BY printed_page')
    .bind(bookId)
    .all<{ page: number; text: string }>();
  if (!pages.length) throw new HttpError(404, 'not_found', 'The book has no pages');
  let reply;
  try {
    reply = await completeAnswer(c, chapterMessages(book.titleEn, pages), 3000);
  } catch (e) {
    if (e instanceof CapReached) return json({ ok: false, code: e.reason === 'credits' ? 'no_credit' : 'limit' }, 429);
    throw e;
  }
  const found = withEndPages(parseChapters(reply.text, pages.map((p) => p.page)), pages[pages.length - 1]!.page);
  if (b.apply && found.length) {
    const ch = (col: string, table: string) =>
      c.db.prepare(
        `UPDATE ${table} SET ${col} = (SELECT number FROM chapters c WHERE c.book_id = ${table}.book_id AND ${table}.printed_page BETWEEN c.start_page AND c.end_page) WHERE book_id = ?`,
      ).bind(bookId);
    await c.db.batch([
      c.db.prepare('DELETE FROM chapters WHERE book_id = ?').bind(bookId),
      ...found.map((f) => c.db.prepare('INSERT INTO chapters (book_id, number, title, start_page, end_page) VALUES (?, ?, ?, ?, ?)').bind(bookId, f.number, f.title, f.start_page, f.end_page)),
      ch('chapter', 'pages'),
      ch('chapter', 'passages'),
      ch('chapter', 'questions'),
    ]);
    clearChapterCache();
  }
  return json({ ok: true, applied: !!(b.apply && found.length), chapters: found, costUsd: reply.costUsd, model: reply.model, ...(b.debug ? { raw: reply.text.slice(0, 4000) } : {}) });
}

/** Owner check: what the book search finds for a question, with scores (for tuning search_low). */
async function searchTest(c: ReqCtx): Promise<Response> {
  const bookId = str(c.url.searchParams.get('bookId'), 'bookId', 1, 80);
  const q = str(c.url.searchParams.get('q'), 'q', 1, 300);
  const vec = await embedOne(c, q);
  const found = await searchBook(c.db, bookId, q, vec, 5);
  return json({
    embedded: !!vec,
    best: found.best,
    searchLow: c.cfg.search_low,
    passages: found.passages.map((p) => ({ page: p.page, score: Math.round(p.score * 1000) / 1000, text: p.text.slice(0, 120) })),
  });
}
