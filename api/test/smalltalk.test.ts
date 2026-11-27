import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { matchSmallTalk } from '../src/text/smalltalk';

let patterns = new Map<string, string>();

beforeAll(async () => {
  const { results } = await env.DB.prepare('SELECT pattern, intent FROM smalltalk_patterns').all<{ pattern: string; intent: string }>();
  patterns = new Map(results.map((r) => [r.pattern, r.intent]));
});

describe('small talk filter', () => {
  it.each([
    ['hello', 'greet'],
    ['Hello!!', 'greet'],
    ['hellooo', 'greet'],
    ['hi sir', 'greet'],
    ['salam', 'greet'],
    ['Assalam o Alaikum', 'greet'],
    ['assalamualaikum', 'greet'],
    ['السلام علیکم', 'greet'],
    ['السلام عليكم', 'greet'], // Arabic letters
    ['good morning miss', 'greet'],
    ['thanks', 'thanks'],
    ['Thank you so much', 'thanks'],
    ['shukriya', 'thanks'],
    ['bohat shukriya', 'thanks'],
    ['شکریہ', 'thanks'],
    ['jazakallah', 'thanks'],
    ['ok', 'ok'],
    ['OK.', 'ok'],
    ['theek hai', 'ok'],
    ['ٹھیک ہے', 'ok'],
    ['👍', 'ok'],
    ['bye', 'bye'],
    ['khuda hafiz', 'bye'],
    ['ok thanks bye', 'bye'],
    ['خدا حافظ', 'bye'],
    ['who are you', 'who'],
    ['Who are you?', 'who'],
    ['aap kaun hain', 'who'],
    ['آپ کون ہیں', 'who'],
    ['how are you', 'how_are_you'],
    ['kya haal hai', 'how_are_you'],
    ['hello, who are you?', 'who'],
    ['help', 'help'],
  ])('%s -> %s', (msg, intent) => {
    expect(matchSmallTalk(msg, patterns)).toBe(intent);
  });

  it.each([
    'hello what is photosynthesis',
    'thanks, now explain evaporation',
    'what is a cell',
    'page 63 question 2',
    'ok so what is condensation',
    'photosynthesis kya hai',
    'پانی کا چکر کیا ہے',
    '?',
    '',
    'sir',
  ])('not small talk: %s', (msg) => {
    expect(matchSmallTalk(msg, patterns)).toBeNull();
  });
});
