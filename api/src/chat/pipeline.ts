import { CapReached, embedOne, streamAnswer, type RunCtx } from '../ai/runner';
import type { Book, HistoryItem, Lang } from '../env';
import { findExercise, findSaved, recordHit, saveChatAnswer, saveExerciseAnswer, type MemoryKey } from '../db/memory';
import { bookChapters, chapterPassages, contentsText, exercisePassages, pagePassages, searchBook, sourceFirst, type Chapter, type Passage } from '../db/search';
import { logStep, type Step } from '../db/stats';
import { isFollowUp, wantsDetail } from '../text/followup';
import { detectLang, requestedLang } from '../text/normalize';
import { lastPageInHistory, parseChapterRef, parseExerciseRef, parsePageRef, type PageRef } from '../text/pageq';
import { isJailbreak, unsafeKind } from '../text/safety';
import { fillTemplate, matchSmallTalk } from '../text/smalltalk';
import { buildMessages, cleanAnswer, dropFillerOpening, looksNotInBook, looksUnanswered, maxTokensFor, NOT_IN_BOOK, systemPrompt } from './prompts';
import { R } from './replies';

/**
 * ANSWER ORDER for every message, cheapest first.
 *   0. safety        unsafe text / rule-changing attempts  -> fixed reply   (free)
 *   a. small talk    "hello", "shukriya", "khuda hafiz"    -> fixed reply   (free)
 *   b. page/question "page 63 question 2"                  -> saved answer  (free)
 *   c. memory        same question asked before            -> saved answer  (free*)
 *   d. book search   nothing in the book                   -> fixed reply   (free*)
 *   e. model         small prompt: <=3 passages, last 4 messages
 * (*) one embedding of the question: about $0.000001.
 */

export type Source = 'smalltalk' | 'page_question' | 'memory' | 'not_in_book' | 'blocked' | 'model' | 'limit' | 'rate' | 'clarify' | 'error';

export interface FinalizeResult {
  answerRef?: number;
  /** Replace the streamed text with this (used when the model said "not in the book"). */
  replaceText?: string;
  source?: Source;
}

export interface Reply {
  source: Source;
  lang: Lang;
  text?: string;
  stream?: AsyncIterable<string>;
  suggestions?: string[];
  answerRef?: number;
  finalize?: (shown: string) => Promise<FinalizeResult>;
}

export interface ChatInput {
  message: string;
  history: HistoryItem[];
  uiLang: 'en' | 'ur';
}

// ---------- small-talk list (from the database, cached) ----------

interface SmallTalkData {
  at: number;
  patterns: Map<string, string>;
  replies: Map<string, string[]>; // `${intent}:${lang}`
}
let smallTalkCache: SmallTalkData | null = null;

export function clearSmallTalkCache(): void {
  smallTalkCache = null;
}

async function smallTalk(db: D1Database): Promise<SmallTalkData> {
  if (smallTalkCache && Date.now() - smallTalkCache.at < 300_000) return smallTalkCache;
  const [p, r] = await db.batch<{ pattern?: string; intent: string; lang?: string; reply?: string }>([
    db.prepare('SELECT pattern, intent FROM smalltalk_patterns'),
    db.prepare('SELECT intent, lang, reply FROM smalltalk_replies WHERE active = 1'),
  ]);
  const patterns = new Map<string, string>();
  for (const row of p?.results ?? []) if (row.pattern) patterns.set(row.pattern, row.intent);
  const replies = new Map<string, string[]>();
  for (const row of r?.results ?? []) {
    const k = `${row.intent}:${row.lang}`;
    replies.set(k, [...(replies.get(k) ?? []), row.reply ?? '']);
  }
  smallTalkCache = { at: Date.now(), patterns, replies };
  return smallTalkCache;
}

function pick<T>(xs: T[]): T | undefined {
  return xs[Math.floor(Math.random() * xs.length)];
}

// ---------- helpers ----------

function exerciseLangs(book: Book, lang: Lang): Lang[] {
  const order: Lang[] = [];
  // Language subjects: the answer must be in the book's own language.
  if (book.subjectId === 'english' || book.subjectId === 'urdu') order.push(book.language);
  order.push(lang);
  if (lang === 'roman') order.push('ur');
  order.push(book.language, 'en', 'ur');
  return [...new Set(order)];
}

/** Holds back the first few characters so a "NOT_IN_BOOK" marker is never shown. */
function gate(src: AsyncIterable<string>, onMarker: () => string): AsyncIterable<string> {
  return (async function* () {
    let head = '';
    let open = false;
    for await (const c of src) {
      if (open) {
        yield c;
        continue;
      }
      head += c;
      const t = head.trimStart().replace(/^[*_`"']+/, '');
      if (t.length < NOT_IN_BOOK.length + 2 && NOT_IN_BOOK.startsWith(t.slice(0, NOT_IN_BOOK.length))) continue;
      if (t.startsWith(NOT_IN_BOOK)) {
        for await (const _ of src) {
          /* drain */
        }
        yield onMarker();
        return;
      }
      open = true;
      yield head;
    }
    if (!open) {
      const t = head.trim().replace(/^[*_`"']+/, '');
      yield t.startsWith(NOT_IN_BOOK) || !t ? onMarker() : head;
    }
  })();
}

interface ModelJob {
  passages: Passage[];
  save: { kind: 'chat'; key: MemoryKey; vec: Float32Array | null } | { kind: 'exercise'; page: number; qno: string; question: string; vec: Float32Array | null } | null;
  extra?: string;
  header?: string;
  step: Step;
}

async function modelReply(rc: RunCtx, book: Book, lang: Lang, input: ChatInput, job: ModelJob): Promise<Reply> {
  const words = rc.cfg.max_answer_words;
  const detail = wantsDetail(input.message);
  const maxTokens = maxTokensFor(lang, words, detail);
  const exercise = job.save?.kind === 'exercise';
  const contents = contentsText(await bookChapters(rc.db, book.id));
  const system = systemPrompt(book, lang, job.passages, detail ? Math.round(words * 2.4) : words, job.extra, exercise, contents);
  const messages = buildMessages(system, input.history, input.message, rc.cfg.chat_model);
  // No hidden thinking for live answers: it can run long and leave an empty answer (tested
  // 15 Dec 2026), and DeepSeek answered maths correctly without it. Pre-made answers do use it.
  let res;
  try {
    res = await streamAnswer(rc, messages, maxTokens, input.message);
  } catch (e) {
    if (e instanceof CapReached) {
      await logStep(rc.db, e.reason === 'credits' ? 'no_credit' : 'limit_reached');
      return { source: 'limit', lang, text: R.limitReached(lang) };
    }
    await logStep(rc.db, 'error');
    return { source: 'error', lang, text: R.serverError(lang) };
  }
  await logStep(rc.db, job.step);

  let markerHit = false;
  const prefix = job.header ? `**${job.header}**\n\n` : '';
  const stream = (async function* () {
    if (prefix) yield prefix;
    yield* gate(res.chunks, () => {
      markerHit = true;
      return R.notInBook(book, lang);
    });
  })();

  return {
    source: 'model',
    lang,
    stream,
    finalize: async (shown: string) => {
      const answerText = cleanAnswer(shown.slice(prefix.length));
      await res.finish(shown);
      if (markerHit) return { source: 'not_in_book' };
      if (looksNotInBook(answerText)) return { source: 'not_in_book', replaceText: R.notInBook(book, lang) };
      // Shown to this student, but not kept for others: "the book does not say…" is not an answer.
      if (answerText.length < (exercise ? 1 : 15) || looksUnanswered(answerText)) return {};
      if (job.save?.kind === 'chat') {
        const id = await saveChatAnswer(rc.db, job.save.key, input.message, answerText, job.save.vec);
        return id ? { answerRef: id } : {};
      }
      if (job.save?.kind === 'exercise') {
        const id = await saveExerciseAnswer(rc.db, {
          bookId: book.id,
          lang,
          page: job.save.page,
          qno: job.save.qno,
          question: job.save.question,
          answer: dropFillerOpening(answerText),
          model: rc.cfg.chat_model,
          textVersion: book.textVersion,
          vec: job.save.vec,
        });
        return id ? { answerRef: id } : {};
      }
      return {};
    },
  };
}

// ---------- step b: page and question ----------

const PART_MARKERS: Record<string, string[]> = { a: ['(a)', '(الف)'], b: ['(b)', '(ب)'], c: ['(c)', '(ج)'], d: ['(d)', '(د)'], e: ['(e)', '(ہ)', '(ه)'], f: ['(f)', '(و)'] };

/** The page's one question whose text is marked with that part letter, e.g. "... (ب)". */
async function partByMarker(db: D1Database, bookId: string, page: number, letter: string): Promise<string | null> {
  const marks = PART_MARKERS[letter] ?? [];
  const { results } = await db.prepare('SELECT number, text FROM questions WHERE book_id = ? AND printed_page = ?').bind(bookId, page).all<{ number: string; text: string }>();
  const hits = results.filter((r) => marks.some((m) => r.text.includes(m)));
  return hits.length === 1 ? hits[0]!.number : null;
}

/** The number as stored: the same, or B2 when only the page's second exercise has a question 2. */
const ROMAN_NUMBERS = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv'];

export function storedNumber(asked: string, onPage: string[]): string {
  if (onPage.includes(asked)) return asked;
  const alt = onPage.filter((n) => n.length === asked.length + 1 && /^[a-z]$/.test(n[0]!) && n.slice(1) === asked);
  if (alt.length === 1) return alt[0]!;
  // "question 4" on a page numbered i, ii, iii, iv
  const roman = ROMAN_NUMBERS[Number(asked)];
  return roman && onPage.includes(roman) ? roman : asked;
}

async function pageReply(rc: RunCtx, book: Book, lang: Lang, input: ChatInput, ref: PageRef): Promise<Reply | null> {
  const db = rc.db;
  let page = ref.page;
  const asked = ref.question;

  if (asked && !page) {
    page = lastPageInHistory(input.history);
    if (!page && ref.chapter) {
      const row = await db
        .prepare('SELECT printed_page FROM questions WHERE book_id = ? AND chapter = ? AND number = ? ORDER BY printed_page LIMIT 1')
        .bind(book.id, ref.chapter, asked)
        .first<{ printed_page: number }>();
      page = row?.printed_page;
    }
    if (!page) {
      await logStep(db, 'page_question');
      return { source: 'clarify', lang, text: R.askWhichPage(asked, lang) };
    }
  }
  if (!page) return null;

  const pageRow = await db
    .prepare('SELECT p.chapter, c.title FROM pages p LEFT JOIN chapters c ON c.book_id = p.book_id AND c.number = p.chapter WHERE p.book_id = ? AND p.printed_page = ?')
    .bind(book.id, page)
    .first<{ chapter: number | null; title: string | null }>();

  const onPage = async () =>
    (
      await db
        .prepare('SELECT number FROM questions WHERE book_id = ? AND printed_page = ? ORDER BY CAST(number AS INTEGER), number')
        .bind(book.id, page)
        .all<{ number: string }>()
    ).results.map((r) => r.number);

  // "question 2" when the page's exercises restart at 1 and this one is stored as B2;
  // "question 1b" / "1 ب" when the parts were stored as separate numbers marked (b) / (ب).
  let q = asked && /^\d+$/.test(asked) ? storedNumber(asked, await onPage()) : asked;
  // A tap-to-ask button with a label the parser doesn't know ("Page 71 Question think2").
  if (!q && ref.label && (await onPage()).includes(ref.label)) q = ref.label;
  if (q && /^\d+[a-f]$/.test(q) && !(await onPage()).includes(q)) {
    const marked = await partByMarker(db, book.id, page, q.slice(-1));
    if (marked) q = marked;
  }
  if (q) {
    const saved = await findExercise(db, book.id, book.textVersion, page, q, exerciseLangs(book, lang));
    if (saved) {
      await Promise.all([recordHit(db, saved.id), logStep(db, 'page_question')]);
      const shownLang = saved.lang as Lang;
      return {
        source: 'page_question',
        lang: shownLang,
        text: `**${R.exerciseHeader(page, q, shownLang)}**\n${saved.question}\n\n${saved.answer}`,
        answerRef: saved.id,
      };
    }
    const question = await db
      .prepare('SELECT text, chapter FROM questions WHERE book_id = ? AND printed_page = ? AND number = ?')
      .bind(book.id, page, q)
      .first<{ text: string; chapter: number | null }>();
    if (!question) {
      // Not in the question list, but the book's answer key has an answer for "(q)" on this page.
      const keyed = (await pagePassages(db, book.id, page, q)).filter((p) => p.source === 'answers' && new RegExp(`\\(\\s*${q.match(/^\d+/)?.[0] ?? q}\\s*\\)`).test(p.text));
      if (keyed.length) {
        const own = (await pagePassages(db, book.id, page)).filter((p) => p.source !== 'answers');
        return modelReply(rc, book, lang, input, {
          passages: [...keyed.slice(0, 2), ...own].slice(0, 3),
          save: null,
          extra: `The student asks about question ${q} on page ${page}. Give the book's MODEL ANSWER for question (${q.match(/^\d+/)?.[0] ?? q}) first. If the page has more than one part (A, B, C ...) with a question ${q}, give the answer for each part, labelled with its part letter.`,
          header: `${R.exerciseHeader(page, q, lang)}`,
          step: 'model',
        });
      }
      if (!pageRow) {
        await logStep(db, 'page_question');
        return { source: 'clarify', lang, text: R.pageNotInBook(page, lang) };
      }
      const nums = await onPage();
      await logStep(db, 'page_question');
      const parts = nums.filter((n) => n.startsWith(q) && /^\d+$/.test(q) && n !== q && !/\d/.test(n.slice(q.length)));
      if (parts.length) {
        return {
          source: 'clarify',
          lang,
          text: R.questionParts(page, q, parts.map((p) => p.slice(q.length)), lang),
          suggestions: parts.slice(0, 6).map((n) => R.suggestion(page!, n, lang)),
        };
      }
      if (!nums.length) {
        // No numbered questions found on this page: explain the page with the student's question.
        return modelReply(rc, book, lang, input, {
          passages: await pagePassages(db, book.id, page, undefined, 6),
          save: null,
          extra: `The student asks about question ${q} on page ${page}. Answer from that page's text; if no question ${q} is there, explain what the page is about.`,
          step: 'model',
        });
      }
      return {
        source: 'clarify',
        lang,
        text: R.questionNotOnPage(page, q, nums, lang),
        suggestions: nums.slice(0, 6).map((n) => R.suggestion(page!, n, lang)),
      };
    }
    // A real book question without a saved answer yet: write it once, save it for everyone.
    // The book's own model answer for this question (answer key) comes first, then the page text.
    const pagePs = await pagePassages(db, book.id, page, q, 4);
    const vec = await embedOne(rc, question.text);
    const found = await searchBook(db, book.id, question.text, vec, 6);
    const keyed = pagePs.filter((p) => p.source === 'answers').slice(0, 1);
    const passages = sourceFirst(dedupe([...keyed, ...pagePs.filter((p) => p.source !== 'answers').slice(0, 2), ...found.passages])).slice(0, 8);
    return modelReply(rc, book, lang, { ...input, message: `${question.text}` }, {
      passages,
      save: { kind: 'exercise', page, qno: q, question: question.text, vec },
      extra: `The student asks book question ${q} on page ${page}. Answer that question fully, like a model answer for the exercise.`,
      header: `${R.exerciseHeader(page, q, lang)}`,
      step: 'model',
    });
  }

  // Page only.
  if (!pageRow) {
    await logStep(db, 'page_question');
    return { source: 'clarify', lang, text: R.pageNotInBook(page, lang) };
  }
  if (ref.bare) {
    const nums = await onPage();
    if (!nums.length) return null; // no exercise questions: explain the page instead
    await logStep(db, 'page_question');
    return {
      source: 'clarify',
      lang,
      text: R.questionsOnPage(page, nums, pageRow.title, lang),
      suggestions: nums.slice(0, 6).map((n) => R.suggestion(page!, n, lang)),
    };
  }
  return null; // "explain page 63": handled by the model with that page's text
}

function chapterNote(c: Chapter): string {
  return `The student asks about Unit/Chapter ${c.number}, "${c.title}" (pages ${c.startPage}${c.endPage ? `-${c.endPage}` : ''}). The passages are from that chapter, in book order.`;
}

function dedupe(ps: Passage[]): Passage[] {
  const seen = new Set<number>();
  return ps.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

// ---------- the pipeline ----------

export async function answerMessage(rc: RunCtx, book: Book, input: ChatInput): Promise<Reply> {
  const { db, cfg } = rc;
  const message = input.message.trim();
  const ref = parsePageRef(message);
  const detected = detectLang(message);
  // "page 63 question 2" has no language of its own: follow the app language.
  // "Roman Urdu mein samjhao" / "explain in Urdu": the language the student asks for.
  const lang: Lang =
    requestedLang(message) ?? (!detected || (ref?.bare && detected === 'en') ? (input.uiLang === 'ur' ? 'ur' : 'en') : detected);

  // 0. Safety and rule-changing attempts: fixed replies, no model.
  const unsafe = unsafeKind(message);
  if (unsafe === 'self_harm') {
    await logStep(db, 'blocked');
    return { source: 'blocked', lang, text: R.selfHarm(lang) };
  }
  if (unsafe || isJailbreak(message)) {
    await logStep(db, 'blocked');
    return { source: 'blocked', lang, text: R.offTopic(book, lang) };
  }

  // a. Small talk.
  const st = await smallTalk(db);
  const intent = matchSmallTalk(message, st.patterns);
  if (intent) {
    const options = st.replies.get(`${intent}:${lang}`) ?? st.replies.get(`${intent}:en`) ?? [];
    const reply = pick(options);
    if (reply) {
      await logStep(db, 'smalltalk');
      return { source: 'smalltalk', lang, text: fillTemplate(reply, { book: lang === 'ur' ? book.labelUr : book.labelEn }) };
    }
  }

  // b. "exercise 1.1 A 3": the book's answer key for that exercise part.
  const ex = parseExerciseRef(message);
  if (ex) {
    const keyed = await exercisePassages(db, book.id, ex.exercise, ex.part);
    if (keyed.length) {
      const own = await pagePassages(db, book.id, keyed[0]!.page);
      const item = ex.item ? ` question (${ex.item})` : '';
      return modelReply(rc, book, lang, input, {
        passages: [...keyed.slice(0, 2), ...own.filter((p) => p.source !== 'answers')].slice(0, 3),
        save: null,
        extra: `The student asks about Exercise ${ex.exercise}${ex.part ? ` part ${ex.part}` : ''}${item}. Give the book's MODEL ANSWER${item ? ` for${item}` : 's'} first, then explain briefly.`,
        step: 'model',
      });
    }
  }

  // b. Page and question.
  let pageOnly: number | undefined;
  if (ref) {
    const r = await pageReply(rc, book, lang, input, ref);
    if (r) return r;
    pageOnly = ref.page;
  }

  const followUp = isFollowUp(message, input.history.length > 0);
  const key: MemoryKey = { bookId: book.id, lang, model: cfg.chat_model, textVersion: book.textVersion };

  // c. Shared answer memory (self-contained questions only).
  if (!followUp) {
    const exact = await findSaved(db, key, message, null, cfg.match_threshold);
    if (exact) {
      await Promise.all([recordHit(db, exact.id), logStep(db, 'memory')]);
      return { source: 'memory', lang, text: exact.answer, answerRef: exact.id };
    }
  }

  const lastUser = [...input.history].reverse().find((h) => h.role === 'user')?.text ?? '';
  const searchText = followUp ? `${lastUser} ${message}`.trim() : message;
  const vec = await embedOne(rc, searchText);

  if (!followUp && vec) {
    const similar = await findSaved(db, key, message, vec, cfg.match_threshold);
    if (similar) {
      await Promise.all([recordHit(db, similar.id), logStep(db, 'memory')]);
      return { source: 'memory', lang, text: similar.answer, answerRef: similar.id };
    }
  }

  // d. Find the book text: the page asked for, the chapter asked for, or a search of the whole book.
  let passages: Passage[];
  let extra: string | undefined;
  const chapterNo = pageOnly === undefined ? parseChapterRef(message) ?? (followUp ? parseChapterRef(lastUser) : null) : null;
  const chapter = chapterNo ? (await bookChapters(db, book.id)).find((c) => c.number === chapterNo) : undefined;
  if (pageOnly !== undefined) {
    passages = await pagePassages(db, book.id, pageOnly, undefined, 6);
  } else if (chapter) {
    const [inChapter, found] = await Promise.all([chapterPassages(db, book.id, chapter, 8), searchBook(db, book.id, searchText, vec, 6)]);
    const inside = (p: Passage) => p.page >= chapter.startPage && p.page <= (chapter.endPage ?? chapter.startPage + 15);
    passages = dedupe([...found.passages.filter((p) => inside(p) && p.score >= cfg.search_low), ...inChapter]).slice(0, 10);
    extra = chapterNote(chapter);
  } else {
    const found = await searchBook(db, book.id, searchText, vec, 8);
    // Nothing in the book: an empty list makes the model answer from general knowledge (it says so first).
    passages = found.best < cfg.search_low ? [] : found.passages.filter((p) => p.score >= cfg.search_low);
  }

  // e. The model, with a small prompt. Borderline matches are decided by the model under the strict rule.
  return modelReply(rc, book, lang, input, {
    passages,
    extra,
    save: followUp ? null : { kind: 'chat', key, vec: followUp ? null : vec },
    step: followUp ? 'model_followup' : 'model',
  });
}
