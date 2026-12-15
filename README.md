# Gohar AI

Study helper for Gohar Publishers' books, for students, parents and teachers, in English, Urdu and Roman Urdu. **Text only:** no pictures and no generated documents. There is one Expo app for the Android APK and the web app, a Cloudflare Worker API with D1 (database) and Workers AI, and a Python script that turns book PDFs into text.

**Owner, start here:** [docs/OWNER_GUIDE.md](docs/OWNER_GUIDE.md) (plain language: what is built, what isn't verified yet, costs, plan).

| Folder | What it is | Tests |
|---|---|---|
| `api/` | Cloudflare Worker: `/v1/catalog`, `/v1/chat` (streamed), `/v1/report`, `/v1/app-version`, `/admin` | `cd api && npx vitest run` |
| `app/` | Expo (React Native + TypeScript) app for Android and web | `cd app && npx tsc --noEmit && npm test` |
| `pipeline/` | Book script for Windows (PDF → page text, printed page numbers, chapters, exercise questions → SQL) | `cd pipeline && python -m pytest tests` |
| `e2e/` | Browser test: class → subject → "page 63 question 2" → answer | `bash scripts/e2e.sh` |
| `scripts/` | `deploy.sh`, `owner.mjs` (owner tools), `brand.mjs` (logo, icons, loading screen), `store-pictures.mjs` (store screenshots), `build-demo.sh` (clickable demo with sample books), `subset_icons.py`, `serve-web.mjs` | |
| `site/download/` | Android download page (English and Urdu) | |
| `docs/` | Owner guide, ARL notes | |

## Answer order (cheapest first)
0. Unsafe or rule-changing messages get a fixed reply.
1. Small talk (the list is stored in the database) gets a fixed reply.
2. "page 63 question 2" returns the saved answer.
3. Shared answer memory: same book and language, matched by meaning, numbers must match exactly.
4. Not in the book gets a fixed reply.
5. Only then the model: at most 3 passages, the last 4 messages, about 250 words.

Inside steps 2 and 5 the book's own material is checked in this order: **model answers** (the book's answer key, one passage per exercise part, filed under the exercise's page), then **teacher notes** (Teaching Focus, Teacher's Corner ...), then the lesson text. "exercise 1.1 A 3" goes straight to the answer key. The book script finds both (`pipeline/gohar_pipeline/answerkey.py`); `passages.source` holds `answers` / `teacher` / `text` (migration 0005).

Every AI call goes through `api/src/ai/runner.ts`, which enforces the **$2.95/day** hard cap (and a separate one-time budget for content made in advance).

## Local development
```
cd api && pnpm install && npm run db:migrate:local && npm run dev   # local API, built-in fake model, no cost
cd app && npm install && EXPO_PUBLIC_API_URL=http://127.0.0.1:8787 npx expo start
```
`api/wrangler.local.jsonc` is for local development only: it has no real AI and uses a local database.
