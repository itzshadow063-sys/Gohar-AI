import { CapReached, type RunCtx } from '../ai/runner';
import { R } from '../chat/replies';
import { getBook } from '../db/books';
import { hit } from '../db/rate';
import { reserve, settle } from '../db/spend';
import { logStep } from '../db/stats';
import { HttpError, json } from '../http';
import { device, type ReqCtx } from './context';

/** Longest recording accepted, and the most bytes (about 45 s of compressed speech). */
export const MAX_SECONDS = 45;
const MAX_BASE64 = 1_400_000;
const DEVANAGARI = /[ऀ-ॿ]/;

async function speechToText(rc: RunCtx, audio: string, seconds: number, language: string | undefined, prompt: string): Promise<string> {
  const model = rc.cfg.speech_model;
  const perMinute = rc.cfg.prices[model]?.in ?? 0.01;
  const cost = (Math.min(Math.max(seconds, 1), MAX_SECONDS) / 60) * perMinute;
  if (!(await reserve(rc.db, rc.cfg.daily_cap_usd, cost * 2))) throw new CapReached(); // room for one retry
  try {
    let r = await rc.ai.transcribe(model, audio, { language, prompt });
    let used = cost;
    // Spoken Urdu is sometimes written in Hindi letters: ask again for Urdu script.
    if (DEVANAGARI.test(r.text)) {
      r = await rc.ai.transcribe(model, audio, { language: 'ur', prompt });
      used += cost;
    }
    await settle(rc.db, cost * 2, used);
    return r.text;
  } catch (e) {
    await settle(rc.db, cost * 2, 0);
    throw e;
  }
}

/**
 * POST /v1/transcribe {bookId, audio: base64, seconds, uiLang}
 * -> {ok, text}. The app then sends the text as a normal question, so every
 * rule (page/question, saved answers, "only your book") applies to speech too.
 * The recording is not stored.
 */
export async function transcribeRoute(c: ReqCtx): Promise<Response> {
  const raw = await c.req.text();
  if (raw.length > MAX_BASE64 + 2000) throw new HttpError(413, 'too_long', 'Recording too long');
  let body: { bookId?: unknown; audio?: unknown; seconds?: unknown; uiLang?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    throw new HttpError(400, 'bad_json', 'Invalid JSON');
  }
  const audio = typeof body.audio === 'string' ? body.audio : '';
  if (!audio || audio.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(audio)) throw new HttpError(400, 'bad_audio', 'No recording');
  const seconds = Math.min(Number(body.seconds) || MAX_SECONDS, MAX_SECONDS);
  const uiLang = body.uiLang === 'ur' ? 'ur' : 'en';
  const dev = await device(c);
  const minute = await hit(c.db, `voice-min:${dev.dKey}`, 60, 6);
  const day = minute.ok ? await hit(c.db, `voice-day:${dev.dKey}`, 86_400, 60, Date.now() + 5 * 3600_000) : null;
  if (!minute.ok || (day && !day.ok)) return json({ ok: false, code: 'rate', message: R.rateLimited(uiLang) }, 429);

  const book = typeof body.bookId === 'string' ? await getBook(c.db, body.bookId) : null;
  // A hint with the book's words helps the speech model spell them right.
  const prompt = book ? `${book.titleEn}. ${book.labelEn}. Page, question, chapter. صفحہ، سوال، باب۔` : 'Page, question. صفحہ، سوال۔';
  try {
    const text = await speechToText(c, audio, seconds, uiLang === 'ur' ? 'ur' : undefined, prompt);
    await logStep(c.db, 'voice');
    return json({ ok: true, text: text.slice(0, 1000) });
  } catch (e) {
    if (e instanceof CapReached) {
      if (e.reason === 'credits') await logStep(c.db, 'no_credit');
      return json({ ok: false, code: 'limit', message: R.limitReached(uiLang) }, 429);
    }
    console.error('transcribe failed', e instanceof Error ? e.message : e);
    return json({ ok: false, code: 'voice_failed', message: uiLang === 'ur' ? 'آواز سمجھ نہیں آئی۔ دوبارہ بولیں یا لکھ کر پوچھیں۔' : "Sorry, I couldn't hear that. Please try again or type your question." }, 502);
  }
}
