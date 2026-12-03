-- Where a passage comes from, so the chat checks the book's own answers first:
--   'answers' : the book's answer key (model answers), one passage per exercise part
--   'teacher' : teacher material inside the book (Teaching Focus, Teacher's Corner, ...)
--   'text'    : the lesson text
ALTER TABLE passages ADD COLUMN source TEXT NOT NULL DEFAULT 'text';
CREATE INDEX passages_book_page ON passages(book_id, printed_page);
