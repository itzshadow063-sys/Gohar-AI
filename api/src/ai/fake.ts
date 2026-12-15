import { normalize, words } from '../text/normalize';
import type { AiClient, ChatMsg, ChatStream, Usage } from './types';

/**
 * DEVELOPMENT AND TESTS ONLY. A tiny stand-in for the real models so the app
 * and the tests run without internet or cost. It is switched off in
 * production (see ai/index.ts).
 *
 *  - embed: hashes words into a vector, so texts sharing words are "similar"
 *  - chat: answers with the first sentence of the first book passage, or the
 *          not-in-book marker when there is no passage
 */

const DIM = 4096; // larger than the real model so word collisions are rare in tests

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'of', 'what', 'and', 'to', 'in', 'kya', 'hai', 'ka', 'ki', 'ke', 'explain', 'about']);

export function fakeEmbed(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  for (const w of words(normalize(text))) {
    if (STOP.has(w)) continue;
    const stem = w.length > 4 ? w.slice(0, -1) : w; // crude plural folding
    v[hash(stem) % DIM]! += 1;
  }
  return v;
}

export const NOT_IN_BOOK_MARK = 'NOT_IN_BOOK';

export class FakeAiClient implements AiClient {
  calls = { embed: 0, chat: 0 };

  async embed(_model: string, texts: string[]): Promise<number[][]> {
    this.calls.embed++;
    return texts.map(fakeEmbed);
  }

  private answer(messages: ChatMsg[]): string {
    const sys = messages.find((m) => m.role === 'system')?.content ?? '';
    if (sys.includes('GENERAL KNOWLEDGE')) return 'This is not from your book. Here is a general answer to help you learn.';
    const passages = sys.split(/BOOK PASSAGES:|CHAPTER TEXT:/)[1] ?? '';
    const m = /\[p\. ?\d+[^\]]*\]\s*([^\n]+)/.exec(passages);
    if (!m) return NOT_IN_BOOK_MARK;
    const first = m[1]!.split(/(?<=[.!?۔])\s/)[0] ?? m[1]!;
    if (sys.includes('Reply only with JSON')) {
      return JSON.stringify({
        title: 'Practice',
        sections: [{ heading: 'Questions', items: [{ text: first, answer: 'See the book.' }] }],
      });
    }
    return `From your book: ${first}`;
  }

  async chatStream(_model: string, messages: ChatMsg[], _maxTokens: number): Promise<ChatStream> {
    this.calls.chat++;
    const text = this.answer(messages);
    const usage: Usage = { inTokens: messages.reduce((n, m) => n + Math.ceil(m.content.length / 4), 0), outTokens: Math.ceil(text.length / 4), measured: true };
    const parts = text.match(/.{1,12}/gs) ?? [text];
    return {
      chunks: (async function* () {
        for (const p of parts) yield p;
      })(),
      usage: () => usage,
    };
  }

  /** Test stand-in: the "recording" is just base64 of the words. */
  async transcribe(_model: string, audioBase64: string): Promise<{ text: string; language?: string }> {
    const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
    return { text: new TextDecoder().decode(bytes).trim(), language: 'en' };
  }

  async chat(model: string, messages: ChatMsg[], maxTokens: number): Promise<{ text: string; usage: Usage | null }> {
    const s = await this.chatStream(model, messages, maxTokens);
    let text = '';
    for await (const c of s.chunks) text += c;
    return { text, usage: s.usage() };
  }

}
