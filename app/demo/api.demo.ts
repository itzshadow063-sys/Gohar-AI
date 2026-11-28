/**
 * DEMO ONLY: replaces src/lib/api.ts in the demo build (scripts/build-demo.sh).
 * Same exports as the real API client, but everything is answered inside the page
 * from the sample books, so nothing is sent anywhere.
 */
import { demoAnswer, demoCatalog, demoChapters, demoDocument, demoImage } from '../demo/engine';
import { ApiError, type Catalog, type ChatHandlers, type DocBody, type DocKind } from './apiTypes';

export * from './apiTypes';

export const DEMO = true;
export const DEMO_TEACHER_CODE = 'GOHAR-DEMO';

let teacher = false;
export function setIdentity(_id: string, token: string | null): void {
  teacher = token === 'demo-teacher-token';
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const api = {
  catalog: async (): Promise<Catalog> => {
    await wait(150);
    return demoCatalog();
  },
  appVersion: async () => ({ latest: '1.0.0', updateAvailable: false, mustUpdate: false, url: '' }),
  chapters: async (bookId: string) => ({ chapters: demoChapters(bookId) }),
  report: async (_p: { bookId: string; answerRef: number | null; question: string; answer: string; reason: string }) => {
    await wait(300);
    return { ok: true };
  },
  unlockTeacher: async (code: string) => {
    await wait(400);
    if (code.trim().toUpperCase().replace(/\s+/g, '-') !== DEMO_TEACHER_CODE) {
      throw new ApiError('http', 401, 'wrong_code', 'Wrong code', { triesLeft: 4 });
    }
    return { ok: true, token: 'demo-teacher-token' };
  },
  image: async (p: { bookId: string; prompt: string; uiLang: string }) => {
    await wait(1200);
    const r = demoImage(p.bookId, p.prompt, p.uiLang === 'ur' ? 'ur' : 'en');
    if (!r.ok) throw new ApiError('http', r.code === 'quota' ? 429 : 422, r.code, r.message, { message: r.message });
    return { ok: true, id: 'demo', url: r.url, source: 'new' };
  },
  document: async (p: { bookId: string; chapter: number; kind: DocKind; lang: string }): Promise<{ ok: boolean; source: string; document: DocBody }> => {
    await wait(900);
    if (!teacher) throw new ApiError('http', 403, 'teacher_only', 'Teacher mode is needed', {});
    const d = demoDocument(p.bookId, p.chapter, p.kind, p.lang === 'ur' ? 'ur' : 'en');
    if (!d) throw new ApiError('http', 404, 'no_chapter', 'Chapter not found', { message: 'Chapter not found' });
    return { ok: true, source: 'saved', document: d };
  },
  imageUrl: (path: string) => path,
};

export async function streamChat(
  body: { bookId: string; message: string; history: { role: 'user' | 'assistant'; text: string }[]; uiLang: string },
  h: ChatHandlers,
): Promise<void> {
  await wait(350);
  const r = demoAnswer(body.bookId, body.message, body.history, body.uiLang === 'ur' ? 'ur' : 'en');
  h.onMeta(r.source, r.lang);
  const step = r.source === 'model' ? 6 : 24;
  for (let i = 0; i < r.text.length; i += step) {
    h.onDelta(r.text.slice(i, i + step));
    await wait(r.source === 'model' ? 22 : 8);
  }
  if (r.suggestions?.length) h.onSuggest(r.suggestions);
  h.onDone(r.source, null);
}
