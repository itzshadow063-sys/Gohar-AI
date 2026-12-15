-- 15 Dec 2026: answers were not accurate enough. DeepSeek V4.1 Flash answered real student
-- questions much better than Gemma 4 in a side-by-side test (English, Urdu, maths, Roman Urdu),
-- for about $0.002 an answer. Gemma 4 becomes the backup. Saved chat answers are kept per model,
-- so old Gemma answers are no longer reused.
UPDATE config SET value = '"@cf/deepseek-ai/deepseek-v4.1-flash-1214"' WHERE key = 'chat_model';
UPDATE config SET value = '"@cf/google/gemma-4-26b-a4b-it"' WHERE key = 'backup_model';
UPDATE config SET value = json_set(value, '$."@cf/deepseek-ai/deepseek-v4.1-flash-1214"', json('{"in":0.3,"out":1.2}')) WHERE key = 'prices';
