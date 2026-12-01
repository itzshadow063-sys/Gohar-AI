-- Short fingerprints of the stored vectors (128 bytes as hex text instead of 1,028 bytes).
-- Searching compares fingerprints first, so each request stays within the free plan's
-- 10 ms of computer time. Filled together with `embedding` by /admin/embed and when
-- answers are saved. Passages embedded before this change are embedded again
-- (about $0.00001 per book).
ALTER TABLE passages ADD COLUMN bits TEXT;
ALTER TABLE answers ADD COLUMN bits TEXT;
