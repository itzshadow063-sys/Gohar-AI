-- Cloudflare retired @cf/qwen/qwen3-30b-a3b-fp8 on 20 Nov 2026. Gemma 4 becomes the main model
-- (thinking switched off in the code) and gpt-oss-20b the backup. Prices from Cloudflare's
-- Workers AI pricing page, 3 Dec 2026 (USD per million tokens).
UPDATE config SET value = '"@cf/google/gemma-4-26b-a4b-it"' WHERE key = 'chat_model' AND value = '"@cf/qwen/qwen3-30b-a3b-fp8"';
UPDATE config SET value = '"@cf/openai/gpt-oss-20b"' WHERE key = 'backup_model' AND value = '"@cf/google/gemma-4-26b-a4b-it"';
UPDATE config SET value = json_set(value, '$."@cf/openai/gpt-oss-20b"', json('{"in":0.2,"out":0.3}')) WHERE key = 'prices';
