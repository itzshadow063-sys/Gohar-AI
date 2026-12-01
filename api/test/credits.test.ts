import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { CapReached, streamAnswer, type RunCtx } from '../src/ai/runner';
import { isOutOfAiCredit, type AiClient } from '../src/ai/types';
import { WorkersAiClient } from '../src/ai/workers';
import { answerMessage } from '../src/chat/pipeline';
import { clearConfigCache, loadConfig } from '../src/config';
import { getBook } from '../src/db/books';
import { findSaved, saveChatAnswer } from '../src/db/memory';
import { searchBook } from '../src/db/search';
import { spentToday } from '../src/db/spend';
import { closest, cosine, distance, fingerprint, fingerprintWords, quantize, unit, unpack } from '../src/vectors';
import { seedDemo } from './seed';

beforeAll(async () => {
  await seedDemo(env.DB);
});

/** Small repeatable random numbers, so the test is the same every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}
function randomVec(r: () => number, dim = 1024): Float32Array {
  return unit(Float32Array.from({ length: dim }, r));
}
function near(v: Float32Array, r: () => number, noise: number): Float32Array {
  return unit(v.map((x) => x + noise * r()));
}

const stubAi = (over: Partial<AiClient>): AiClient => ({
  embed: async () => [],
  chatStream: async () => {
    throw new Error('not used');
  },
  chat: async () => ({ text: '', usage: null }),
  transcribe: async () => ({ text: '' }),
  ...over,
});

async function rcWith(ai: AiClient): Promise<RunCtx> {
  clearConfigCache();
  return { env, db: env.DB, ai, cfg: await loadConfig(env.DB), waitUntil: () => undefined };
}

describe('Cloudflare "no money left" errors', () => {
  it('recognises the free-amount and credit errors, not "model busy"', () => {
    expect(isOutOfAiCredit(new Error('AiError: 3036: You have used up your daily free allocation of 10,000 neurons'))).toBe(true);
    expect(isOutOfAiCredit(new Error('402 Payment Required'))).toBe(true);
    expect(isOutOfAiCredit(new Error('Insufficient credits to complete this request'))).toBe(true);
    expect(isOutOfAiCredit({ status: 402, message: 'x' })).toBe(true);
    expect(isOutOfAiCredit(new Error('AiError: 3040: Capacity temporarily exceeded, please try again.'))).toBe(false);
    expect(isOutOfAiCredit(new Error('network connection lost'))).toBe(false);
    expect(isOutOfAiCredit(null)).toBe(false);
  });

  it('sends every call through the AI Gateway when one is set', async () => {
    const calls: unknown[][] = [];
    const fakeBinding = {
      run: async (...args: unknown[]) => {
        calls.push(args);
        return { data: [[1, 2, 3]] };
      },
    } as unknown as Ai;
    await new WorkersAiClient(fakeBinding, 'gohar-ai').embed('m', ['hello']);
    expect(calls[0]![2]).toEqual({ gateway: { id: 'gohar-ai' } });
    await new WorkersAiClient(fakeBinding, '').embed('m', ['hello']);
    expect(calls[1]!.length).toBe(2); // no gateway: called directly
  });

  it('turns "credits used up" into the daily-limit error', async () => {
    const binding = {
      run: async () => {
        throw new Error('AiError: 3036: You have used up your daily free allocation of 10,000 neurons');
      },
    } as unknown as Ai;
    const err = await new WorkersAiClient(binding, 'gohar-ai').chat('m', [{ role: 'user', content: 'hi' }], 10).catch((e) => e);
    expect(err).toBeInstanceOf(CapReached);
    expect((err as CapReached).reason).toBe('credits');
  });

  it('does not try the backup model when credits are used up, and gives the money back', async () => {
    let tries = 0;
    const rc = await rcWith(
      stubAi({
        chatStream: async () => {
          tries++;
          throw new CapReached('credits');
        },
      }),
    );
    const before = await spentToday(env.DB);
    const err = await streamAnswer(rc, [{ role: 'user', content: 'What is a cell?' }], 200).catch((e) => e);
    expect(err).toBeInstanceOf(CapReached);
    expect(tries).toBe(1);
    expect(await spentToday(env.DB)).toBeCloseTo(before, 9);
  });

  it('students get the friendly limit reply and the owner page counts it', async () => {
    const rc = await rcWith(
      stubAi({
        embed: async () => {
          throw new CapReached('credits');
        },
        chatStream: async () => {
          throw new CapReached('credits');
        },
      }),
    );
    const book = (await getBook(env.DB, 'demo-c5-science'))!;
    const reply = await answerMessage(rc, book, { message: 'Why do plants need sunlight to make food?', history: [], uiLang: 'en' });
    expect(reply.source).toBe('limit');
    const row = await env.DB.prepare("SELECT SUM(count) AS n FROM step_stats WHERE step = 'no_credit'").first<{ n: number }>();
    expect(row?.n).toBeGreaterThanOrEqual(1);
  });
});

describe('AI Gateway setting', () => {
  const post = (value: unknown) =>
    SELF.fetch('https://api.test/admin/config', {
      method: 'POST',
      headers: { authorization: 'Bearer dev-admin', 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'ai_gateway_id', value }),
    });

  it('accepts a gateway name and refuses anything else', async () => {
    expect((await post('Gohar AI')).status).toBe(400);
    expect((await post('../x')).status).toBe(400);
    expect((await post(5)).status).toBe(400);
    expect((await post('gohar-ai')).status).toBe(200);
    clearConfigCache();
    expect((await loadConfig(env.DB)).ai_gateway_id).toBe('gohar-ai');
    expect((await post('')).status).toBe(200);
    clearConfigCache();
    expect((await loadConfig(env.DB)).ai_gateway_id).toBe('');
  });

  it('ignores a broken value in the database', async () => {
    await env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('ai_gateway_id', '\"bad name!\"')").run();
    clearConfigCache();
    expect((await loadConfig(env.DB)).ai_gateway_id).toBe('');
    await env.DB.prepare("DELETE FROM config WHERE key = 'ai_gateway_id'").run();
    clearConfigCache();
  });
});

describe('fingerprints (fast search for the free plan)', () => {
  it('stores 1024 numbers as 128 bytes and measures differences', () => {
    const r = rng(1);
    const v = randomVec(r);
    const hex = fingerprint(v);
    expect(hex).toHaveLength(256);
    const w = fingerprintWords(v);
    expect(distance(w, w, 0)).toBe(0);
    const opposite = fingerprintWords(v.map((x) => -x));
    expect(distance(w, opposite, 0)).toBe(1024 - v.filter((x) => x === 0).length);
  });

  it('the short list keeps exactly the closest ones', () => {
    const r = rng(2);
    const q = fingerprintWords(randomVec(r));
    const n = 500;
    const all = new Uint32Array(n * 32);
    for (let i = 0; i < n; i++) all.set(fingerprintWords(randomVec(r)), i * 32);
    const d = [...Array(n).keys()].map((i) => distance(q, all, i * 32));
    const brute = [...d].sort((a, b) => a - b).slice(0, 24);
    expect(closest(q, all, n, 24).map((i) => d[i])).toEqual(brute);
    expect(closest(q, all, 5, 24)).toHaveLength(5);
  });

  it('a big book finds the same best passages as comparing every passage in full', async () => {
    const r = rng(3);
    const book = 'synthetic-big';
    const n = 1500;
    const vecs = Array.from({ length: n }, () => randomVec(r));
    const stmts: D1PreparedStatement[] = [];
    vecs.forEach((v, i) =>
      stmts.push(
        env.DB.prepare('INSERT INTO passages (id, book_id, printed_page, chapter, text, embedding, bits) VALUES (?, ?, ?, 1, ?, ?, ?)').bind(
          900000 + i,
          book,
          1 + Math.floor(i / 5),
          `passage ${i}`,
          quantize(v),
          fingerprint(v),
        ),
      ),
    );
    for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));

    let same = 0;
    const trials = 20;
    for (let t = 0; t < trials; t++) {
      const target = vecs[Math.floor((r() + 0.5) * n)]!;
      const query = near(target, r, 0.04); // a question close to one passage
      const found = await searchBook(env.DB, book, '', query, 3);
      const full = vecs
        .map((v, i) => ({ id: 900000 + i, s: cosine(query, unpack(quantize(v))) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .map((x) => x.id);
      if (found.passages[0]?.id === full[0]) same++;
      expect(found.best).toBeGreaterThan(0.5);
    }
    expect(same).toBe(trials);
  });

  it('saved answers are found again by meaning, and only above the threshold', async () => {
    const r = rng(4);
    const key = { bookId: 'synthetic-mem', lang: 'en' as const, model: 'm', textVersion: 1 };
    const vecs = Array.from({ length: 300 }, () => randomVec(r));
    // questions without digits, so they all share the same "numbers" group
    const word = (i: number) => String(i).replace(/\d/g, (d) => 'abcdefghij'[+d]!);
    for (let i = 0; i < vecs.length; i++) await saveChatAnswer(env.DB, key, `question ${word(i)} alpha`, `answer ${i}`, vecs[i]!);
    const hit = await findSaved(env.DB, key, 'a different wording', near(vecs[123]!, r, 0.02), 0.9);
    expect(hit?.answer).toBe('answer 123');
    const miss = await findSaved(env.DB, key, 'something else', randomVec(r), 0.9);
    expect(miss).toBeNull();
  });
});
