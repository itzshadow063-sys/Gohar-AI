# ARL gateway: how Gohar AI uses it, and what still needs checking

ARL is the owner's prompt-compression proxy (repo at `D:\ARL technology`). The cloud build session could not open that folder, so the connection below is based on an **assumed protocol**. All of the ARL-specific code is in one file, `api/src/ai/arl.ts`, so it can be fixed in one place once the real ARL repo has been read.

## How Gohar AI calls ARL (step e only)

| Mode (`arl_mode`) | What students get | What happens with ARL |
|---|---|---|
| `off` | answer straight from the model | nothing |
| `shadow` (default) | answer straight from the model | the same request is **also** sent to ARL in the background. Both token counts and both answers are saved for comparison. This costs double for AI answers while it is on, and stays inside the $2.95 daily limit. |
| `active` | answer through ARL | if ARL is slow to start (over `arl_timeout_ms`, default 2.5 s) or returns an error, the answer comes **straight from the model** instead, so a student is never left without an answer |

Switch modes from the owner page (Settings) or with `node scripts/owner.mjs config arl_mode '"active"'`.

## Assumed protocol (check against the ARL repo)

- `POST {ARL_URL}/v1/chat/completions`, OpenAI-style body: `model`, `messages`, `max_tokens`, `stream`, `temperature`.
- Headers: `Authorization: Bearer {ARL_KEY}` and `x-arl-provider: workers-ai`.
- Streaming reply in OpenAI format (`choices[0].delta.content`), or JSON when `stream` is false.
- Token counts are read from headers `x-arl-original-tokens` and `x-arl-sent-tokens` (or `x-arl-compressed-tokens`), or from `usage.original_prompt_tokens` and `usage.prompt_tokens` in the body.

## Changes needed in the ARL repo

1. **A Workers AI provider route.** ARL forwards the model name it is given (for example `@cf/qwen/qwen3-30b-a3b-fp8`) to Cloudflare's OpenAI-compatible endpoint, `https://api.cloudflare.com/client/v4/accounts/<account id>/ai/v1/chat/completions`, using a Cloudflare API token that is stored in ARL (never in the app).
2. **A higher per-key rate limit** than the expected peak. Plan for at least 30 requests per second for the Gohar key at launch, and adjust after day one using the owner page numbers.
3. **Return both token counts** (before and after compression) as headers or in `usage`, so the saving can be **measured**.

## Measuring the saving

- The owner page's **ARL check** tab shows, per day: calls, fallbacks, input tokens before and after, tokens saved and **dollars saved** (tokens saved × the chat model's input price).
- A day only counts calls where **both** token numbers were reported. **No saving is quoted unless it was measured.**
- The same tab shows answer pairs (direct vs through ARL). Read 20–30 of them. If the answers are just as good, switch to `active`.

## Secrets

`ARL_URL` is a normal setting in `api/wrangler.jsonc`. `ARL_KEY` is a secret, set with `wrangler secret put ARL_KEY` or by `scripts/deploy.sh` when `ARL_KEY` is in the environment. It is never printed and never stored in the app.
