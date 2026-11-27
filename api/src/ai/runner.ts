import type { Config } from '../config';
import { chatCostUsd, EMBED_HEADROOM_USD, embedCostUsd, imageCostUsd, reserve, settle, type Ledger } from '../db/spend';
import type { Env } from '../env';
import { estimateTokens } from '../text/normalize';
import { pkDay } from '../time';
import { arlComplete, arlConfigured, arlStream, recordArl } from './arl';
import { FakeAiClient } from './fake';
import type { AiClient, ChatMsg, Usage } from './types';
import { WorkersAiClient } from './workers';
import { unit } from '../vectors';

/**
 * Every paid AI call goes through here, so the daily spending cap is checked
 * every time and nothing can bypass it.
 */

export interface RunCtx {
  env: Env;
  db: D1Database;
  ai: AiClient;
  cfg: Config;
  waitUntil(p: Promise<unknown>): void;
  /** Set for work made in advance: paid from the one-time budget instead of the daily one. */
  ledger?: Ledger;
}

let fakeSingleton: FakeAiClient | null = null;

export function getAi(env: Env): AiClient {
  if (env.AI_FAKE === '1' && env.ENVIRONMENT !== 'production') {
    fakeSingleton ??= new FakeAiClient();
    return fakeSingleton;
  }
  return new WorkersAiClient(env.AI);
}

export class CapReached extends Error {
  constructor() {
    super('daily AI limit reached');
  }
}

function inTokens(messages: ChatMsg[]): number {
  return messages.reduce((n, m) => n + estimateTokens(m.content) + 4, 0);
}

/** Embedding the student's question. Costs about a millionth of a dollar. */
export async function embedOne(rc: RunCtx, text: string): Promise<Float32Array | null> {
  const t = estimateTokens(text);
  const cost = embedCostUsd(rc.cfg.prices, rc.cfg.embed_model, t);
  if (!(await reserve(rc.db, rc.cfg.daily_cap_usd, cost, Date.now(), EMBED_HEADROOM_USD, rc.ledger))) return null;
  try {
    const [v] = await rc.ai.embed(rc.cfg.embed_model, [text.slice(0, 2000)]);
    return v ? unit(v) : null;
  } catch {
    await settle(rc.db, cost, 0, Date.now(), rc.ledger);
    return null;
  }
}

export async function embedMany(rc: RunCtx, texts: string[]): Promise<number[][]> {
  const t = texts.reduce((n, x) => n + estimateTokens(x), 0);
  const cost = embedCostUsd(rc.cfg.prices, rc.cfg.embed_model, t);
  if (!(await reserve(rc.db, rc.cfg.daily_cap_usd, cost, Date.now(), 0, rc.ledger))) throw new CapReached();
  try {
    return await rc.ai.embed(rc.cfg.embed_model, texts);
  } catch (e) {
    await settle(rc.db, cost, 0, Date.now(), rc.ledger);
    throw e;
  }
}

export interface StreamResult {
  chunks: AsyncIterable<string>;
  /** Call after the chunks are read: settles the money and returns what was used. */
  finish(fullText: string): Promise<{ usage: Usage; model: string; costUsd: number; via: 'direct' | 'arl' }>;
}

/**
 * Streams an answer. Order: ARL (only in active mode) -> chat model -> backup model.
 * Throws CapReached when the day's budget cannot cover the call.
 */
export async function streamAnswer(rc: RunCtx, messages: ChatMsg[], maxTokens: number, shadowQuestion?: string): Promise<StreamResult> {
  const { cfg, env, db } = rc;
  const inEst = inTokens(messages);
  const models = [cfg.chat_model, cfg.backup_model].filter((m, i, a) => m && a.indexOf(m) === i);
  const reserved = Math.max(...models.map((m) => chatCostUsd(cfg.prices, m, inEst, maxTokens)));
  if (!(await reserve(db, cfg.daily_cap_usd, reserved))) throw new CapReached();

  let model = cfg.chat_model;
  let via: 'direct' | 'arl' = 'direct';
  let stream: { chunks: AsyncIterable<string>; usage(): Usage | null } | null = null;

  if (cfg.arl_mode === 'active' && arlConfigured(env)) {
    try {
      const s = await arlStream(env, model, messages, maxTokens, cfg.arl_timeout_ms);
      stream = s;
      via = 'arl';
      rc.waitUntil(recordArl(db, { ok: true, fallback: false, original: s.tokens.original, sent: s.tokens.sent }));
    } catch {
      rc.waitUntil(recordArl(db, { ok: false, fallback: true }));
    }
  }

  if (!stream) {
    let lastErr: unknown;
    for (const m of models) {
      try {
        stream = await rc.ai.chatStream(m, messages, maxTokens);
        model = m;
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!stream) {
      await settle(db, reserved, 0);
      throw lastErr instanceof Error ? lastErr : new Error('model unavailable');
    }
  }

  const s = stream;
  return {
    chunks: s.chunks,
    async finish(fullText: string) {
      const usage = s.usage() ?? { inTokens: inEst, outTokens: estimateTokens(fullText), measured: false };
      const costUsd = chatCostUsd(cfg.prices, model, usage.inTokens, usage.outTokens);
      await settle(db, reserved, costUsd);
      if (via === 'direct' && cfg.arl_mode === 'shadow' && arlConfigured(env) && shadowQuestion) {
        rc.waitUntil(runShadow(rc, model, messages, maxTokens, shadowQuestion, fullText, usage));
      }
      return { usage, model, costUsd, via };
    },
  };
}

/** Shadow mode: the same request through ARL, in the background, inside the same spending cap. */
async function runShadow(
  rc: RunCtx,
  model: string,
  messages: ChatMsg[],
  maxTokens: number,
  question: string,
  directAnswer: string,
  directUsage: Usage,
): Promise<void> {
  const { db, cfg, env } = rc;
  const reserved = chatCostUsd(cfg.prices, model, directUsage.inTokens, maxTokens);
  if (!(await reserve(db, cfg.daily_cap_usd, reserved))) return;
  try {
    const r = await arlComplete(env, model, messages, maxTokens, Math.max(cfg.arl_timeout_ms * 4, 10_000));
    const sent = r.tokens.sent ?? r.usage?.inTokens;
    const original = directUsage.measured ? directUsage.inTokens : r.tokens.original;
    await settle(db, reserved, chatCostUsd(cfg.prices, model, sent ?? directUsage.inTokens, r.usage?.outTokens ?? estimateTokens(r.text)));
    await recordArl(db, { ok: true, fallback: false, original, sent });
    await db
      .prepare(
        `INSERT INTO arl_shadow (day, model, question, direct_answer, arl_answer, direct_in_tokens, arl_original_tokens, arl_sent_tokens, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(pkDay(), model, question.slice(0, 1000), directAnswer, r.text, directUsage.measured ? directUsage.inTokens : null, original ?? null, sent ?? null, Date.now())
      .run();
  } catch {
    await settle(db, reserved, 0);
    await recordArl(db, { ok: false, fallback: false });
  }
}

/** One complete answer (documents, pre-made answers, model test). */
export async function completeAnswer(
  rc: RunCtx,
  messages: ChatMsg[],
  maxTokens: number,
  modelOverride?: string,
): Promise<{ text: string; model: string; usage: Usage; costUsd: number }> {
  const { cfg, db } = rc;
  const inEst = inTokens(messages);
  const models = modelOverride ? [modelOverride] : [cfg.chat_model, cfg.backup_model].filter((m, i, a) => a.indexOf(m) === i);
  const reserved = Math.max(...models.map((m) => chatCostUsd(cfg.prices, m, inEst, maxTokens)));
  if (!(await reserve(db, cfg.daily_cap_usd, reserved, Date.now(), 0, rc.ledger))) throw new CapReached();
  let lastErr: unknown;
  for (const m of models) {
    try {
      const r = await rc.ai.chat(m, messages, maxTokens);
      const usage = r.usage ?? { inTokens: inEst, outTokens: estimateTokens(r.text), measured: false };
      const costUsd = chatCostUsd(cfg.prices, m, usage.inTokens, usage.outTokens);
      await settle(db, reserved, costUsd, Date.now(), rc.ledger);
      return { text: r.text, model: m, usage, costUsd };
    } catch (e) {
      lastErr = e;
    }
  }
  await settle(db, reserved, 0, Date.now(), rc.ledger);
  throw lastErr instanceof Error ? lastErr : new Error('model unavailable');
}

export const IMAGE_STEPS = 4;
export const IMAGE_SIZE = 1024;

export async function makeImage(rc: RunCtx, prompt: string): Promise<{ bytes: Uint8Array; mime: string; costUsd: number }> {
  const { cfg, db } = rc;
  const cost = imageCostUsd(cfg.prices, cfg.image_model, IMAGE_SIZE, IMAGE_SIZE, IMAGE_STEPS);
  if (!(await reserve(db, cfg.daily_cap_usd, cost, Date.now(), 0, rc.ledger))) throw new CapReached();
  try {
    const img = await rc.ai.image(cfg.image_model, prompt, IMAGE_STEPS);
    return { ...img, costUsd: cost };
  } catch (e) {
    await settle(db, cost, 0, Date.now(), rc.ledger);
    throw e;
  }
}
