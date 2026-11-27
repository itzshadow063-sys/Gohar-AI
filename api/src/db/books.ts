import type { Book } from '../env';

const CACHE = new Map<string, { at: number; book: Book | null }>();
const TTL = 60_000;

export async function getBook(db: D1Database, id: string, now = Date.now()): Promise<Book | null> {
  const c = CACHE.get(id);
  if (c && now - c.at < TTL) return c.book;
  const r = await db
    .prepare(
      `SELECT b.id, b.class_id, b.subject_id, b.syllabus, b.title_en, b.title_ur, b.language, b.text_version,
              c.label_en AS c_en, c.label_ur AS c_ur, s.label_en AS s_en, s.label_ur AS s_ur
       FROM books b JOIN classes c ON c.id = b.class_id JOIN subjects s ON s.id = b.subject_id
       WHERE b.id = ? AND b.active = 1`,
    )
    .bind(id)
    .first<{
      id: string; class_id: string; subject_id: string; syllabus: string; title_en: string; title_ur: string;
      language: 'en' | 'ur'; text_version: number; c_en: string; c_ur: string; s_en: string; s_ur: string;
    }>();
  const book: Book | null = r
    ? {
        id: r.id,
        classId: r.class_id,
        subjectId: r.subject_id,
        syllabus: r.syllabus,
        titleEn: r.title_en,
        titleUr: r.title_ur,
        language: r.language,
        textVersion: r.text_version,
        labelEn: `${r.c_en} ${r.s_en}`,
        labelUr: `${r.c_ur} ${r.s_ur}`,
      }
    : null;
  CACHE.set(id, { at: now, book });
  return book;
}

export function clearBookCache(): void {
  CACHE.clear();
}
