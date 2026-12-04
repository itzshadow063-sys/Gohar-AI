-- 20 Nov 2026: Cloudflare retired @cf/qwen/qwen3-30b-a3b-fp8 (every call fails).
-- Gemma 4 (was the backup) becomes the main model, with "thinking" turned off in code;
-- GLM 4.7 Flash is the new backup.
UPDATE config SET value = '"@cf/google/gemma-4-26b-a4b-it"' WHERE key = 'chat_model' AND value = '"@cf/qwen/qwen3-30b-a3b-fp8"';
UPDATE config SET value = '"@cf/zai-org/glm-4.7-flash"' WHERE key = 'backup_model' AND value = '"@cf/google/gemma-4-26b-a4b-it"';
UPDATE config SET value = json_set(value, '$."@cf/zai-org/glm-4.7-flash"', json('{"in":0.0605,"out":0.4}')) WHERE key = 'prices';
