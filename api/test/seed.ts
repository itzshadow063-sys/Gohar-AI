import demo from '../fixtures/demo-books.json';
import { fakeEmbed } from '../src/ai/fake';
import { questionNorm } from '../src/db/memory';
import { numbersSignature } from '../src/text/numbers';
import { fingerprint, quantize } from '../src/vectors';

interface BookFile {
  book: Record<string, string>;
  chapters: { number: number; title: string; start_page: number; end_page: number }[];
  pages: { printed_page: number; pdf_index: number; chapter: number; text: string }[];
  questions: { printed_page: number; number: string; chapter: number; text: string }[];
  answers: { printed_page: number; question_no: string; lang: string; question: string; answer: string }[];
}

/** Loads the demo books, with passage vectors made by the fake embedder (same one the tests use). */
export async function seedDemo(db: D1Database): Promise<void> {
  const stmts: D1PreparedStatement[] = [];
  let pid = 1;
  for (const f of (demo as { books: BookFile[] }).books) {
    const b = f.book;
    stmts.push(
      db
        .prepare('INSERT OR REPLACE INTO books (id, class_id, subject_id, syllabus, syllabus_ur, title_en, title_ur, language) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(b.id!, b.class_id!, b.subject_id!, b.syllabus!, b.syllabus_ur!, b.title_en!, b.title_ur!, b.language!),
    );
    for (const c of f.chapters) stmts.push(db.prepare('INSERT INTO chapters VALUES (?, ?, ?, ?, ?)').bind(b.id!, c.number, c.title, c.start_page, c.end_page));
    for (const p of f.pages) {
      stmts.push(db.prepare('INSERT INTO pages VALUES (?, ?, ?, ?, ?)').bind(b.id!, p.printed_page, p.pdf_index, p.chapter, p.text));
      const id = pid++;
      stmts.push(db.prepare('INSERT INTO passages (id, book_id, printed_page, chapter, text, embedding, bits) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, b.id!, p.printed_page, p.chapter, p.text, quantize(fakeEmbed(p.text)), fingerprint(fakeEmbed(p.text))));
      stmts.push(db.prepare('INSERT INTO passages_fts (text, book_id, passage_id) VALUES (?, ?, ?)').bind(p.text, b.id!, id));
    }
    for (const q of f.questions) stmts.push(db.prepare('INSERT INTO questions VALUES (?, ?, ?, ?, ?)').bind(b.id!, q.printed_page, q.number, q.chapter, q.text));
    for (const a of f.answers) {
      stmts.push(
        db
          .prepare(
            "INSERT INTO answers (book_id, lang, kind, question, question_norm, numbers_sig, embedding, answer, printed_page, question_no, model, book_text_version, created_at, bits) VALUES (?, ?, 'exercise', ?, ?, ?, ?, ?, ?, ?, 'book', 1, ?, ?)",
          )
          .bind(b.id!, a.lang, a.question, questionNorm(a.question), numbersSignature(a.question), quantize(fakeEmbed(a.question)), a.answer, a.printed_page, a.question_no, Date.now(), fingerprint(fakeEmbed(a.question))),
      );
    }
  }
  await db.batch(stmts);
}
