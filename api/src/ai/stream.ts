import type { Usage } from './types';

/**
 * Removes a <think>...</think> block that some models write before the answer.
 * Works across chunk boundaries.
 */
export class ThinkFilter {
  private buf = '';
  private state: 'start' | 'thinking' | 'answer' = 'start';

  push(chunk: string): string {
    if (this.state === 'answer') return chunk;
    this.buf += chunk;
    if (this.state === 'start') {
      const trimmed = this.buf.trimStart();
      if (trimmed.length < 7 && '<think>'.startsWith(trimmed)) return ''; // wait for more
      if (trimmed.startsWith('<think>')) {
        this.state = 'thinking';
        this.buf = trimmed.slice(7);
      } else {
        this.state = 'answer';
        const out = this.buf;
        this.buf = '';
        return out;
      }
    }
    if (this.state === 'thinking') {
      const end = this.buf.indexOf('</think>');
      if (end === -1) {
        this.buf = this.buf.slice(-8); // keep a tail in case the tag is split
        return '';
      }
      this.state = 'answer';
      const out = this.buf.slice(end + 8).replace(/^\s+/, '');
      this.buf = '';
      return out;
    }
    return '';
  }

  flush(): string {
    if (this.state === 'start') {
      const out = this.buf;
      this.buf = '';
      return out;
    }
    return '';
  }
}

interface ParsedEvent {
  text: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  done: boolean;
}

/** Reads one `data:` JSON line in either Workers AI or OpenAI streaming format. */
export function parseSseData(data: string): ParsedEvent {
  if (data === '[DONE]') return { text: '', done: true };
  try {
    const j = JSON.parse(data) as {
      response?: string;
      choices?: { delta?: { content?: string | null }; text?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = j.response ?? j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.text ?? '';
    return { text: text ?? '', usage: j.usage, done: false };
  } catch {
    return { text: '', done: false };
  }
}

/**
 * Turns a server-sent-events byte stream into answer text pieces, stripping
 * thinking blocks and collecting token usage if the provider sends it.
 */
export function sseToChunks(body: ReadableStream<Uint8Array>): { chunks: AsyncIterable<string>; usage: () => Usage | null } {
  let usage: Usage | null = null;
  const chunks = (async function* () {
    const reader = body.getReader();
    const dec = new TextDecoder();
    const think = new ThinkFilter();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const ev = parseSseData(line.slice(5).trim());
          if (ev.usage && (ev.usage.prompt_tokens || ev.usage.completion_tokens)) {
            usage = { inTokens: ev.usage.prompt_tokens ?? 0, outTokens: ev.usage.completion_tokens ?? 0, measured: true };
          }
          if (ev.done) {
            const rest = think.flush();
            if (rest) yield rest;
            return;
          }
          if (ev.text) {
            const vis = think.push(ev.text);
            if (vis) yield vis;
          }
        }
      }
      const rest = think.flush();
      if (rest) yield rest;
    } finally {
      reader.releaseLock();
    }
  })();
  return { chunks, usage: () => usage };
}

export function stripThink(text: string): string {
  return text.replace(/^\s*<think>[\s\S]*?<\/think>\s*/, '');
}
