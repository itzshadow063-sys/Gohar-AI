import type { ChatMsg } from '../ai/types';

/**
 * Finding a book's units / chapters. Most books were imported without them (their headings are
 * not "Unit 1"), so "summarise chapter 2" could not find chapter 2. The AI reads the start of
 * every page once and lists where each unit / chapter / lesson begins.
 */

export interface FoundChapter {
  number: number;
  title: string;
  start_page: number;
}

const HEAD_CHARS = 220;

export function chapterMessages(bookTitle: string, heads: { page: number; text: string }[]): ChatMsg[] {
  const lines = heads.map((h) => `[page ${h.page}] ${h.text.replace(/\s+/g, ' ').trim().slice(0, HEAD_CHARS)}`);
  return [
    {
      role: 'system',
      content: [
        `You read the start of every page of the school book "${bookTitle}" (text copied from scans, so some words are broken).`,
        'List the units / chapters / lessons of the book in order, with the page where each one starts.',
        '- Use the unit or chapter number printed in the book when there is one; otherwise number them 1, 2, 3 in book order.',
        '- A new unit usually starts with its title and things like "Students\' Learning Outcomes", "SLOs", "Unit 3", "Chapter 3", "Lesson 3", "سبق", "باب" or "حاصلاتِ تعلم".',
        '- Write each title as printed, with spelling fixed. Leave out the contents page, glossary, answers and teacher pages.',
        '- If the book has no units at all (for example a book of only worksheets), return an empty list.',
        'Reply with JSON only, no other text: [{"number": 1, "title": "...", "start_page": 9}, ...]',
      ].join('\n'),
    },
    { role: 'user', content: lines.join('\n') },
  ];
}

/** Reads the model's list. Keeps only sensible rows: whole numbers, a title, pages in order. */
export function parseChapters(text: string, pages: number[]): FoundChapter[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const known = new Set(pages);
  const out: FoundChapter[] = [];
  const seen = new Set<number>();
  for (const r of raw as Record<string, unknown>[]) {
    const number = Number(r?.number);
    const start = Number(r?.start_page);
    const title = typeof r?.title === 'string' ? r.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    if (!Number.isInteger(number) || number < 1 || number > 99 || seen.has(number) || !title || !known.has(start)) continue;
    if (out.length && start <= out[out.length - 1]!.start_page) continue;
    seen.add(number);
    out.push({ number, title, start_page: start });
  }
  return out;
}

/** End page of each chapter: the page before the next one starts; the last runs to the end of the book. */
export function withEndPages(chapters: FoundChapter[], lastPage: number): (FoundChapter & { end_page: number })[] {
  return chapters.map((c, i) => ({ ...c, end_page: i + 1 < chapters.length ? chapters[i + 1]!.start_page - 1 : lastPage }));
}
