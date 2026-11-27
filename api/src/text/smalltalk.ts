import { normalize, words } from './normalize';

export type SmallTalkIntent = 'greet' | 'how_are_you' | 'thanks' | 'ok' | 'bye' | 'who' | 'help';

/** Words that can sit around a greeting without changing its meaning. */
const FILLERS = new Set([
  'sir', 'madam', 'maam', 'mam', 'miss', 'teacher', 'bhai', 'bhaiya', 'baji', 'ji', 'jee', 'g', 'there', 'dear',
  'friend', 'yaar', 'yar', 'please', 'plz', 'pls', 'again', 'so', 'much', 'very', 'lot', 'a', 'and', 'aur', 'ok',
  'gohar', 'ai', 'bot', 'everyone', 'all', 'brother', 'sis', 'buddy', 'جی', 'سر', 'بھائی', 'اور', 'بہت',
]);

/** When a message contains several, the reply follows the most specific one. */
const PRIORITY: SmallTalkIntent[] = ['who', 'help', 'how_are_you', 'bye', 'thanks', 'greet', 'ok'];

const MAX_PATTERN_WORDS = 6;

/**
 * Returns the small-talk intent when the WHOLE message is small talk
 * ("hello", "assalam o alaikum sir", "ok thanks bye", "👍").
 * Returns null as soon as the message contains anything else, so
 * "hello what is photosynthesis" goes on to the book.
 */
export function matchSmallTalk(message: string, patterns: ReadonlyMap<string, string>): SmallTalkIntent | null {
  const raw = message.trim();
  if (!raw) return null;
  const norm = normalize(raw);
  if (!norm) {
    // Only emoji or punctuation, e.g. "👍" or "?" -> treat "?" as not small talk
    return /[?؟]/.test(raw) ? null : 'ok';
  }
  const tokens = words(norm);
  if (tokens.length > 12) return null;

  const found = new Set<SmallTalkIntent>();
  let i = 0;
  while (i < tokens.length) {
    let matched = false;
    for (let len = Math.min(MAX_PATTERN_WORDS, tokens.length - i); len >= 1; len--) {
      const phrase = tokens.slice(i, i + len).join(' ');
      const intent = patterns.get(phrase);
      if (intent) {
        found.add(intent as SmallTalkIntent);
        i += len;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const t = tokens[i]!;
    if (FILLERS.has(t)) {
      if (t === 'ok') found.add('ok');
      i++;
      continue;
    }
    return null;
  }
  for (const p of PRIORITY) if (found.has(p)) return p;
  return null;
}

export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}
