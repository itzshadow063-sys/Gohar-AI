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
    expect(storedNumber('4', ['i', 'ii', 'iii', 'iv'])).toBe('iv'); // page numbered i, ii, iii, iv
  });
});

describe('parts saved as separate numbers', () => {
  it('"question 1 b" finds the question marked (ب)', async () => {
    const { answerMessage } = await import('../src/chat/pipeline');
    const { getAi } = await import('../src/ai/runner');
    const { clearConfigCache, loadConfig } = await import('../src/config');
    const { getBook } = await import('../src/db/books');
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO questions (book_id, printed_page, number, chapter, text) VALUES ('demo-c5-urdu', 10, '1', 1, 'پاکستان کب آزاد ہوا؟ (الف)')"),
      env.DB.prepare("INSERT OR REPLACE INTO questions (book_id, printed_page, number, chapter, text) VALUES ('demo-c5-urdu', 10, '2', 1, 'پاکستان کا دارالحکومت کون سا شہر ہے؟ (ب)')"),
    ]);
    clearConfigCache();
    const rc = { env, db: env.DB, ai: getAi(env), cfg: await loadConfig(env.DB), waitUntil: () => undefined };
    const book = (await getBook(env.DB, 'demo-c5-urdu'))!;
    const reply = await answerMessage(rc, book, { message: 'صفحہ 10 سوال 1 ب', history: [], uiLang: 'ur' });
    let text = reply.text ?? '';
    if ('stream' in reply && reply.stream) for await (const t of reply.stream) text += t;
    expect(text).toContain('صفحہ 10');
    expect(text).toMatch(/سوال\s*2/); // answered question 2, the one marked (ب)
  });
});

describe('answers that do not answer', () => {
  it('spots "the book does not say" in English and Urdu, and keeps real answers', async () => {
    const { looksUnanswered, dropFillerOpening } = await import('../src/chat/prompts');
    expect(looksUnanswered('The book does not say what the women wore.')).toBe(true);
    expect(looksUnanswered('This is not mentioned in the text.')).toBe(true);
    expect(looksUnanswered('اس سوال کا جواب کتاب میں موجود نہیں ہے۔')).toBe(true);
    expect(looksUnanswered('The wedding was taking place in Lahore.')).toBe(false);
    expect(looksUnanswered('قربِ الہٰی سے مراد اللہ تعالیٰ کے قریب ہونا ہے۔')).toBe(false);
    expect(looksUnanswered('Based on the book, here is the answer:\n\nNOT_IN_BOOK')).toBe(true);
    expect(looksUnanswered('آپ کا سوال کتاب کے فراہم کردہ حصوں میں موجود نہیں ہے۔ اس لیے میں اس کا جواب نہیں دے سکتا۔')).toBe(true);
    expect(looksUnanswered('اس جملے میں فعل موجود نہیں ہے۔')).toBe(false); // a grammar answer, not a refusal
    expect(dropFillerOpening('Based on the book, here is the answer to your question:\n\nThe keyboard helps us type.')).toBe('The keyboard helps us type.');
    expect(dropFillerOpening('Based on the exercise in your book, here is the best sentence:\nI am hungry.')).toBe('I am hungry.');
    expect(dropFillerOpening('Based on the data provided in the table, here is the answer to your question:\n\nLessons.')).toBe('Lessons.');
    expect(dropFillerOpening('آپ کے سوال کا جواب درج ذیل ہے:\n\nیہ سبق سے دیکھ کر لکھیں۔')).toBe('یہ سبق سے دیکھ کر لکھیں۔');
    expect(dropFillerOpening('آپ کا سوال علامہ اقبال کی نظم "دعا" کے بارے میں ہے۔ کتاب کے مطابق اشعار یہ ہیں۔')).toBe('کتاب کے مطابق اشعار یہ ہیں۔');
    expect(dropFillerOpening('آپ کے سوال کا جواب کتاب کے مطابق نیچے دیا گیا ہے:\n\nا: آ، جا')).toBe('ا: آ، جا');
    expect(dropFillerOpening('Based on the table, the plant was 13 cm tall.')).toBe('Based on the table, the plant was 13 cm tall.'); // a real sentence stays
  });
});

describe('book exercise questions are always answered', () => {
  it('never tells the model to refuse a question printed in the book', async () => {
    const { systemPrompt, NOT_IN_BOOK } = await import('../src/chat/prompts');
    const { getBook } = await import('../src/db/books');
    const book = (await getBook(env.DB, 'demo-c5-science'))!;
    const chat = systemPrompt(book, 'en', [], 120);
    const exercise = systemPrompt(book, 'en', [], 120, 'Answer book question 1 on page 63.', true);
    expect(chat).toContain(NOT_IN_BOOK);
    expect(exercise).not.toContain(NOT_IN_BOOK);
    expect(exercise).toMatch(/always answer it/);
    expect(exercise).toMatch(/Never write a Quran verse/); // religious text only from the book itself
    expect(exercise).not.toMatch(/coding/); // the AI books' own coding exercises are allowed
    expect(exercise).toContain('write True or False.');
    expect(systemPrompt(book, 'ur', [], 120, '', true)).toContain('write درست or غلط.');
  });

  it('never fills in Islamiat from memory', async () => {
    const { systemPrompt } = await import('../src/chat/prompts');
    const { getBook } = await import('../src/db/books');
    const book = (await getBook(env.DB, 'demo-c5-science'))!;
    const islamiat = systemPrompt({ ...book, subjectId: 'islamiat' }, 'ur', [], 120, '', true);
    expect(islamiat).toMatch(/answered only from this book/);
    expect(islamiat).not.toMatch(/well-known facts/);
  });
});
