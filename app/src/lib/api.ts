import { fetch as expoFetch } from 'expo/fetch';
import { API_URL, APP_VERSION, PLATFORM } from './config';
import { SseParser } from './sse';

/** Shapes returned by the Gohar AI API. */
export interface Label {
  en: string;
  ur: string;
}
export interface CatalogBook {
  id: string;
  syllabus: Label;
  title: Label;
  language: string;
}
export interface CatalogSubject {
  id: string;
  label: Label;
  icon: string;
  books: CatalogBook[];
}
export interface CatalogClass {
  id: string;
  label: Label;
  subjects: CatalogSubject[];
}
export interface Catalog {
  classes: CatalogClass[];
}

export type DocKind = 'worksheet' | 'test' | 'lesson_plan';
export interface DocItem {
  text: string;
  answer?: string;
  options?: string[];
  marks?: number;
}
export interface DocBody {
  kind: DocKind;
  title: string;
  subtitle: string;
  lang: 'en' | 'ur';
  totalMarks?: number;
  sections: { heading: string; instructions?: string; items: DocItem[] }[];
}

export class ApiError extends Error {
  constructor(
    public kind: 'offline' | 'server' | 'http',
    public status: number,
    public code: string,
    message: string,
    public body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

let deviceId = '';
let teacherToken = '';

export function setIdentity(id: string, token: string | null): void {
  deviceId = id;
  teacherToken = token ?? '';
}

function headers(json = true): Record<string, string> {
  const h: Record<string, string> = { 'x-device-id': deviceId, 'x-app-version': `${PLATFORM}-${APP_VERSION}` };
  if (json) h['content-type'] = 'application/json';
  if (teacherToken) h.authorization = `Bearer ${teacherToken}`;
  return h;
}

function withTimeout(ms: number, outer?: AbortSignal): { signal: AbortSignal; clear: () => void } {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const onAbort = () => ctrl.abort();
  outer?.addEventListener('abort', onAbort);
  return {
    signal: ctrl.signal,
    clear: () => {
      clearTimeout(t);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** JSON request with a timeout and a few retries for network failures (never for errors the server reports). */
async function request<T>(path: string, init: { method?: string; body?: unknown; timeoutMs?: number; retries?: number } = {}): Promise<T> {
  const retries = init.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const t = withTimeout(init.timeoutMs ?? 20_000);
    try {
      const res = await expoFetch(`${API_URL}${path}`, {
        method: init.method ?? 'GET',
        headers: headers(init.body !== undefined),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: t.signal,
      });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        /* not JSON */
      }
      if (!res.ok) {
        if (res.status >= 500 && attempt < retries) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        throw new ApiError(res.status >= 500 ? 'server' : 'http', res.status, String(data.code ?? 'error'), String(data.message ?? 'Request failed'), data);
      }
      return data as T;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      lastErr = e;
      if (attempt < retries) await sleep(800 * (attempt + 1));
    } finally {
      t.clear();
    }
  }
  throw new ApiError('offline', 0, 'offline', lastErr instanceof Error ? lastErr.message : 'Network error');
}

export const api = {
  catalog: () => request<Catalog>('/v1/catalog'),
  appVersion: () =>
    request<{ latest: string; updateAvailable: boolean; mustUpdate: boolean; url: string }>(`/v1/app-version?platform=${PLATFORM}&version=${APP_VERSION}`, { retries: 0 }),
  chapters: (bookId: string) => request<{ chapters: { number: number; title: string }[] }>(`/v1/chapters?bookId=${encodeURIComponent(bookId)}`),
  report: (p: { bookId: string; answerRef: number | null; question: string; answer: string; reason: string }) =>
    request<{ ok: boolean }>('/v1/report', { method: 'POST', body: p }),
  unlockTeacher: (code: string) => request<{ ok: boolean; token: string }>('/v1/teacher/unlock', { method: 'POST', body: { code }, retries: 0 }),
  image: (p: { bookId: string; prompt: string; uiLang: string }) =>
    request<{ ok: boolean; id: string; url: string; source: string; left?: number }>('/v1/image', { method: 'POST', body: p, timeoutMs: 60_000, retries: 0 }),
  document: (p: { bookId: string; chapter: number; kind: DocKind; lang: string }) =>
    request<{ ok: boolean; source: string; document: DocBody }>('/v1/document', { method: 'POST', body: p, timeoutMs: 90_000, retries: 0 }),
  imageUrl: (path: string) => (path.startsWith('http') ? path : `${API_URL}${path}`),
};

export interface ChatHandlers {
  onMeta(source: string, lang: string): void;
  onDelta(text: string): void;
  onReplace(text: string): void;
  onSuggest(items: string[]): void;
  onDone(source: string, answerRef: number | null): void;
}

/**
 * Streams an answer. Resolves when the answer is complete.
 * Rejects with ApiError('offline') when the phone could not reach the server,
 * or ApiError('server') when the server failed. One automatic retry is made
 * only if nothing was received yet (so an answer is never paid for twice).
 */
export async function streamChat(
  body: { bookId: string; message: string; history: { role: 'user' | 'assistant'; text: string }[]; uiLang: string },
  h: ChatHandlers,
  outer?: AbortSignal,
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let received = false;
    const t = withTimeout(45_000, outer);
    try {
      const res = await expoFetch(`${API_URL}/v1/chat`, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal: t.signal });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
        throw new ApiError(res.status >= 500 ? 'server' : 'http', res.status, data.code ?? 'error', data.message ?? 'Request failed');
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      const parser = new SseParser();
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        received = true;
        for (const ev of parser.push(dec.decode(value, { stream: true }))) {
          const d = JSON.parse(ev.data) as Record<string, unknown>;
          if (ev.event === 'meta') h.onMeta(String(d.source), String(d.lang));
          else if (ev.event === 'delta') h.onDelta(String(d.t ?? ''));
          else if (ev.event === 'replace') h.onReplace(String(d.t ?? ''));
          else if (ev.event === 'suggest') h.onSuggest((d.items as string[]) ?? []);
          else if (ev.event === 'done') {
            finished = true;
            h.onDone(String(d.source), typeof d.answerRef === 'number' ? d.answerRef : null);
          } else if (ev.event === 'error') throw new ApiError('server', 500, String(d.code ?? 'server'), String(d.message ?? ''));
        }
      }
      if (!finished) throw new ApiError('offline', 0, 'cut', 'The connection was cut');
      return;
    } catch (e) {
      if (outer?.aborted) throw new ApiError('offline', 0, 'aborted', 'Stopped');
      const err = e instanceof ApiError ? e : new ApiError('offline', 0, 'offline', e instanceof Error ? e.message : 'Network error');
      if (!received && err.kind === 'offline' && attempt === 0) {
        await sleep(1500);
        continue;
      }
      throw err;
    } finally {
      t.clear();
    }
  }
}
