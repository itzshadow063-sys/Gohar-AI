import type { Env } from '../env';
import { pkDay } from '../time';
import { sseToChunks, stripThink } from './stream';
import type { ChatMsg, ChatStream, Usage } from './types';

/**
 * ARL gateway (the owner's prompt-compression proxy).
 *
 * ASSUMED PROTOCOL — check against the real ARL repo before switching to
 * "active". Everything ARL-specific is in this one file.
 *   POST {ARL_URL}/v1/chat/completions   (OpenAI-compatible body)
 *   Authorization: Bearer {ARL_KEY}
 *   x-arl-provider: workers-ai
 *   Response: OpenAI-style stream (or JSON when stream=false).
 *   Token counts: headers x-arl-original-tokens / x-arl-sent-tokens, or
 *   usage.original_prompt_tokens / usage.prompt_tokens in the body.
 *
 * Modes (config key arl_mode):
 *   off     - never call ARL
 *   shadow  - students get the direct answer; the same request is ALSO sent to
 *             ARL in the background to measure the saving and compare answers
 *   active  - answers go through ARL; on any error or a slow start, we fall
 *             back straight to the model so a student always gets an answer
 */

export interface ArlTokens {
  original?: number;
  sent?: number;
}

function tokensFrom(res: Response, usage?: { original_prompt_tokens?: number; prompt_tokens?: number }): ArlTokens {
  const h = (n: string) => {
    const v = res.headers.get(n);
    return v && /^\d+$/.test(v) ? Number(v) : undefined;
  };
  return {
    original: h('x-arl-original-tokens') ?? usage?.original_prompt_tokens,
    sent: h('x-arl-sent-tokens') ?? h('x-arl-compressed-tokens') ?? usage?.prompt_tokens,
  };
}

function request(env: Env, model: string, messages: ChatMsg[], maxTokens: number, stream: boolean, signal: AbortSignal): Promise<Response> {
  return fetch(`${env.ARL_URL.replace(/\/$/, '')}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.ARL_KEY ?? ''}`,
      'x-arl-provider': 'workers-ai',
    },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, stream, temperature: 0.3 }),
    signal,
  });
}

export function arlConfigured(env: Env): boolean {
  return !!env.ARL_URL && /^https:\/\//.test(env.ARL_URL) && !!env.ARL_KEY;
}

/** Active mode. Throws (so the caller falls back) on error or when ARL is slower than timeoutMs to start. */
export async function arlStream(
  env: Env,
  model: string,
  messages: ChatMsg[],
  maxTokens: number,
  timeoutMs: number,
): Promise<ChatStream & { tokens: ArlTokens }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('arl-timeout'), timeoutMs);
  let res: Response;
  try {
    res = await request(env, model, messages, maxTokens, true, ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || !res.body) throw new Error(`arl status ${res.status}`);
  const s = sseToChunks(res.body);
  return { ...s, tokens: tokensFrom(res) };
}

/** Shadow mode: one complete (non-streamed) call to measure tokens and keep ARL's answer for comparison. */
export async function arlComplete(
  env: Env,
  model: string,
  messages: ChatMsg[],
  maxTokens: number,
  timeoutMs: number,
): Promise<{ text: string; usage: Usage | null; tokens: ArlTokens }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('arl-timeout'), timeoutMs);
  try {
    const res = await request(env, model, messages, maxTokens, false, ctrl.signal);
    if (!res.ok) throw new Error(`arl status ${res.status}`);
    const j = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; original_prompt_tokens?: number };
    };
    const usage = j.usage?.prompt_tokens ? { inTokens: j.usage.prompt_tokens, outTokens: j.usage.completion_tokens ?? 0, measured: true } : null;
    return { text: stripThink(j.choices?.[0]?.message?.content ?? ''), usage, tokens: tokensFrom(res, j.usage) };
  } finally {
    clearTimeout(timer);
  }
}

export async function recordArl(
  db: D1Database,
  p: { ok: boolean; fallback: boolean; original?: number; sent?: number },
  now = Date.now(),
): Promise<void> {
  // Tokens are only counted when BOTH numbers were measured, so the saving shown is never a guess.
  const measured = p.original !== undefined && p.sent !== undefined;
  await db
    .prepare(
      `INSERT INTO arl_stats (day, calls, ok, fallbacks, original_input_tokens, sent_input_tokens)
       VALUES (?1, 1, ?2, ?3, ?4, ?5)
       ON CONFLICT(day) DO UPDATE SET calls = calls + 1, ok = ok + ?2, fallbacks = fallbacks + ?3,
         original_input_tokens = original_input_tokens + ?4, sent_input_tokens = sent_input_tokens + ?5`,
    )
    .bind(pkDay(now), p.ok ? 1 : 0, p.fallback ? 1 : 0, measured ? p.original : 0, measured ? p.sent : 0)
    .run();
}
