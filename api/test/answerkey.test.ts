import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { fakeEmbed } from '../src/ai/fake';
import { cleanAnswer, passageBlock, systemPrompt } from '../src/chat/prompts';
import { clearConfigCache } from '../src/config';
import { exercisePassages, pagePassages, searchBook, sourceFirst } from '../src/db/search';
import { parseExerciseRef } from '../src/text/pageq';
import { fingerprint, quantize } from '../src/vectors';
import type { Book } from '../src/env';
import { seedDemo } from './seed';

const BOOK = 'demo-c5-science';
const KEY_TEXT =
  "MODEL ANSWERS from the book's answer key. Exercise 5.1 part A (page 66). Questions: (1) What is evaporation? (2) What is condensation? " +
  'Answers: (1) Evaporation is when the sun heats water and it turns into water vapour. (2) Condensation is when water vapour cools and turns back into tiny drops of water.';
const TEACHER_TEXT = "Teacher's Corner: Show the water cycle with a kettle. Steam is water vapour; drops on a cold plate show condensation.";

async function addPassage(id: number, page: number, text: string, source: string) {
  const v = fakeEmbed(text);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO passages (id, book_id, printed_page, chapter, text, embedding, bits, source) VALUES (?, ?, ?, 5, ?, ?, ?, ?)').bind(
      id,
      BOOK,
      page,
      text,
      quantize(v),
      fingerprint(v),
      source,
    ),
    env.DB.prepare('INSERT INTO passages_fts (text, book_id, passage_id) VALUES (?, ?, ?)').bind(text, BOOK, id),
  ]);
}

async function chat(message: string): Promise<{ source: string; text: string }> {
  const res = await SELF.fetch('https://api.test/v1/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-device-id': `answerkey-${Date.now()}-${Math.floor(Math.random() * 1e9)}-abcdef` },
    body: JSON.stringify({ bookId: BOOK, message, history: [], uiLang: 'en' }),
  });
  const raw = await res.text();
  if (res.status !== 200) throw new Error(`${res.status} ${raw}`);
  let source = '';
  let text = '';
  for (const block of raw.split('\n\n')) {
    const ev = /^event: (\w+)/m.exec(block)?.[1];
    const data = /^data: (.*)$/m.exec(block)?.[1];
    if (!ev || !data) continue;
    const d = JSON.parse(data);
    if (ev === 'meta' || ev === 'done') source = d.source ?? source;
    if (ev === 'delta') text += d.t;
    if (ev === 'replace') text = d.t;
  }
  return { source, text };
}

beforeAll(async () => {
  await seedDemo(env.DB);
  await env.DB.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('search_low', '0.1')").run();
  clearConfigCache();
  await addPassage(9001, 66, KEY_TEXT, 'answers');
  await addPassage(9002, 66, TEACHER_TEXT, 'teacher');
});

describe('exercise references', () => {
  it('reads exercise, part and question', () => {
    expect(parseExerciseRef('exercise 1.1 A 3')).toEqual({ exercise: '1.1', part: 'A', item: '3' });
    expect(parseExerciseRef('Ex 2.3 part b question 4 ka jawab')).toEqual({ exercise: '2.3', part: 'B', item: '4' });
    expect(parseExerciseRef('exercise 5.1')).toEqual({ exercise: '5.1' });
    expect(parseExerciseRef('مشق 1.2')).toEqual({ exercise: '1.2' });
    expect(parseExerciseRef('exercise 4.1 and 4.2')).toEqual({ exercise: '4.1' });
    expect(parseExerciseRef('what is evaporation')).toBeNull();
  });
});

describe('model answers and teacher notes come first', () => {
  it('search puts the answer key first, then teacher notes, then lesson text', async () => {
    const q = 'What is evaporation? water vapour';
    const r = await searchBook(env.DB, BOOK, q, Float32Array.from(fakeEmbed(q)), 3);
    expect(r.passages[0]!.source).toBe('answers');
    const order = r.passages.map((p) => p.source);
    expect(order.indexOf('answers')).toBeLessThan(order.indexOf('text') === -1 ? 99 : order.indexOf('text'));
  });

  it('page passages: answer part with the asked number first, lesson text kept', async () => {
    const ps = await pagePassages(env.DB, BOOK, 66, '2');
    expect(ps[0]!.id).toBe(9001);
    expect(ps.some((p) => p.source !== 'answers')).toBe(true);
  });

  it('finds the answer key by exercise and part', async () => {
    expect((await exercisePassages(env.DB, BOOK, '5.1', 'A')).map((p) => p.id)).toEqual([9001]);
    expect((await exercisePassages(env.DB, BOOK, '5.1')).map((p) => p.id)).toEqual([9001]);
    expect(await exercisePassages(env.DB, BOOK, '5.1', 'C')).toEqual([]);
  });

  it('sourceFirst keeps order within a group', () => {
    const ps = [{ source: 'text' as const, n: 1 }, { source: 'teacher' as const, n: 2 }, { source: 'answers' as const, n: 3 }, { source: 'text' as const, n: 4 }];
    expect(sourceFirst(ps).map((p) => p.n)).toEqual([3, 2, 1, 4]);
  });

  it('the prompt labels model answers and tells the model to use them first', () => {
    const book = { id: BOOK, titleEn: 'Science 5', labelEn: 'Class 5 Science' } as unknown as Book;
    const ps = [
      { id: 1, page: 66, chapter: 5, text: KEY_TEXT, score: 1, source: 'answers' as const },
      { id: 2, page: 66, chapter: 5, text: TEACHER_TEXT, score: 1, source: 'teacher' as const },
      { id: 3, page: 65, chapter: 5, text: 'The sun heats water.', score: 1, source: 'text' as const },
    ];
    const block = passageBlock(ps);
    expect(block).toContain('[p. 66, MODEL ANSWER]');
    expect(block).toContain('[p. 66, TEACHER NOTE]');
    expect(block).toContain('[p. 65] The sun');
    const sys = systemPrompt(book, 'en', ps, 120);
    expect(sys).toContain("book's own answer key");
    expect(sys).toContain('TEACHER NOTE');
    // no extra rules when there is only lesson text
    expect(systemPrompt(book, 'en', ps.slice(2), 120)).not.toContain('MODEL ANSWER are');
    expect(cleanAnswer('Water turns to vapour [p. 66, MODEL ANSWER] and rises [p. 65].')).toBe('Water turns to vapour  and rises .');
  });

  it('chat: "exercise 5.1 A 1" answers from the answer key', async () => {
    const r = await chat('exercise 5.1 A 1');
    expect(r.source).toBe('model');
    expect(r.text).toContain('answer key');
  });

  it('chat: "page 66 question 2" uses the answer key first', async () => {
    const r = await chat('page 66 question 2');
    expect(r.source).toBe('model');
    expect(r.text).toContain('answer key');
  });

  it('chat: a question number only the answer key knows still gets an answer', async () => {
    // Remove the page's question list entry so only the answer key has "(2)".
    await env.DB.prepare('DELETE FROM questions WHERE book_id = ? AND printed_page = 66 AND number = ?').bind(BOOK, '2').run();
    await env.DB.prepare("DELETE FROM answers WHERE book_id = ? AND printed_page = 66 AND question_no = '2'").bind(BOOK).run();
    const r = await chat('page 66 question 2');
    expect(r.source).toBe('model');
    expect(r.text).toContain('answer key');
  });
});
