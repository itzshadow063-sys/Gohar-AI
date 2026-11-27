-- Pairs of answers from shadow mode (direct model vs. through ARL), so the owner
-- can check that ARL does not change answer quality before switching it on.
-- No device id is stored.
CREATE TABLE arl_shadow (
  id                 INTEGER PRIMARY KEY,
  day                TEXT NOT NULL,
  model              TEXT NOT NULL,
  question           TEXT NOT NULL,
  direct_answer      TEXT NOT NULL,
  arl_answer         TEXT NOT NULL,
  direct_in_tokens   INTEGER,
  arl_original_tokens INTEGER,
  arl_sent_tokens    INTEGER,
  created_at         INTEGER NOT NULL
);
CREATE INDEX arl_shadow_day ON arl_shadow(day);
