# Gohar AI — build progress

Working notes so work can resume after a break. Owner-facing summary is in docs/OWNER_GUIDE.md.

## Owner decisions (Sat 28 Nov)
- Official apps on Google Play AND the Apple App Store (docs/STORES.md). Store build profiles, iOS settings, privacy page done.
- Voice INPUT added (speech-to-text); answers remain text only (no text-to-speech).

## Scope change (owner, Sat 28 Nov): TEXT ONLY
No pictures, no generated documents, no teacher mode. Removed from app, server, database layout, owner tools and docs.

## Done (tested)
- API (Cloudflare Worker, `api/`): answer order a–e, small talk, page/question parser, shared answer memory,
  book search, spending cap ($2.95/day hard), rate limits, ARL adapter (shadow/active/off, fallback),
  reports, app version, owner page at /admin.
- Book pipeline (`pipeline/`, Python, runs on Windows): inspect / catalog / extract / report / sql. 16 tests pass.
- App (`app/`, Expo SDK 58): splash, class, subject, syllabus, chat (streaming, copy, report, suggestions,
  page/question button), drawer (new chat, recent chats, change book, language, about),
  all error/empty/limit/offline/update states, English + Urdu (RTL, Nastaliq). Typechecks.
- End-to-end test (`scripts/e2e.sh`): class -> subject -> "page 63 question 2" -> answer; Urdu; off-topic;
  reopen into chat; syllabus; offline + retry. 3 pass.

- Owner tools (`scripts/owner.mjs`), deploy (`scripts/deploy.sh`), APK release (`scripts/release-apk.sh`),
  bilingual download page (`site/download`), owner guide (`docs/OWNER_GUIDE.md`), app helper tests (7 pass).
- One-time budget (config one_time_budget_usd, default 0, max $50) for pre-made content; never uses the daily budget.

## Next (needs the owner — see docs/OWNER_GUIDE.md section 4)
1. Owner creates private GitHub repo itzshadow063-sys/gohar-ai -> add_repo (push) -> push all commits.
2. Cloudflare token + Workers Paid -> scripts/deploy.sh -> web app live.
3. Books on the Windows PC -> pipeline -> upload SQL -> owner.mjs embed all.
4. Model test (20 real questions), tune search_low / match_threshold, then pre-generate with approved one-time budget.
5. Sunday: APK build + signing (key backed up twice), release-apk.sh, real-phone tests, real install screenshots.
   The Android SDK downloads from dl.google.com, which this environment's network blocks: either allow that host
   (one approval, then build here for free) or use Expo's cloud build (owner logs in to expo.dev).
   Android config checked with `expo prebuild`: only the INTERNET permission, armeabi-v7a + arm64-v8a, minified release.

## Overnight (1:20 AM wake-up)
- All tests re-run: API 173, pipeline 16, app 7, e2e 3 pass.
- Saved-answer vectors cached per book for 2 minutes (usable status always re-checked in the database).
- Windows steps for the book script: pipeline/README.md. ARL notes: docs/ARL.md. Repo map: README.md.
- e2e setup sets a $1 test one-time budget (the real one stays $0 until the owner approves).

## Final check (6:30 AM wake-up, Sat 28 Nov)
- API 173, pipeline 16, app 7, e2e 3: all pass. Nothing else can move without the owner.

## Preview for the owner
- https://claude.ai/artifact/X98DVqJBMf7Ju4uiNvSbfo (screenshots of every screen/state, Friday night)

## Blocked on the owner (tomorrow)
- Cloudflare API token (deploy, D1, model test). Workers Paid plan ($5/month).
- Gohar logo file + brand colour (placeholder "G" mark and green #0E6B4F in use).
- Books folder on the Windows PC + Tesseract for Urdu OCR if needed.
- ARL repo (D:\ARL technology) not reachable from the cloud: protocol in api/src/ai/arl.ts is an assumption.
- GitHub repo for the code (cloud session cannot create one).
