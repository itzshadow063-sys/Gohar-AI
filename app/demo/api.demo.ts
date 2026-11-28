/**
 * DEMO ONLY: replaces src/lib/api.ts in the demo build (scripts/build-demo.sh).
 * Same exports as the real API client, but everything is answered inside the page
 * from the sample books, so nothing is sent anywhere.
 */
import { demoAnswer, demoCatalog } from '../demo/engine';
import { ApiError, type Catalog, type ChatHandlers } from './apiTypes';

export * from './apiTypes';

export const DEMO = true;

export function setIdentity(_id: string): void {
  /* nothing to remember in the demo */
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const api = {
  catalog: async (): Promise<Catalog> => {
    await wait(150);
    return demoCatalog();
  },
  appVersion: async () => ({ latest: '1.0.0', updateAvailable: false, mustUpdate: false, url: '' }),
  report: async (_p: { bookId: string; answerRef: number | null; question: string; answer: string; reason: string }) => {
    await wait(300);
    return { ok: true };
  },
  transcribe: async (p: { bookId: string; audio: string; seconds: number; uiLang: string }): Promise<{ ok: boolean; text: string }> => {
    await wait(600);
    const message = p.uiLang === 'ur' ? 'آواز سے سوال اصل ایپ میں کام کرتا ہے۔ اس ڈیمو میں لکھ کر پوچھیں۔' : 'Voice questions work in the live app. In this demo, please type your question.';
    throw new ApiError('http', 501, 'demo', message, { message });
  },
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
