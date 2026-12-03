import type { ChatMsg } from '../ai/types';
import { stripThink } from '../ai/stream';

/**
 * Reading exercise questions from a page with the AI. The page text often comes from OCR
 * (scanned page images) or from Urdu PDFs with broken letters, so simple pattern matching
 * misses most questions. The model reads through the noise and lists the questions with the
 * numbers printed in the book, so "page 70 question 2" finds the right one.
 */

export interface ExerciseItem {
  number: string;
  text: string;
}

/** Pages worth reading: words that start exercises in Gohar's English and Urdu books. */
export const EXERCISE_HINT =
  /exercise|answer the|questions?\b|fill in|tick|match|circle|write|choose|complete|true or false|underline|مشق|سوال|جواب|خالی جگہ|درست|لکھیں|ملائیں|نشان|بتائیں|مکمل کریں|چنیں|صحیح|غلط/i;

export function exerciseMessages(bookTitle: string, language: string, page: number, text: string, model: string): ChatMsg[] {
  const urdu = language === 'ur';
  const system = [
    `You read one page (printed page ${page}) of the school textbook "${bookTitle}".`,
    'The page text was copied automatically from a PDF. It can be garbled: words out of order, stray characters, letters from pictures, columns mixed together' +
      (urdu ? ', and Urdu letters replaced by wrong ones (for example ة instead of ی, or an extra ی at the end of a word).' : '.'),
    'Find every exercise question or item on this page that a student could ask about by its number: questions to answer, blanks to fill, items to tick, match, circle, write or choose.',
    'Rules:',
    '- Use the item numbers exactly as printed (1, 2, 3; ii for roman numerals). Never invent numbers or items; examples and explanations are not questions.',
    '- Lettered parts belong to their question: part (a) of question 2 is "2a", (b) is "2b". Urdu letters too: (الف) = a, (ب) = b, (ج) = c, (د) = d, so part (ب) of question 1 is "1b".',
    '- Only if the same number appears in two different exercises on this page, put the exercise letter (A, B, C...) in front of the later exercise\'s numbers (B1, B2...).',
    '- Write each question as a clean, complete sentence, fixing obvious copying errors. Include the instruction when the item needs it (for example "Tick the correct answer: The queen is a ___. (a) masculine (b) feminine").',
    `- Keep the language of the book${urdu ? ' (Urdu stays in Urdu script)' : ''}. Do not answer the questions.`,
    '- Ignore the contents page, learning objectives, notes for teachers and page headers.',
    '- If there are no exercise questions, return an empty list.',
    'Reply with JSON only, in this form: {"questions":[{"number":"1","text":"..."}]}',
  ].join('\n');
  const suffix = model.includes('qwen3') ? '\n/no_think' : '';
  return [
    { role: 'system', content: system },
    { role: 'user', content: `PAGE TEXT:\n${text}${suffix}` },
  ];
}

const DIGITS: Record<string, string> = { '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };

/** '2 (a)' -> '2a', 'Q.3' -> '3', '۴' -> '4', 'B 2' -> 'b2'. Same style as the page-question parser. */
const URDU_LETTERS: [RegExp, string][] = [
  [/الف/g, 'a'],
  [/ب/g, 'b'],
  [/ج/g, 'c'],
  [/د/g, 'd'],
  [/[ہه]/g, 'e'],
  [/و/g, 'f'],
];

export function normalizeNumber(raw: string): string {
  let s = String(raw).trim().toLowerCase();
  s = s.replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d] ?? d);
  s = s.replace(/^(?:q(?:uestion)?|no|سوال)\s*[.:#-]?\s*/i, '');
  for (const [re, letter] of URDU_LETTERS) s = s.replace(re, letter); // (الف) -> a, (ب) -> b
  s = s.replace(/[\s().:,\-–—_]/g, '');
  return s.slice(0, 12);
}

/** Reads the model's reply. Tolerates thinking tags, code fences and text around the JSON. */
export function parseExercises(reply: string): ExerciseItem[] {
  const clean = stripThink(reply).replace(/```(?:json)?/gi, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let data: unknown;
  try {
    data = JSON.parse(clean.slice(start, end + 1));
  } catch {
    return [];
  }
  const list = (data as { questions?: unknown })?.questions;
  if (!Array.isArray(list)) return [];
  const out: ExerciseItem[] = [];
  const seen = new Set<string>();
  for (const q of list) {
    const item = q as { number?: unknown; text?: unknown };
    const text = typeof item.text === 'string' ? item.text.replace(/\s+/g, ' ').trim() : '';
    let number = normalizeNumber(typeof item.number === 'number' ? String(item.number) : typeof item.number === 'string' ? item.number : '');
    if (!text || text.length < 3 || !number) continue;
    // A repeated number (two exercises both starting at 1): keep both, the later one as 1-2, 1-3...
    if (seen.has(number)) {
      let k = 2;
      while (seen.has(`${number}-${k}`)) k++;
      number = `${number}-${k}`;
    }
    seen.add(number);
    out.push({ number, text: text.slice(0, 800) });
    if (out.length >= 60) break;
  }
  return out;
}
