-- Gohar AI database (Cloudflare D1 / SQLite).
-- Stores only book text, saved answers and counters. No personal data:
-- devices are stored only as a one-way hash.

-- ---------- Catalogue ----------
CREATE TABLE classes (
  id        TEXT PRIMARY KEY,          -- '1'..'12', 'kg', 'nursery'
  label_en  TEXT NOT NULL,
  label_ur  TEXT NOT NULL,
  sort      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE subjects (
  id        TEXT PRIMARY KEY,          -- 'science', 'math', 'urdu', ...
  label_en  TEXT NOT NULL,
  label_ur  TEXT NOT NULL,
  icon      TEXT NOT NULL DEFAULT 'book',
  sort      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE books (
  id            TEXT PRIMARY KEY,      -- 'c5-science-punjab'
  class_id      TEXT NOT NULL REFERENCES classes(id),
  subject_id    TEXT NOT NULL REFERENCES subjects(id),
  syllabus      TEXT NOT NULL DEFAULT '',
  syllabus_ur   TEXT NOT NULL DEFAULT '',
  title_en      TEXT NOT NULL,
  title_ur      TEXT NOT NULL,
  language      TEXT NOT NULL DEFAULT 'en',   -- main language of the book: 'en' | 'ur'
  text_version  INTEGER NOT NULL DEFAULT 1,   -- bump when the book text is re-imported
  active        INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX books_class_subject ON books(class_id, subject_id, active);

-- ---------- Book content (from the book pipeline) ----------
CREATE TABLE chapters (
  book_id     TEXT NOT NULL,
  number      INTEGER NOT NULL,
  title       TEXT NOT NULL,
  start_page  INTEGER,
  end_page    INTEGER,
  PRIMARY KEY (book_id, number)
);

CREATE TABLE pages (
  book_id       TEXT NOT NULL,
  printed_page  INTEGER NOT NULL,      -- the number printed on the page
  pdf_index     INTEGER NOT NULL,      -- 1-based index inside the PDF
  chapter       INTEGER,
  text          TEXT NOT NULL,
  PRIMARY KEY (book_id, printed_page)
);

CREATE TABLE questions (
  book_id       TEXT NOT NULL,
  printed_page  INTEGER NOT NULL,
  number        TEXT NOT NULL,         -- '2', '2a', '3(ii)'
  chapter       INTEGER,
  text          TEXT NOT NULL,
  PRIMARY KEY (book_id, printed_page, number)
);

CREATE TABLE passages (
  id            INTEGER PRIMARY KEY,
  book_id       TEXT NOT NULL,
  printed_page  INTEGER NOT NULL,
  chapter       INTEGER,
  text          TEXT NOT NULL,
  embedding     BLOB                   -- int8 vector (bge-m3), filled by /admin/embed
);
CREATE INDEX passages_book ON passages(book_id);

CREATE VIRTUAL TABLE passages_fts USING fts5(
  text,
  book_id UNINDEXED,
  passage_id UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- ---------- Shared answer memory ----------
-- kind 'exercise': answer to a numbered book question (made in advance or on first ask).
-- kind 'chat'    : answer the model wrote for a self-contained question.
-- Only question and answer text are stored. Never a device id.
CREATE TABLE answers (
  id                 INTEGER PRIMARY KEY,
  book_id            TEXT NOT NULL,
  lang               TEXT NOT NULL,        -- 'en' | 'ur' | 'roman'
  kind               TEXT NOT NULL,        -- 'exercise' | 'chat'
  question           TEXT NOT NULL,
  question_norm      TEXT NOT NULL,
  numbers_sig        TEXT NOT NULL DEFAULT '',
  embedding          BLOB,
  answer             TEXT NOT NULL,
  printed_page       INTEGER,
  question_no        TEXT,
  model              TEXT NOT NULL,
  book_text_version  INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'live',  -- 'live' | 'reported' | 'approved' | 'removed'
  hits               INTEGER NOT NULL DEFAULT 0,
  created_at         INTEGER NOT NULL,
  last_hit_at        INTEGER
);
CREATE INDEX answers_match ON answers(book_id, lang, kind, numbers_sig, status);
CREATE INDEX answers_exercise ON answers(book_id, printed_page, question_no, lang);
CREATE INDEX answers_hits ON answers(status, hits DESC);
CREATE UNIQUE INDEX answers_exact_chat ON answers(book_id, lang, question_norm, model, book_text_version) WHERE kind = 'chat';

-- ---------- Small talk (editable without a new app version) ----------
CREATE TABLE smalltalk_patterns (
  pattern  TEXT PRIMARY KEY,       -- normalised phrase, e.g. 'assalam o alaikum'
  intent   TEXT NOT NULL           -- 'greet' | 'thanks' | 'ok' | 'bye' | 'who' | 'how_are_you'
);
CREATE TABLE smalltalk_replies (
  id      INTEGER PRIMARY KEY,
  intent  TEXT NOT NULL,
  lang    TEXT NOT NULL,           -- 'en' | 'ur' | 'roman'
  reply   TEXT NOT NULL,           -- may use {book}
  active  INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX smalltalk_replies_intent ON smalltalk_replies(intent, lang, active);

-- ---------- Pre-made teacher documents and pictures ----------
CREATE TABLE documents (
  book_id     TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  kind        TEXT NOT NULL,        -- 'worksheet' | 'test' | 'lesson_plan'
  lang        TEXT NOT NULL,
  body        TEXT NOT NULL,        -- JSON
  model       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (book_id, chapter, kind, lang)
);

CREATE TABLE images (
  id          TEXT PRIMARY KEY,
  book_id     TEXT NOT NULL,
  chapter     INTEGER,
  kind        TEXT NOT NULL,        -- 'chapter' (made in advance) | 'user'
  prompt      TEXT NOT NULL,
  prompt_norm TEXT NOT NULL,
  mime        TEXT NOT NULL DEFAULT 'image/jpeg',
  data        BLOB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'live',
  created_at  INTEGER NOT NULL
);
CREATE INDEX images_book ON images(book_id, prompt_norm);

-- ---------- Reports ----------
CREATE TABLE reports (
  id          INTEGER PRIMARY KEY,
  answer_id   INTEGER,
  book_id     TEXT NOT NULL,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  reason      TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open',   -- 'open' | 'closed'
  created_at  INTEGER NOT NULL
);
CREATE INDEX reports_status ON reports(status, created_at);

-- ---------- Teacher codes ----------
CREATE TABLE teacher_codes (
  code_hash   TEXT PRIMARY KEY,     -- SHA-256 of the code, never the code itself
  label       TEXT NOT NULL DEFAULT '',
  active      INTEGER NOT NULL DEFAULT 1,
  expires_at  INTEGER,
  uses        INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

-- ---------- Money and limits ----------
CREATE TABLE spend_daily (
  day        TEXT PRIMARY KEY,      -- Pakistan date 'YYYY-MM-DD'
  micro_usd  INTEGER NOT NULL DEFAULT 0,
  calls      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE rate (
  key     TEXT NOT NULL,
  win     INTEGER NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, win)
);

-- ---------- Owner statistics ----------
CREATE TABLE step_stats (
  day    TEXT NOT NULL,
  step   TEXT NOT NULL,
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, step)
);

CREATE TABLE arl_stats (
  day                     TEXT PRIMARY KEY,
  calls                   INTEGER NOT NULL DEFAULT 0,
  ok                      INTEGER NOT NULL DEFAULT 0,
  fallbacks               INTEGER NOT NULL DEFAULT 0,
  original_input_tokens   INTEGER NOT NULL DEFAULT 0,
  sent_input_tokens       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE config (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
