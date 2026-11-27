import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { fakeEmbed } from '../src/ai/fake';
import { clearBookMemory, findExercise, findSaved, markReported, reviewAnswer, saveChatAnswer, type MemoryKey } from '../src/db/memory';
import { unit } from '../src/vectors';
import { seedDemo } from './seed';

const db = () => env.DB;
const vec = (t: string) => unit(fakeEmbed(t));
const key: MemoryKey = { bookId: 'demo-c5-science', lang: 'en', model: 'model-a', textVersion: 1 };

beforeAll(async () => {
  await seedDemo(env.DB);
});

describe('shared answer memory', () => {
  it('saves an answer once and finds it again by exact text', async () => {
    const q = 'What does chlorophyll do?';
    const id = await saveChatAnswer(db(), key, q, 'Chlorophyll traps sunlight.', vec(q));
    expect(id).toBeTypeOf('number');
    expect(await saveChatAnswer(db(), key, q, 'Another answer', vec(q))).toBeNull(); // saved only once
    const hit = await findSaved(db(), key, 'what does chlorophyll do', null, 0.9);
    expect(hit?.answer).toBe('Chlorophyll traps sunlight.');
  });

  it('matches by meaning, not only exact words', async () => {
    const q = 'Why do leaves have stomata holes?';
    await saveChatAnswer(db(), key, q, 'Stomata take in carbon dioxide.', vec(q));
    const hit = await findSaved(db(), key, 'Leaves have stomata holes, why?', vec('Leaves have stomata holes, why?'), 0.9);
    expect(hit?.answer).toBe('Stomata take in carbon dioxide.');
  });

  it('never mixes up numbers: radius 5 never gets the radius 7 answer', async () => {
    const q5 = 'Find the area of a garden bed 5 metres long and 3 metres wide';
    await saveChatAnswer(db(), key, q5, 'Area = 5 × 3 = 15 square metres.', vec(q5));
    const q7 = 'Find the area of a garden bed 7 metres long and 3 metres wide';
    expect(await findSaved(db(), key, q7, vec(q7), 0.5)).toBeNull();
    expect((await findSaved(db(), key, q5, vec(q5), 0.9))?.answer).toContain('15');
  });

  it('keeps languages apart', async () => {
    const q = 'What is evaporation in the water cycle?';
    await saveChatAnswer(db(), key, q, 'Evaporation is water turning into vapour.', vec(q));
    expect(await findSaved(db(), { ...key, lang: 'ur' }, q, vec(q), 0.9)).toBeNull();
    expect(await findSaved(db(), { ...key, lang: 'roman' }, q, vec(q), 0.9)).toBeNull();
    expect(await findSaved(db(), key, q, vec(q), 0.9)).not.toBeNull();
  });

  it('keeps books apart', async () => {
    const q = 'What is evaporation in the water cycle?';
    expect(await findSaved(db(), { ...key, bookId: 'demo-c5-urdu' }, q, vec(q), 0.9)).toBeNull();
  });

  it('stores only question and answer text (no device id column exists)', async () => {
    const { results } = await db().prepare('PRAGMA table_info(answers)').all<{ name: string }>();
    const cols = results.map((r) => r.name);
    expect(cols).not.toContain('device');
    expect(cols.some((c) => /device|ip|user/.test(c))).toBe(false);
  });

  it('a reported answer leaves the memory until reviewed', async () => {
    const q = 'What gas do plants give out?';
    const id = (await saveChatAnswer(db(), key, q, 'Oxygen.', vec(q)))!;
    expect(await findSaved(db(), key, q, vec(q), 0.9)).not.toBeNull();
    expect(await markReported(db(), id)).toBe(true);
    expect(await findSaved(db(), key, q, vec(q), 0.9)).toBeNull();
    await reviewAnswer(db(), id, 'approve');
    expect((await findSaved(db(), key, q, vec(q), 0.9))?.id).toBe(id);
    expect(await markReported(db(), id)).toBe(false); // approved answers stay
  });

  it('stops using answers when the model or the book text changes', async () => {
    const q = 'What do roots take in?';
    await saveChatAnswer(db(), key, q, 'Water from the soil.', vec(q));
    expect(await findSaved(db(), key, q, vec(q), 0.9)).not.toBeNull();
    expect(await findSaved(db(), { ...key, model: 'model-b' }, q, vec(q), 0.9)).toBeNull();
    expect(await findSaved(db(), { ...key, textVersion: 2 }, q, vec(q), 0.9)).toBeNull();
  });

  it('can clear a book', async () => {
    const n = await clearBookMemory(db(), 'demo-c5-science');
    expect(n).toBeGreaterThan(0);
    expect(await findSaved(db(), key, 'What do roots take in?', null, 0.9)).toBeNull();
    // exercise answers made in advance are kept
    expect(await findExercise(db(), 'demo-c5-science', 1, 63, '2', ['en'])).not.toBeNull();
  });

  it('finds exercise answers in the asked language first', async () => {
    expect((await findExercise(db(), 'demo-c5-science', 1, 63, '2', ['ur', 'en']))?.lang).toBe('ur');
    expect((await findExercise(db(), 'demo-c5-science', 1, 63, '2', ['en', 'ur']))?.lang).toBe('en');
    expect((await findExercise(db(), 'demo-c5-science', 1, 63, '3', ['en', 'ur']))).toBeNull();
  });
});

describe('memory under load', () => {
  it('a new answer is found right away on the same server, and a reported one is never shown from the cache', async () => {
    const k: MemoryKey = { bookId: 'demo-c5-science', lang: 'en', model: 'model-c', textVersion: 1 };
    const q1 = 'Explain how roots hold the plant in the soil';
    expect(await findSaved(db(), k, 'roots hold plant soil explain how', vec('roots hold plant soil explain how'), 0.9)).toBeNull(); // fills the cache
    const id = (await saveChatAnswer(db(), k, q1, 'Roots spread out and grip the soil.', vec(q1)))!;
    const para = 'How do roots hold the plant in the soil, explain';
    expect((await findSaved(db(), k, para, vec(para), 0.9))?.id).toBe(id);
    await markReported(db(), id);
    expect(await findSaved(db(), k, para, vec(para), 0.9)).toBeNull();
  });
});
