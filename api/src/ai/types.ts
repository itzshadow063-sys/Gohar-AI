export interface ChatMsg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Usage {
  inTokens: number;
  outTokens: number;
  /** true when the provider reported the numbers; false when we estimated them */
  measured: boolean;
}

export interface ChatStream {
  /** Visible answer text, piece by piece. */
  chunks: AsyncIterable<string>;
  /** Resolves after the stream ends. */
  usage(): Usage | null;
}

export interface AiClient {
  embed(model: string, texts: string[]): Promise<number[][]>;
  /** think: let the model check its work before answering (slower; maths and book exercises). */
  chatStream(model: string, messages: ChatMsg[], maxTokens: number, think?: boolean): Promise<ChatStream>;
  chat(model: string, messages: ChatMsg[], maxTokens: number, think?: boolean): Promise<{ text: string; usage: Usage | null }>;
  /** Speech to text. audio = base64 of a short recording. */
  transcribe(model: string, audioBase64: string, opts: { language?: string; prompt?: string }): Promise<{ text: string; language?: string }>;
}

/**
 * No money for this AI call. reason 'budget': our own daily limit (or the one-time
 * budget) is used up. reason 'credits': Cloudflare refused the call because the free
 * daily amount and the prepaid AI credits are used up. Students see the same friendly
 * "daily limit" message either way; the owner page shows which one happened.
 */
export class CapReached extends Error {
  constructor(readonly reason: 'budget' | 'credits' = 'budget') {
    super(reason === 'credits' ? 'Cloudflare AI credits used up' : 'daily AI limit reached');
  }
}

/**
 * Cloudflare's "no money left" errors: 3036 = the free daily amount is used up (free plan);
 * 402 / "insufficient" / "credit" / "balance" = the prepaid AI Gateway credits are used up.
 * Busy-model errors (3040, "capacity") are NOT included: those try the backup model instead.
 */
export function isOutOfAiCredit(e: unknown): boolean {
  const x = e as { message?: unknown; status?: unknown; code?: unknown } | null;
  if (!x) return false;
  if (x.status === 402 || x.code === 3036 || x.code === 402) return true;
  const msg = typeof x.message === 'string' ? x.message : String(e);
  return /\b3036\b|daily free allocation|\b402\b|payment required|insufficient (funds|credits?|balance)|out of credits?|credit balance|no credits?/i.test(msg);
}
