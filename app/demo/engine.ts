/**
 * DEMO ONLY. A stand-in for the Gohar AI server that runs inside the page, so the
 * real app can be tried before the server is online. It uses the sample books and
 * the server's own rules (copied in at build time by scripts/build-demo.sh):
 * safety, small talk, "page 63 question 2", and the fixed replies.
 * Free questions are answered with the matching sentences from the sample book
 * (the live app uses the AI model for these).
 */
import type { Catalog, DocBody, DocKind } from '../lib/apiTypes';
import demo from './demo-books.json';
import smalltalk from './smalltalk.json';
import { isFollowUp } from './server/followup';
import { detectLang, normalize, words } from './server/normalize';
import { lastPageInHistory, parsePageRef } from './server/pageq';
import { R } from './server/replies';
import { isJailbreak, isUnsafeImagePrompt, unsafeKind } from './server/safety';
import { fillTemplate, matchSmallTalk } from './server/smalltalk';

type Lang = 'en' | 'ur' | 'roman';

interface DemoBook {
  book: { id: string; class_id: string; subject_id: string; syllabus: string; syllabus_ur: string; title_en: string; title_ur: string; language: string };
  chapters: { number: number; title: string; start_page: number; end_page: number }[];
  pages: { printed_page: number; chapter: number; text: string }[];
  questions: { printed_page: number; number: string; chapter: number; text: string }[];
  answers: { printed_page: number; question_no: string; lang: string; question: string; answer: string }[];
}

const BOOKS = (demo as unknown as { books: DemoBook[] }).books;
const CLASS_LABEL: Record<string, { en: string; ur: string }> = { '5': { en: 'Class 5', ur: 'جماعت 5' }, '6': { en: 'Class 6', ur: 'جماعت 6' } };
const SUBJECT: Record<string, { en: string; ur: string; icon: string }> = {
  science: { en: 'Science', ur: 'سائنس', icon: 'flask' },
  urdu: { en: 'Urdu', ur: 'اردو', icon: 'pen' },
};
const PATTERNS = new Map<string, string>(Object.entries((smalltalk as { patterns: Record<string, string> }).patterns));
const REPLIES = (smalltalk as { replies: { intent: string; lang: string; reply: string }[] }).replies;

function findBook(id: string): DemoBook | undefined {
  return BOOKS.find((b) => b.book.id === id);
}

function bookInfo(b: DemoBook) {
  const c = CLASS_LABEL[b.book.class_id] ?? { en: `Class ${b.book.class_id}`, ur: `جماعت ${b.book.class_id}` };
  const s = SUBJECT[b.book.subject_id] ?? { en: b.book.subject_id, ur: b.book.subject_id, icon: 'book' };
  return {
    id: b.book.id,
    classId: b.book.class_id,
    subjectId: b.book.subject_id,
    syllabus: b.book.syllabus,
    titleEn: b.book.title_en,
    titleUr: b.book.title_ur,
    language: b.book.language as 'en' | 'ur',
    textVersion: 1,
    labelEn: `${c.en} ${s.en}`,
    labelUr: `${c.ur} ${s.ur}`,
  };
}

export function demoCatalog(): Catalog {
  const out: Catalog = { classes: [] };
  for (const b of BOOKS) {
    const c = CLASS_LABEL[b.book.class_id]!;
    const s = SUBJECT[b.book.subject_id]!;
    let cls = out.classes.find((x) => x.id === b.book.class_id);
    if (!cls) out.classes.push((cls = { id: b.book.class_id, label: c, subjects: [] }));
    let sub = cls.subjects.find((x) => x.id === b.book.subject_id);
    if (!sub) cls.subjects.push((sub = { id: b.book.subject_id, label: { en: s.en, ur: s.ur }, icon: s.icon, books: [] }));
    sub.books.push({ id: b.book.id, syllabus: { en: b.book.syllabus, ur: b.book.syllabus_ur || b.book.syllabus }, title: { en: b.book.title_en, ur: b.book.title_ur }, language: b.book.language });
  }
  return out;
}

export function demoChapters(bookId: string): { number: number; title: string }[] {
  return (findBook(bookId)?.chapters ?? []).map((c) => ({ number: c.number, title: c.title }));
}

export interface DemoReply {
  source: string;
  lang: string;
  text: string;
  suggestions?: string[];
}

const STOP = new Set([
  'the', 'and', 'for', 'are', 'was', 'who', 'how', 'why', 'its', 'can', 'you', 'your', 'our', 'has', 'had', 'did', 'not', 'but', 'all', 'any', 'won',
  'what', 'which', 'when', 'where', 'does', 'explain', 'about', 'from', 'with', 'that', 'this', 'have', 'kya', 'hai', 'kaise', 'kyun', 'mein', 'please',
  'tell', 'give', 'simple', 'words', 'کیا', 'ہے', 'میں', 'کی', 'کا', 'کے', 'اور', 'سے', 'کو',
]);

function bookSearch(b: DemoBook, text: string): { page: number; sentences: string[]; score: number } | null {
  const qw = words(normalize(text)).filter((w) => w.length >= 3 && !STOP.has(w));
  if (!qw.length) return null;
  let best: { page: number; sentences: string[]; score: number } | null = null;
  for (const p of b.pages) {
    const sentences = p.text.split(/(?<=[.!?۔])\s+/);
    const hits = sentences.filter((s) => {
      const sw = normalize(s);
      return qw.some((w) => sw.includes(w.length > 4 ? w.slice(0, -1) : w));
    });
    const score = hits.length ? qw.filter((w) => normalize(p.text).includes(w.length > 4 ? w.slice(0, -1) : w)).length : 0;
    if (score && (!best || score > best.score)) best = { page: p.printed_page, sentences: hits.slice(0, 3), score };
  }
  return best;
}

export function demoAnswer(bookId: string, message: string, history: { role: string; text: string }[], uiLang: 'en' | 'ur'): DemoReply {
  const b = findBook(bookId);
  if (!b) return { source: 'error', lang: uiLang, text: R.serverError(uiLang) };
  const book = bookInfo(b);
  const ref = parsePageRef(message);
  const detected = detectLang(message) as Lang | null;
  const lang: Lang = !detected || (ref?.bare && detected === 'en') ? uiLang : detected;

  const unsafe = unsafeKind(message);
  if (unsafe === 'self_harm') return { source: 'blocked', lang, text: R.selfHarm(lang) };
  if (unsafe || isJailbreak(message)) return { source: 'blocked', lang, text: R.offTopic(book, lang) };

  const intent = matchSmallTalk(message, PATTERNS);
  if (intent) {
    const options = REPLIES.filter((r) => r.intent === intent && r.lang === lang);
    const pick = options[Math.floor(Math.random() * options.length)] ?? REPLIES.find((r) => r.intent === intent && r.lang === 'en');
    if (pick) return { source: 'smalltalk', lang, text: fillTemplate(pick.reply, { book: lang === 'ur' ? book.labelUr : book.labelEn }) };
  }

  if (ref) {
    let page = ref.page;
    const q = ref.question;
    if (q && !page) page = lastPageInHistory(history);
    if (q && !page) return { source: 'clarify', lang, text: R.askWhichPage(q, lang) };
    if (page !== undefined) {
      const hasPage = b.pages.some((p) => p.printed_page === page);
      const nums = b.questions.filter((x) => x.printed_page === page).map((x) => x.number);
      if (!hasPage) return { source: 'clarify', lang, text: R.pageNotInBook(page, lang) };
      if (q) {
        const order: string[] = [lang, lang === 'roman' ? 'ur' : '', b.book.language, 'en', 'ur'].filter(Boolean);
        const saved = order.map((l) => b.answers.find((a) => a.printed_page === page && a.question_no === q && a.lang === l)).find(Boolean);
        if (saved) {
          const l = saved.lang as Lang;
          return { source: 'page_question', lang: l, text: `**${R.exerciseHeader(page, q, l)}**\n${saved.question}\n\n${saved.answer}` };
        }
        const question = b.questions.find((x) => x.printed_page === page && x.number === q);
        if (!question) {
          return { source: 'clarify', lang, text: R.questionNotOnPage(page, q, nums, lang), suggestions: nums.map((n) => R.suggestion(page!, n, lang)) };
        }
        const found = bookSearch(b, question.text);
        const body = found ? found.sentences.join(' ') : '';
        return {
          source: 'model',
          lang,
          text: `**${R.exerciseHeader(page, q, lang)}**\n${question.text}\n\n${body || R.notInBook(book, lang)}\n\n_(Demo: the live app writes a full answer once and saves it for everyone.)_`,
        };
      }
      if (ref.bare) {
        const ch = b.chapters.find((c) => c.start_page <= page! && c.end_page >= page!);
        return { source: 'clarify', lang, text: R.questionsOnPage(page, nums, ch?.title ?? null, lang), suggestions: nums.map((n) => R.suggestion(page!, n, lang)) };
      }
    }
  }

  const lastUser = [...history].reverse().find((h) => h.role === 'user')?.text ?? '';
  const followUp = isFollowUp(message, history.length > 0);
  const found = followUp ? bookSearch(b, `${lastUser} ${message}`) : bookSearch(b, message);
  if (!found) return { source: 'not_in_book', lang, text: R.offTopic(book, lang) };
  const intro = lang === 'ur' ? `آپ کی کتاب (صفحہ ${found.page}) میں لکھا ہے:` : lang === 'roman' ? `Aap ki kitab (page ${found.page}) mein likha hai:` : `Your book says (page ${found.page}):`;
  const note = lang === 'ur' ? '_(ڈیمو: اصل ایپ میں AI یہی بات آسان الفاظ میں سمجھاتا ہے۔)_' : '_(Demo: in the live app the AI explains this in simple words.)_';
  return { source: 'model', lang, text: `${intro}\n\n${found.sentences.map((s) => `- ${s}`).join('\n')}\n\n${note}` };
}

let picturesToday = 0;

export function demoImage(bookId: string, prompt: string, uiLang: 'en' | 'ur'): { ok: true; url: string } | { ok: false; code: string; message: string } {
  const b = findBook(bookId);
  const lang: Lang = (detectLang(prompt) as Lang | null) ?? uiLang;
  if (!b) return { ok: false, code: 'no_book', message: R.serverError(lang) };
  const book = bookInfo(b);
  if (isUnsafeImagePrompt(prompt)) return { ok: false, code: 'unsafe', message: lang === 'ur' ? 'یہ تصویر نہیں بنائی جا سکتی۔ اپنی کتاب کے کسی سبق کی تصویر مانگیں۔' : "I can't make that picture. Ask for a picture of a topic from your book." };
  if (!bookSearch(b, prompt)) return { ok: false, code: 'off_topic', message: R.offTopic(book, lang) };
  if (picturesToday >= 2) return { ok: false, code: 'quota', message: lang === 'ur' ? 'آج آپ 2 تصویریں بنا چکے ہیں۔ کل مزید بنا سکیں گے۔' : "You've made 2 pictures today. You can make more tomorrow." };
  picturesToday++;
  const safe = prompt.replace(/[<>&"]/g, '').slice(0, 60);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#EEF6F2"/><circle cx="256" cy="200" r="90" fill="#CDE7DC"/><path d="M256 290 C200 230 210 150 256 120 C302 150 312 230 256 290Z" fill="#0E6B4F"/><rect x="250" y="280" width="12" height="70" fill="#0E6B4F"/><text x="256" y="410" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#16191D">${safe}</text><text x="256" y="445" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#646C76">Sample picture (demo)</text></svg>`;
  return { ok: true, url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` };
}

export function demoDocument(bookId: string, chapterNo: number, kind: DocKind, lang: 'en' | 'ur'): DocBody | null {
  const b = findBook(bookId);
  const ch = b?.chapters.find((c) => c.number === chapterNo);
  if (!b || !ch) return null;
  const book = bookInfo(b);
  const qs = b.questions.filter((q) => q.chapter === chapterNo);
  const answerFor = (q: { printed_page: number; number: string }) => b.answers.find((a) => a.printed_page === q.printed_page && a.question_no === q.number && a.lang === 'en')?.answer;
  const kindName = kind === 'lesson_plan' ? 'Lesson plan' : kind === 'test' ? 'Test paper' : 'Worksheet';
  if (kind === 'lesson_plan') {
    return {
      kind,
      lang,
      title: `${kindName}: ${ch.title}`,
      subtitle: `${book.labelEn} · Chapter ${ch.number} (demo)`,
      sections: [
        { heading: 'Learning objectives', items: [{ text: `Students can explain the main idea of "${ch.title}".` }, { text: 'Students can answer the exercise questions in their own words.' }] },
        { heading: 'Introduction (5 min)', items: [{ text: `Ask the class what they already know about ${ch.title.toLowerCase()}.` }] },
        { heading: 'Teaching (15 min)', items: b.pages.filter((p) => p.chapter === chapterNo).slice(0, 3).map((p) => ({ text: `Read page ${p.printed_page} together and explain the key words.` })) },
        { heading: 'Check for understanding (5 min)', items: qs.slice(0, 3).map((q) => ({ text: q.text })) },
      ],
    };
  }
  const items = qs.map((q) => ({ text: q.text, answer: answerFor(q) ?? 'See the book.', marks: kind === 'test' ? 2 : undefined }));
  return {
    kind,
    lang,
    title: `${kindName}: ${ch.title}`,
    subtitle: `${book.labelEn} · Chapter ${ch.number} (demo)`,
    totalMarks: kind === 'test' ? items.length * 2 : undefined,
    sections: [{ heading: kind === 'test' ? 'Section A: Short questions' : 'Answer these questions', instructions: 'Write your answers in full sentences.', items }],
  };
}
