-- Lets a new picture request reuse a saved picture with the same meaning.
ALTER TABLE images ADD COLUMN embedding BLOB;
