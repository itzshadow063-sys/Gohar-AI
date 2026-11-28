import { markReported } from '../db/memory';
import { hit } from '../db/rate';
import { HttpError, json, readJson, str } from '../http';
import { device, type ReqCtx } from './context';

// ---------- GET /v1/catalog ----------

interface CatalogRow {
  book_id: string;
  syllabus: string;
  syllabus_ur: string;
  title_en: string;
  title_ur: string;
  language: string;
  class_id: string;
  c_en: string;
  c_ur: string;
  c_sort: number;
  subject_id: string;
  s_en: string;
  s_ur: string;
  icon: string;
  s_sort: number;
}

export interface Catalog {
  classes: {
    id: string;
    label: { en: string; ur: string };
    subjects: {
      id: string;
      label: { en: string; ur: string };
      icon: string;
      books: { id: string; syllabus: { en: string; ur: string }; title: { en: string; ur: string }; language: string }[];
    }[];
  }[];
}

export async function catalogRoute(c: ReqCtx): Promise<Response> {
  const { results } = await c.db
    .prepare(
      `SELECT b.id AS book_id, b.syllabus, b.syllabus_ur, b.title_en, b.title_ur, b.language,
              c.id AS class_id, c.label_en AS c_en, c.label_ur AS c_ur, c.sort AS c_sort,
              s.id AS subject_id, s.label_en AS s_en, s.label_ur AS s_ur, s.icon, s.sort AS s_sort
       FROM books b JOIN classes c ON c.id = b.class_id JOIN subjects s ON s.id = b.subject_id
       WHERE b.active = 1
       ORDER BY c.sort, s.sort, b.sort, b.syllabus`,
    )
    .all<CatalogRow>();
  const out: Catalog = { classes: [] };
  for (const r of results) {
    let cls = out.classes.find((x) => x.id === r.class_id);
    if (!cls) out.classes.push((cls = { id: r.class_id, label: { en: r.c_en, ur: r.c_ur }, subjects: [] }));
    let sub = cls.subjects.find((x) => x.id === r.subject_id);
    if (!sub) cls.subjects.push((sub = { id: r.subject_id, label: { en: r.s_en, ur: r.s_ur }, icon: r.icon, books: [] }));
    sub.books.push({
      id: r.book_id,
      syllabus: { en: r.syllabus, ur: r.syllabus_ur || r.syllabus },
      title: { en: r.title_en, ur: r.title_ur },
      language: r.language,
    });
  }
  return json(out, 200, { 'cache-control': 'public, max-age=300' });
}

// ---------- GET /v1/app-version ----------

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export function appVersionRoute(c: ReqCtx): Response {
  const p = c.url.searchParams.get('platform');
  const platform = p === 'android' || p === 'ios' ? p : 'web';
  const current = c.url.searchParams.get('version') ?? '0.0.0';
  const info = c.cfg.app_version;
  const cache = { 'cache-control': 'public, max-age=300' };
  if (platform !== 'web') {
    const a = info[platform] ?? { latest: '0.0.0', minimum: '0.0.0', url: '' };
    return json(
      {
        latest: a.latest,
        minimum: a.minimum,
        url: a.url,
        updateAvailable: compareVersions(a.latest, current) > 0 && !!a.url,
        mustUpdate: compareVersions(a.minimum, current) > 0 && !!a.url,
      },
      200,
      cache,
    );
  }
  return json({ latest: info.web.latest, updateAvailable: compareVersions(info.web.latest, current) > 0, mustUpdate: false, url: '' }, 200, cache);
}

// ---------- POST /v1/report ----------

export async function reportRoute(c: ReqCtx): Promise<Response> {
  const body = await readJson<{ bookId?: unknown; answerRef?: unknown; question?: unknown; answer?: unknown; reason?: unknown }>(c.req);
  const dev = await device(c);
  const r = await hit(c.db, `report:${dev.dKey}`, 86_400, 20, Date.now() + 5 * 3600_000);
  if (!r.ok) throw new HttpError(429, 'rate', 'Too many reports today');
  const bookId = str(body.bookId, 'bookId', 1, 80);
  const question = str(body.question, 'question', 1, 2000);
  const answer = str(body.answer, 'answer', 1, 8000);
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 300) : '';
  const answerRef = typeof body.answerRef === 'number' && Number.isInteger(body.answerRef) ? body.answerRef : null;
  await c.db
    .prepare('INSERT INTO reports (answer_id, book_id, question, answer, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(answerRef, bookId, question, answer, reason, Date.now())
    .run();
  if (answerRef) await markReported(c.db, answerRef);
  return json({ ok: true });
}
