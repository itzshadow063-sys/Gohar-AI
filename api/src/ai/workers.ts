import { sseToChunks, stripThink } from './stream';
import { CapReached, isOutOfAiCredit, type AiClient, type ChatMsg, type ChatStream, type Usage } from './types';

type RawAi = { run(model: string, inputs: unknown, options?: unknown): Promise<unknown> };

function readUsage(u: unknown): Usage | null {
  const x = u as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  if (!x || (!x.prompt_tokens && !x.completion_tokens)) return null;
  return { inTokens: x.prompt_tokens ?? 0, outTokens: x.completion_tokens ?? 0, measured: true };
}

/**
 * Model-specific settings. These models "think" before answering. Left on with a short token
 * limit, Gemma 4 spent every token thinking and returned an empty answer (3 Dec 2026), so
 * thinking is off unless `think` is set. With `think`, DeepSeek thinks briefly first
 * (reasoning_effort low, about 5 s more): used for maths and book exercises, where checking pays.
 */
export function modelOptions(model: string, think = false): Record<string, unknown> {
  if (model.includes('deepseek')) return think ? { reasoning_effort: 'low' } : { chat_template_kwargs: { enable_thinking: false } };
  if (/gemma-4|glm-|qwen3/.test(model)) return { chat_template_kwargs: { enable_thinking: false } };
  if (model.includes('gpt-oss')) return { reasoning_effort: 'low' };
  return {};
}

/**
 * Cloudflare Workers AI through the Worker's AI binding (no API key in code).
 * With a gateway id, every call goes through that AI Gateway, so it is paid from
 * the prepaid AI credits once the free daily amount is used.
 */
export class WorkersAiClient implements AiClient {
  private raw: RawAi;
  private options: { gateway: { id: string } } | undefined;
  constructor(ai: Ai, gatewayId = '') {
    this.raw = ai as unknown as RawAi;
    this.options = gatewayId ? { gateway: { id: gatewayId } } : undefined;
  }

  /** One AI call. "No money left" from Cloudflare becomes CapReached('credits'). */
  private async run(model: string, inputs: unknown): Promise<unknown> {
    try {
      return await (this.options ? this.raw.run(model, inputs, this.options) : this.raw.run(model, inputs));
    } catch (e) {
      if (isOutOfAiCredit(e)) throw new CapReached('credits');
      throw e;
    }
  }

  async embed(model: string, texts: string[]): Promise<number[][]> {
    const out = (await this.run(model, { text: texts })) as { data?: number[][] };
    if (!out?.data || out.data.length !== texts.length) throw new Error('embedding failed');
    return out.data;
  }

  async chatStream(model: string, messages: ChatMsg[], maxTokens: number, think = false): Promise<ChatStream> {
    const body = (await this.run(model, { messages, max_tokens: maxTokens, stream: true, temperature: 0.3, ...modelOptions(model, think) })) as ReadableStream<Uint8Array>;
    return sseToChunks(body);
  }

  async chat(model: string, messages: ChatMsg[], maxTokens: number, think = false): Promise<{ text: string; usage: Usage | null }> {
    const out = (await this.run(model, { messages, max_tokens: maxTokens, temperature: 0.3, ...modelOptions(model, think) })) as {
      response?: string | object;
      choices?: { message?: { content?: string } }[];
      usage?: unknown;
    };
    const raw = typeof out.response === 'string' ? out.response : out.choices?.[0]?.message?.content ?? (out.response ? JSON.stringify(out.response) : '');
    return { text: stripThink(raw ?? ''), usage: readUsage(out.usage) };
  }

  async transcribe(model: string, audioBase64: string, opts: { language?: string; prompt?: string }): Promise<{ text: string; language?: string }> {
    const out = (await this.run(model, {
      audio: audioBase64,
      task: 'transcribe',
      ...(opts.language ? { language: opts.language } : {}),
      ...(opts.prompt ? { initial_prompt: opts.prompt } : {}),
      vad_filter: true,
    })) as { text?: string; transcription_info?: { language?: string } };
    return { text: (out?.text ?? '').trim(), language: out?.transcription_info?.language };
  }
}
