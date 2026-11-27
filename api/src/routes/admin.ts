import { CapReached, completeAnswer, embedMany, makeImage } from '../ai/runner';
import { isAdmin, teacherCodeHash } from '../auth';
import { buildMessages, maxTokensFor, systemPrompt } from '../chat/prompts';
import { clearSmallTalkCache } from '../chat/pipeline';
import { clearConfigCache, HARD_MAX_DAILY_USD } from '../config';
import { clearBookCache, getBook } from '../db/books';
import { clearBookMemory, reviewAnswer, saveExerciseAnswer } from '../db/memory';
import { clearSearchCache, pagePassages, searchBook } from '../db/search';
import { HARD_MAX_ONE_TIME_USD, MICRO, ONE_TIME, oneTimeSpent, spentToday } from '../db/spend';
import { FREE_STEPS } from '../db/stats';
import type { Lang } from '../env';
import { HttpError, json, readJson, str } from '../http';
import { detectLang, normalize } from '../text/normalize';
import { quantize } from '../vectors';
import type { ReqCtx } from './context';
import { generateDocument, type DocKind } from './media';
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
  if (m === 'POST' && path === '/admin/teacher-codes') return addTeacherCode(c);
  if (m === 'POST' && path === '/admin/teacher-codes/disable') {
    const b = await readJson<{ code?: string }>(c.req);
    const r = await c.db.prepare('UPDATE teacher_codes SET active = 0 WHERE code_hash = ?').bind(await teacherCodeHash(c.env, str(b.code, 'code', 4, 40))).run();
    return json({ ok: r.meta.changes === 1 });
  }
  if (m === 'GET' && path === '/admin/teacher-codes') {
    const { results } = await c.db.prepare('SELECT label, active, expires_at, uses, created_at FROM teacher_codes ORDER BY created_at DESC').all();
    return json({ codes: results });
  }
  if (m === 'POST' && path === '/admin/config') return setConfig(c);
  if (m === 'POST' && path === '/admin/smalltalk') return addSmallTalk(c);
  // Work made in advance is paid from the one-time budget, never from the students' daily budget.
  const oneTime: ReqCtx = { ...c, ledger: { key: ONE_TIME, capUsd: Math.min(c.cfg.one_time_budget_usd, HARD_MAX_ONE_TIME_USD) } };
  if (m === 'POST' && path === '/admin/embed') return embedBook(oneTime);
  if (m === 'POST' && path === '/admin/pregenerate') return pregenerate(oneTime);
  if (m === 'POST' && path === '/admin/model-test') return modelTest(oneTime);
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
    else if (r.step === 'model' || r.step === 'model_followup' || r.step === 'image_new' || r.step === 'document_new') d.paid += r.count;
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
        (SELECT COUNT(*) FROM passages s WHERE s.book_id = b.id AND s.embedding IS NULL) AS passages_not_embedded,
        (SELECT COUNT(*) FROM answers a WHERE a.book_id = b.id AND a.kind = 'exercise' AND a.status IN ('live','approved')) AS exercise_answers,
        (SELECT COUNT(*) FROM answers a WHERE a.book_id = b.id AND a.kind = 'chat' AND a.status IN ('live','approved')) AS saved_chat_answers
       FROM books b ORDER BY b.class_id, b.subject_id`,
    )
    .all();
  return json({ books: results });
}

async function addTeacherCode(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ code?: string; label?: string; expiresAt?: string }>(c.req);
  const code = str(b.code, 'code', 6, 40);
  const expires = b.expiresAt ? Date.parse(b.expiresAt) : null;
  await c.db
    .prepare('INSERT OR REPLACE INTO teacher_codes (code_hash, label, active, expires_at, uses, created_at) VALUES (?, ?, 1, ?, 0, ?)')
    .bind(await teacherCodeHash(c.env, code), (b.label ?? '').slice(0, 80), Number.isFinite(expires) ? expires : null, Date.now())
    .run();
  return json({ ok: true });
}

const CONFIG_KEYS = new Set([
  'chat_model', 'backup_model', 'image_model', 'embed_model', 'daily_cap_usd', 'arl_mode', 'arl_timeout_ms', 'match_threshold',
  'one_time_budget_usd', 'search_high', 'search_low', 'student_images_per_day', 'teacher_images_per_day', 'chat_per_minute', 'chat_per_day',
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
  const { results } = await c.db.prepare('SELECT id, text FROM passages WHERE book_id = ? AND embedding IS NULL LIMIT ?').bind(bookId, batch).all<{ id: number; text: string }>();
  if (results.length) {
    try {
      const vecs = await embedMany(c, results.map((r) => r.text.slice(0, 2000)));
      await c.db.batch(results.map((r, i) => c.db.prepare('UPDATE passages SET embedding = ? WHERE id = ?').bind(quantize(vecs[i]!), r.id)));
    } catch (e) {
      if (e instanceof CapReached) return json({ ok: false, code: 'limit', message: 'One-time budget used up' }, 429);
      throw e;
    }
  }
  clearSearchCache(bookId);
  const left = await c.db.prepare('SELECT COUNT(*) AS n FROM passages WHERE book_id = ? AND embedding IS NULL').bind(bookId).first<{ n: number }>();
  return json({ ok: true, done: results.length, remaining: left?.n ?? 0 });
}

/**
 * Makes content in advance, a few items per call (run repeatedly):
 *   kind 'answers'   : an answer for every exercise question without one
 *   kind 'documents' : worksheet, test, lesson plan per chapter
 *   kind 'pictures'  : one picture per chapter
 * dryRun: true only counts what is missing.
 */
async function pregenerate(c: ReqCtx): Promise<Response> {
  const b = await readJson<{ bookId?: string; kind?: string; limit?: number; dryRun?: boolean; lang?: string }>(c.req);
  const book = await getBook(c.db, str(b.bookId, 'bookId', 1, 80));
  if (!book) throw new HttpError(404, 'no_book', 'Book not found');
  const limit = Math.min(Math.max(Number(b.limit) || 5, 1), 20);
  const lang: Lang = b.lang === 'ur' ? 'ur' : b.lang === 'en' ? 'en' : book.language;

  if (b.kind === 'answers') {
    const { results } = await c.db
      .prepare(
        `SELECT q.printed_page, q.number, q.text FROM questions q
         WHERE q.book_id = ?1 AND NOT EXISTS (
           SELECT 1 FROM answers a WHERE a.book_id = q.book_id AND a.kind = 'exercise' AND a.printed_page = q.printed_page
             AND a.question_no = q.number AND a.lang = ?2 AND a.status IN ('live','approved') AND a.book_text_version = ?3)
         ORDER BY q.printed_page, q.number LIMIT ?4`,
      )
      .bind(book.id, lang, book.textVersion, b.dryRun ? 100000 : limit)
      .all<{ printed_page: number; number: string; text: string }>();
    if (b.dryRun) return json({ ok: true, missing: results.length });
    const made: { page: number; q: string; usd: number }[] = [];
    for (const q of results) {
      try {
        const [vec] = await embedMany(c, [q.text]);
        const v = vec ? Float32Array.from(vec) : null;
        const pagePs = await pagePassages(c.db, book.id, q.printed_page);
        const found = await searchBook(c.db, book.id, q.text, v, 3);
        const seen = new Set<number>();
        const passages = [...pagePs.slice(0, 1), ...found.passages].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, 3);
        const sys = systemPrompt(book, lang, passages, c.cfg.max_answer_words, `Answer book question ${q.number} on page ${q.printed_page} fully, like a model answer for the exercise.`);
        const r = await completeAnswer(c, buildMessages(sys, [], q.text, c.cfg.chat_model), maxTokensFor(lang, c.cfg.max_answer_words, false));
        if (r.text.trim().length > 10 && !r.text.includes('NOT_IN_BOOK')) {
          await saveExerciseAnswer(c.db, { bookId: book.id, lang, page: q.printed_page, qno: q.number, question: q.text, answer: r.text.trim(), model: r.model, textVersion: book.textVersion, vec: v });
        }
        made.push({ page: q.printed_page, q: q.number, usd: r.costUsd });
      } catch (e) {
        if (e instanceof CapReached) return json({ ok: false, code: 'limit', made });
        throw e;
      }
    }
    return json({ ok: true, made, remainingApprox: Math.max(0, results.length - made.length) });
  }

  if (b.kind === 'documents') {
    const docLang = lang === 'ur' ? 'ur' : 'en';
    const { results: chapters } = await c.db.prepare('SELECT number, title FROM chapters WHERE book_id = ? ORDER BY number').bind(book.id).all<{ number: number; title: string }>();
    const kinds: DocKind[] = ['worksheet', 'test', 'lesson_plan'];
    const missing: { number: number; title: string; kind: DocKind }[] = [];
    for (const ch of chapters) {
      for (const k of kinds) {
        const has = await c.db.prepare('SELECT 1 FROM documents WHERE book_id = ? AND chapter = ? AND kind = ? AND lang = ?').bind(book.id, ch.number, k, docLang).first();
        if (!has) missing.push({ ...ch, kind: k });
      }
    }
    if (b.dryRun) return json({ ok: true, missing: missing.length });
    const made: string[] = [];
    for (const job of missing.slice(0, Math.min(limit, 5))) {
      try {
        const doc = await generateDocument(c, book, job, job.kind, docLang);
        if (doc) {
          await c.db
            .prepare('INSERT OR REPLACE INTO documents (book_id, chapter, kind, lang, body, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(book.id, job.number, job.kind, docLang, JSON.stringify(doc), c.cfg.chat_model, Date.now())
            .run();
          made.push(`${job.number}:${job.kind}`);
        }
      } catch (e) {
        if (e instanceof CapReached) return json({ ok: false, code: 'limit', made });
        throw e;
      }
    }
    return json({ ok: true, made, remaining: missing.length - made.length });
  }

  if (b.kind === 'pictures') {
    const { results: chapters } = await c.db
      .prepare("SELECT c.number, c.title FROM chapters c WHERE c.book_id = ? AND NOT EXISTS (SELECT 1 FROM images i WHERE i.book_id = c.book_id AND i.chapter = c.number AND i.kind = 'chapter') ORDER BY c.number")
      .bind(book.id)
      .all<{ number: number; title: string }>();
    if (b.dryRun) return json({ ok: true, missing: chapters.length });
    const made: number[] = [];
    for (const ch of chapters.slice(0, limit)) {
      try {
        const prompt = `${ch.title} (${book.labelEn})`;
        const img = await makeImage(c, `Clear, friendly educational illustration for a school textbook chapter about: ${ch.title}. Simple shapes, soft colours, white background, suitable for children. No text, no letters.`);
        const [vec] = await embedMany(c, [ch.title]);
        const id = crypto.randomUUID().replace(/-/g, '');
        await c.db
          .prepare("INSERT INTO images (id, book_id, chapter, kind, prompt, prompt_norm, mime, data, embedding, created_at) VALUES (?, ?, ?, 'chapter', ?, ?, ?, ?, ?, ?)")
          .bind(id, book.id, ch.number, prompt, normalize(ch.title), img.mime, img.bytes, vec ? quantize(vec) : null, Date.now())
          .run();
        made.push(ch.number);
      } catch (e) {
        if (e instanceof CapReached) return json({ ok: false, code: 'limit', made });
        throw e;
      }
    }
    return json({ ok: true, made, remaining: chapters.length - made.length });
  }
  throw new HttpError(400, 'bad_request', 'kind must be answers, documents or pictures');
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
