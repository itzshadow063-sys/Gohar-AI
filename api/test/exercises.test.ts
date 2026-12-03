import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { EXERCISE_HINT, normalizeNumber, parseExercises } from '../src/chat/exercises';
import { seedDemo } from './seed';

beforeAll(async () => {
  await seedDemo(env.DB);
});

describe('reading exercise questions from the AI reply', () => {
  it('reads clean JSON, code fences and thinking tags', () => {
    const r = parseExercises('<think>hmm</think>```json\n{"questions":[{"number":"1","text":"The queen is a ___. (a) masculine (b) feminine"},{"number":"2 (a)","text":"Write the plural of box."}]}\n```');
    expect(r).toEqual([
      { number: '1', text: 'The queen is a ___. (a) masculine (b) feminine' },
      { number: '2a', text: 'Write the plural of box.' },
    ]);
  });

  it('keeps both questions when two exercises restart at 1', () => {
    const r = parseExercises('{"questions":[{"number":"1","text":"First exercise item"},{"number":"1","text":"Second exercise item"}]}');
    expect(r.map((q) => q.number)).toEqual(['1', '1-2']);
  });

  it('gives nothing for broken or empty replies', () => {
    expect(parseExercises('sorry, no JSON here')).toEqual([]);
    expect(parseExercises('{"questions": "none"}')).toEqual([]);
    expect(parseExercises('{"questions":[{"number":"","text":"x"},{"number":"3","text":""}]}')).toEqual([]);
  });

  it('writes numbers the way students type them', () => {
    expect(normalizeNumber('Q.3')).toBe('3');
    expect(normalizeNumber('۴')).toBe('4');
    expect(normalizeNumber('2 (b)')).toBe('2b');
    expect(normalizeNumber('iii.')).toBe('iii');
    expect(normalizeNumber('B 2')).toBe('b2');
    expect(normalizeNumber('1 (ب)')).toBe('1b');
    expect(normalizeNumber('۲ (الف)')).toBe('2a');
  });

  it('spots exercise pages in English and Urdu', () => {
    expect(EXERCISE_HINT.test('Tick the correct answer.')).toBe(true);
    expect(EXERCISE_HINT.test('درج ذیل سوالات کے جواب لکھیں')).toBe(true);
    expect(EXERCISE_HINT.test('Once upon a time there was a cat.')).toBe(false);
  });
});

describe('owner: read exercises', () => {
  const admin = { authorization: 'Bearer dev-admin', 'content-type': 'application/json' };

  it('lists the exercise pages of a book', async () => {
    const r = (await (await SELF.fetch('https://api.test/admin/exercise-pages?bookId=demo-c5-science', { headers: admin })).json()) as { pages: number[] };
    expect(r.pages).toContain(63);
  });

  it('spends nothing while the one-time budget is $0', async () => {
    const res = await SELF.fetch('https://api.test/admin/read-exercises', { method: 'POST', headers: admin, body: JSON.stringify({ bookId: 'demo-c5-science', page: 63 }) });
    expect(res.status).toBe(429);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM questions WHERE book_id = 'demo-c5-science' AND printed_page = 63").first<{ n: number }>();
    expect(n?.n).toBeGreaterThan(0); // old questions untouched
  });

  it('needs the owner key', async () => {
    const res = await SELF.fetch('https://api.test/admin/read-exercises', { method: 'POST', body: JSON.stringify({ bookId: 'demo-c5-science', page: 63 }) });
    expect(res.status).toBe(401);
  });
});

describe('models and question numbers', () => {
  it('switches thinking off for Gemma 4 and keeps gpt-oss short', async () => {
    const { modelOptions } = await import('../src/ai/workers');
    expect(modelOptions('@cf/google/gemma-4-26b-a4b-it')).toEqual({ chat_template_kwargs: { enable_thinking: false } });
    expect(modelOptions('@cf/openai/gpt-oss-20b')).toEqual({ reasoning_effort: 'low' });
    expect(modelOptions('@cf/baai/bge-m3')).toEqual({});
  });

  it('finds "question 2" stored as B2 only when that is the one match', async () => {
    const { storedNumber } = await import('../src/chat/pipeline');
    expect(storedNumber('2', ['1', '2', 'b1', 'b2'])).toBe('2');
    expect(storedNumber('2', ['a1', 'b2'])).toBe('b2');
    expect(storedNumber('2', ['a2', 'b2'])).toBe('2'); // two matches: ask, don't guess
    expect(storedNumber('12', ['b1', 'b12'])).toBe('b12');
  });
});
