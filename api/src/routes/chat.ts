import { answerMessage, type Reply } from '../chat/pipeline';
import { R } from '../chat/replies';
import { getBook } from '../db/books';
import { hit } from '../db/rate';
import { logStep } from '../db/stats';
import type { HistoryItem } from '../env';
import { HttpError, readJson, str } from '../http';
import { detectLang } from '../text/normalize';
import { device, type ReqCtx } from './context';

interface ChatBody {
  bookId?: unknown;
  message?: unknown;
  history?: unknown;
  uiLang?: unknown;
}

const enc = new TextEncoder();
const ev = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

function cleanHistory(v: unknown): HistoryItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(-4)
    .filter((h): h is { role: string; text: string } => !!h && typeof h === 'object' && typeof (h as { text?: unknown }).text === 'string')
    .map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', text: h.text.slice(0, 2000) }) as HistoryItem);
}

/**
 * POST /v1/chat  ->  text/event-stream
 *   event: meta     {source, lang}
 *   event: delta    {t}            (answer text, piece by piece)
 *   event: replace  {t}            (replace everything shown so far)
 *   event: suggest  {items: []}    (tap-to-send suggestions)
 *   event: done     {source, answerRef?}
 *   event: error    {code, message}
 */
export async function chatRoute(c: ReqCtx): Promise<Response> {
  const body = await readJson<ChatBody>(c.req);
  const bookId = str(body.bookId, 'bookId', 1, 80);
  const message = str(body.message, 'message', 1, 1000);
  const uiLang = body.uiLang === 'ur' ? 'ur' : 'en';
  const history = cleanHistory(body.history);
  const dev = await device(c);
  const book = await getBook(c.db, bookId);
  if (!book) throw new HttpError(404, 'no_book', 'Book not found');

  const lang = detectLang(message) ?? uiLang;
  const minute = await hit(c.db, `chat-min:${dev.dKey}`, 60, c.cfg.chat_per_minute);
  const day = minute.ok ? await hit(c.db, `chat-day:${dev.dKey}`, 86_400, c.cfg.chat_per_day, Date.now() + 5 * 3600_000) : null;

  let early: Reply | null = null;
  if (!minute.ok) early = { source: 'rate', lang, text: R.rateLimited(lang) };
  else if (day && !day.ok) early = { source: 'rate', lang, text: R.dailyMessages(lang) };
  if (early) c.waitUntil(logStep(c.db, 'rate_limited'));

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const w = writable.getWriter();
  let clientGone = false;
  const send = async (chunk: Uint8Array) => {
    if (clientGone) return;
    try {
      await w.write(chunk);
    } catch {
      clientGone = true; // keep going: the answer is still finished and saved for others
    }
  };

  c.waitUntil(
    (async () => {
      try {
        const reply = early ?? (await answerMessage(c, book, { message, history, uiLang }, dev.role));
        await send(ev('meta', { source: reply.source, lang: reply.lang }));
        let source = reply.source;
        let answerRef = reply.answerRef;
        if (reply.text) await send(ev('delta', { t: reply.text }));
        if (reply.stream) {
          let shown = '';
          for await (const piece of reply.stream) {
            shown += piece;
            await send(ev('delta', { t: piece }));
          }
          const fin = (await reply.finalize?.(shown)) ?? {};
          if (fin.replaceText) await send(ev('replace', { t: fin.replaceText }));
          if (fin.source) source = fin.source;
          if (fin.answerRef) answerRef = fin.answerRef;
        }
        if (reply.suggestions?.length) await send(ev('suggest', { items: reply.suggestions }));
        await send(ev('done', { source, answerRef: answerRef ?? null }));
      } catch (e) {
        console.error('chat failed', e instanceof Error ? e.message : e);
        await logStep(c.db, 'error').catch(() => undefined);
        await send(ev('error', { code: 'server', message: R.serverError(lang) }));
      } finally {
        try {
          await w.close();
        } catch {
          /* already closed */
        }
      }
    })(),
  );

  return new Response(readable, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
