import { normalizeLight } from './normalize';

export interface PageRef {
  page?: number;
  /** Normalised question number: '2', '2a', '3ii' */
  question?: string;
  chapter?: number;
  /** Any word after "question" when no number was read ("think2", "aa"): used only if the page has that label. */
  label?: string;
  /** True when the message is nothing but the reference ("page 63", "pg 63 q2 please"). */
  bare: boolean;
}

const B = '(?:^|[^a-z\\u0600-\\u06ff])'; // word boundary that works for Urdu too
const SEP = '\\s*(?:no\\.?|number|num|nmbr|nr|#|:|-|نمبر)?\\s*\\.?\\s*';
const NOT_LETTER_AFTER = '(?![a-z\\u0600-\\u06ff])';

const PAGE_RE = new RegExp(`${B}(?:page|pages|pg|pge|pag|pp|p|safha|safhah|safah|safa|صفحہ|صفحے|صفحات|ص)${SEP}(\\d{1,4})`, 'u');
const QUESTION_RE = new RegExp(
  `${B}(?:questions?|ques|qst|qstn|qn|qno|qs|q|sawal|sawaal|swal|sawalat|سوال|سوالات|سوالنمبر)${SEP}(\\d{1,3})` +
    `(?:\\s*[(]?\\s*([a-z]|i{1,3}|iv|vi{0,3}|ix|x|الف|ب|ج|د|ہ|و)\\s*[)]?${NOT_LETTER_AFTER})?`,
  'u',
);
const ROMAN = 'xiv|xv|xi{1,3}|ix|x|iv|vi{0,3}|v|i{1,3}';
/**
 * Labels some books print instead of plain numbers, as saved for the page: "b2", "a1a", "b5-2", "iv", "b", "الف".
 * These are also what the app's tap-to-ask buttons send, so they must be read back exactly.
 */
const LABEL_RE = new RegExp(
  `${B}(?:questions?|ques|qst|qstn|qn|qno|qs|q|sawal|sawaal|swal|سوال|سوالنمبر)${SEP}` +
    `([a-z]{1,2}\\d{1,3}[a-z]?(?:-\\d)?|(?:${ROMAN}|[a-h])(?:-\\d)?|الف|ب|ج|د|ہ|و|ز|ح)${NOT_LETTER_AFTER}(?![\\d-])`,
  'u',
);
const ANY_LABEL_RE = new RegExp(`${B}(?:questions?|q|sawal|سوال)${SEP}([\\p{L}\\p{N}][\\p{L}\\p{N}-]{0,15})`, 'u');
const CHAPTER_RE = new RegExp(`${B}(?:chapter|chap|ch|unit|lesson|sabaq|باب|سبق|یونٹ)${SEP}(\\d{1,3})`, 'u');

const URDU_PART: Record<string, string> = { 'الف': 'a', 'ب': 'b', 'ج': 'c', 'د': 'd', 'ہ': 'e', 'و': 'f' };

/** Small words people add around a reference that don't change it. */
const BARE_FILLERS = new Set([
  'please', 'plz', 'pls', 'ka', 'ki', 'ke', 'kya', 'kia', 'hai', 'answer', 'ans', 'jawab', 'jwab', 'solve', 'solution',
  'tell', 'me', 'the', 'of', 'on', 'in', 'from', 'batao', 'bataen', 'batayen', 'do', 'kar', 'karo', 'to', 'what', 'is',
  'exercise', 'ex', 'and', 'sir', 'madam', 'miss', 'ji', 'give', 'show', 'kitab', 'book', 'mujhe', 'ko', 'chahiye',
  'کا', 'کی', 'کے', 'کیا', 'ہے', 'جواب', 'بتائیں', 'بتاؤ', 'دیں', 'مشق', 'حل', 'کریں',
]);

export function normalizeQuestionNo(num: string, part?: string): string {
  const n = String(parseInt(num, 10));
  if (!part) return n;
  const p = URDU_PART[part] ?? part.toLowerCase();
  return `${n}${p}`;
}

/**
 * Finds "page 63 question 2" style references in English, Urdu and Roman Urdu,
 * with Urdu or English digits. Returns null when there is no reference.
 */
export function parsePageRef(message: string): PageRef | null {
  const text = normalizeLight(message);
  const pm = PAGE_RE.exec(text);
  const qm = QUESTION_RE.exec(text);
  // A label without a digit ("question a", "question iv") only counts next to a page number,
  // so "I have a question about…" stays an ordinary question.
  const lm = qm ? null : LABEL_RE.exec(text);
  const label = lm && (pm || /\d/.test(lm[1]!)) ? lm : null;
  const cm = CHAPTER_RE.exec(text);
  if (!pm && !qm && !label) return null;

  const ref: PageRef = { bare: false };
  let rest = text;
  if (pm) {
    const page = parseInt(pm[1]!, 10);
    if (page > 0) ref.page = page;
    rest = rest.replace(pm[0], ' ');
  }
  if (qm) {
    const q = parseInt(qm[1]!, 10);
    if (q > 0) ref.question = normalizeQuestionNo(qm[1]!, qm[2]);
    rest = rest.replace(qm[0], ' ');
  } else if (label) {
    ref.question = URDU_PART[label[1]!] ?? label[1]!;
    rest = rest.replace(label[0], ' ');
  } else if (pm) {
    const any = ANY_LABEL_RE.exec(text);
    if (any) ref.label = any[1]!;
  }
  if (cm) {
    ref.chapter = parseInt(cm[1]!, 10);
    rest = rest.replace(cm[0], ' ');
  }
  if (ref.page === undefined && ref.question === undefined) return null;

  const leftover = rest
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !BARE_FILLERS.has(w));
  ref.bare = leftover.length === 0;
  return ref;
}

/** The most recent page number mentioned in the conversation, newest first. */
export function lastPageInHistory(history: { text: string }[]): number | undefined {
  for (let i = history.length - 1; i >= 0; i--) {
    const ref = parsePageRef(history[i]!.text);
    if (ref?.page) return ref.page;
  }
  return undefined;
}

export interface ExerciseRef {
  /** '1.1' */
  exercise: string;
  /** 'A'..'H' */
  part?: string;
  /** '3' */
  item?: string;
}

const EXERCISE_REF_RE = new RegExp(
  `${B}(?:exercise|exercises|exer|ex|mashq|mashk|مشق)\\s*(?:no\\.?|number|#)?\\s*(\\d{1,2}\\.\\d{1,2})` +
    `(?:\\s*(?:part|section|hissa|حصہ)?\\s*\\(?([a-h])\\)?${NOT_LETTER_AFTER})?` +
    `(?:\\s*(?:questions?|ques|q|sawal|سوال|part)?\\s*(?:no\\.?|number|#)?\\s*\\(?(\\d{1,2})\\)?)?`,
  'u',
);

/** "exercise 1.1 A 3", "ex 2.3 part b q 4", "مشق 1.2" -> the exercise, part and question. */
export function parseExerciseRef(message: string): ExerciseRef | null {
  const m = EXERCISE_REF_RE.exec(normalizeLight(message));
  if (!m) return null;
  const ref: ExerciseRef = { exercise: m[1]! };
  if (m[2]) ref.part = m[2].toUpperCase();
  if (m[3]) ref.item = String(parseInt(m[3], 10));
  return ref;
}

const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  pehla: 1, pehli: 1, pehle: 1, dusra: 2, doosra: 2, dusri: 2, teesra: 3, tesra: 3, chotha: 4, chautha: 4, panchwan: 5,
};
const UNIT_WORD = '(?:chapters?|chap|ch|units?|lessons?|sabaq|sabak|باب|سبق|یونٹ)';
const ORDINAL_RE = new RegExp(`${B}(?:(\\d{1,2})\\s*(?:st|nd|rd|th)|(${Object.keys(ORDINAL_WORDS).join('|')}))\\s+${UNIT_WORD}${NOT_LETTER_AFTER}`, 'u');

/**
 * The chapter / unit / lesson a message asks about: "summarise chapter 2", "unit no 01 exercise",
 * "1st chapter", "sabaq 3", "باب 2". Null when the message names none.
 */
export function parseChapterRef(message: string): number | null {
  const text = normalizeLight(message);
  const m = CHAPTER_RE.exec(text);
  if (m) return parseInt(m[1]!, 10) || null;
  const o = ORDINAL_RE.exec(text);
  if (o) return o[1] ? parseInt(o[1], 10) || null : ORDINAL_WORDS[o[2]!] ?? null;
  return null;
}
