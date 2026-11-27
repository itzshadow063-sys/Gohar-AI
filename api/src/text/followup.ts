import { normalize, words } from './normalize';

const FOLLOW_PHRASES = [
  'explain more', 'more detail', 'more details', 'in detail', 'elaborate', 'simpler', 'more simply', 'easier',
  'again', 'previous answer', 'above answer', 'same question', 'that answer', 'this answer', 'your answer',
  'tell me more', 'what else', 'go on', 'next one', 'another example', 'one more example',
  'aur batao', 'aur btao', 'mazeed', 'dobara', 'phir se', 'asaan', 'aasan', 'samajh nahi', 'samjh nahi', 'samajh nahin',
  'samjh nai', 'misal', 'aur misal', 'tafseel se', 'detail mein', 'detail me',
  'مزید', 'دوبارہ', 'آسان', 'سمجھ نہیں', 'مثال', 'اور بتائیں', 'تفصیل سے',
];

/** Words that start a reply to the previous answer. */
const FOLLOW_STARTS = new Set([
  'and', 'but', 'so', 'then', 'also', 'aur', 'lekin', 'magar', 'phir', 'to', 'اور', 'لیکن', 'پھر',
]);

/** Short "why?" / "how?" questions. */
const SHORT_WH = new Set(['why', 'how', 'kyun', 'kyon', 'kyu', 'kaise', 'kese', 'کیوں', 'کیسے']);

/** Words that point back to something said before. */
const POINTERS = new Set([
  'it', 'its', 'this', 'that', 'these', 'those', 'they', 'them',
  'iska', 'uska', 'iski', 'uski', 'iske', 'uske', 'inka', 'unka', 'yeh', 'ye', 'woh', 'wo',
  'اس', 'اسکا', 'اسکی', 'اسکے', 'اُس', 'یہ', 'وہ', 'ان',
]);

/**
 * True when the message only makes sense together with the earlier chat
 * ("explain more", "why?", "and its uses?"). Such answers are made fresh
 * and never put in the shared memory.
 */
export function isFollowUp(message: string, hasHistory: boolean): boolean {
  if (!hasHistory) return false;
  const norm = normalize(message);
  const w = words(norm);
  if (w.length === 0) return true;
  const padded = ` ${norm} `;
  if (FOLLOW_PHRASES.some((p) => padded.includes(` ${p} `))) return true;
  if (w.length <= 2) return true;
  if (FOLLOW_STARTS.has(w[0]!) && w.length <= 8) return true;
  if (w.length <= 3 && SHORT_WH.has(w[0]!)) return true;
  if (w.length <= 7 && w.some((x) => POINTERS.has(x))) return true;
  return false;
}

/** The student asked for a longer answer. */
export function wantsDetail(message: string): boolean {
  const n = ` ${normalize(message)} `;
  return /\b(detail|detailed|in detail|long answer|explain fully|full answer|tafseel|tafseeli|\d{3,} words)\b/.test(n) ||
    n.includes('تفصیل');
}
