# Gohar AI — build progress

Working notes so work can resume after a break. Owner-facing summary is in docs/OWNER_GUIDE.md.

## Ready-made answers (Fri 4 Dec)
- All 33 books: 6,550 exercise questions read; 6,529 have a saved answer (served free and instantly), 21 still
  answered live. One-time cost $1.31 of the $3.00 approved.
- Book exercise questions use their own rules (prompts.ts, `exercise`): always answered, maths working shown,
  True/False in words; Islamiat only from the book text, never Quran/hadith/dua from memory.
- Non-answers ("the book does not say", Urdu "فراہم کردہ … نہیں") are never saved; filler openings trimmed.
- Question labels like b2, iv, a, think2 are understood when typed or tapped (pageq.ts LABEL_RE / label).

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
- Cloudflare API token (deploy, D1, model test). Free Workers plan; AI from the free daily amount, then prepaid AI Gateway credits ($20 top-up). Set ai_gateway_id once the owner has created the gateway.
- Owner to approve the new Gohar AI logo (or send Gohar's official one).
- Books folder on the Windows PC + Tesseract for Urdu OCR if needed.
- ARL repo (D:\ARL technology) not reachable from the cloud: protocol in api/src/ai/arl.ts is an assumption.
- GitHub repo for the code (cloud session cannot create one).

## 1 Dec 2026: free plan + prepaid AI credits (no card bound to Cloudflare)
- Owner wants credits, not a card on file: Cloudflare free Workers plan + AI Gateway prepaid credits (Unified Billing, 5% fee).
- New setting `ai_gateway_id` (default ''): every Workers AI call passes `{ gateway: { id } }`. deploy.sh sets it from AI_GATEWAY_ID.
- Cloudflare "no money" errors (3036 free allocation, 402 / insufficient credits) become CapReached('credits'): students get the daily-limit reply, backup model is not tried, the reserve is refunded, step `no_credit` is counted and the owner page shows a red box.
- Free plan = 10 ms CPU per request. Vector search rebuilt: 128-byte sign-bit fingerprints (`bits` column, migration 0004) for a short list (24 passages / 10 saved answers), exact int8 cosine only for those + FTS hits. Bench: 1-8 ms per search up to 3,000 passages (was 17-35 ms). Must be confirmed on the live CPU-time metric.
- R2 binding removed (store apps instead of APK download); release-apk.sh explains how to switch it back on.

## 1 Dec 2026: logo and loading screen
- New mark: gold faceted gem (گوہر = gem) rising from an open book, AI sparkle; emerald #0E6B4F + gold. One drawing in scripts/brand.mjs makes every file: iOS/store icon (square, no transparency), Android adaptive icon (foreground, gradient background, monochrome for themed icons), splash icon, header tile, favicon, Play Store 512 icon, the site pages' logo, and app/public/index.html.
- Loading screen is one design in three places: native splash (green + mark, imageWidth 200) -> web first page (public/index.html, shows before the JS arrives) -> app splash (src/app/index.tsx: name, tagline EN/UR, pulsing gold dots, "Gohar Publishers"; respects reduce-motion). The web first page stays on top until the app's own mark has loaded, then fades (src/lib/webLoader.ts).
- PNGs shrunk losslessly (256-colour versions showed rings in the glow). make_placeholder_icons.py removed.

## 1 Dec 2026: everything except accounts
- Web app installable: manifest + 192/512/maskable icons + apple-touch-icon (brand.mjs), linked from public/index.html.
- /download is now "Get the app": open the web app now, Google Play / App Store buttons from stores.json (written by deploy.sh from PLAY_URL / APPSTORE_URL; "coming soon" until set), home-screen steps for Android and iPhone, EN/UR. release-apk.sh removed.
- deploy.sh also sets app_version android/ios update links (json_set) and writes the API/web URLs into app/eas.json.
- In-app About: link to the full privacy policy (PRIVACY_URL from EXPO_PUBLIC_WEB_URL, default gohar-ai.pages.dev) + voice bullet. e2e checks the link.
- store/: Play icon 512, feature graphic, screenshots (Play 1080x1920, App Store 1320x2868; EN 4 + UR 3) via scripts/store-pictures.mjs from the demo build (sample books; remake with DEMO_URL after real books).
- Tests: API 185, app 7, pipeline 16, e2e 4 (with privacy link).
- Left: only owner items (OWNER_GUIDE section 4): Cloudflare token + credits, support email, book PDFs via Remote Control, 20 real questions, one-time budget approval, Expo/Play/Apple accounts, permission letter, 12 testers, ARL folder.

## 2 Dec 2026: LIVE
- Web app https://gohar-ai.itzshadow063.workers.dev · API https://gohar-ai-api.itzshadow063.workers.dev (free plan). D1 gohar-ai (apac) with migrations 0001-0004; secrets DEVICE_SALT, ADMIN_TOKEN set (admin token in secrets/, gitignored).
- AI gateway gohar-ai created via API: collect_logs false, authentication true, workers_ai_billing_mode unified. config ai_gateway_id still '' (switch on with the model test, once books exist; then confirm credits really pay).
- Cloudflare token: user token via environment network secret (proxy-injected). It lacks Memberships:Read, so wrangler needs CLOUDFLARE_ACCOUNT_ID (kept in the session scratchpad, not in git).
- Pages is now "part of Workers" and asset uploads use a session JWT that the proxy overwrites (401). So the web app is a Worker with the files packed in as Data modules (web/, scripts/web-worker.mjs; ~0.9 MB gzip of 3 MB). deploy.sh does it.
- Bug found live and fixed: <style id="gohar-loader"> shared the loader's id, so hideWebLoader removed the style first and the loader stayed ~4 s. Renamed to gohar-loader-css; e2e now requires the loader gone within 2 s of the class screen.
- Live check: health/catalog/app-version 200; /, /download, /privacy, /chat, manifest 200; loader gone 15 ms after the class screen; no page errors.

## 3 Dec 2026: model answers and teacher notes first
- Owner: books include model answers and teacher resources; check them first. Books: 33 PDFs in Drive folder "Elevated Books" (owner gohar.publishers1). Drive connector downloads only files < 10 MB (just MathQuest 5), so the rest must come from the owner's PC.
- Book script: answerkey.py marks the "Answers" section (source 'answers'), parses "Exercise 1.1 / A. / (1)" and joins each part with its questions from the exercise page into one passage filed under that page; passages with Teaching Focus / Teacher's Corner etc. get source 'teacher'. MathQuest 5: 33 exercises, 135 answer parts, 36 teacher passages.
- API: migration 0005 (passages.source). Search boosts answers +0.08, teacher +0.03 and orders answers > teacher > text; prompt labels [p. N, MODEL ANSWER] / [p. N, TEACHER NOTE] with a rule to give the model answer first, unchanged. "page 6 question 3" puts the answer part holding "(3)" first, and answers even when the question list missed it. New "exercise 1.1 A 3" reference.
- Tests: API 194, pipeline 19. Checked locally with real MathQuest 5 (c5-math).
- All 33 books downloaded from Drive (owner allowed drive.google.com + drive.usercontent.google.com on the Default environment) and read into /home/user/books/out (container only; SQL in out/sql, all-books.sql loads locally with 10,154 statements).
- Urdu + Islamiyat PDFs store each joined letter group backwards ("جماعت" -> "امجتع"). visual_urdu.py groups letters sharing a right edge and reverses each group; per line it keeps whichever version reads more like Urdu. Tesseract Urdu OCR was tried: unusable (garbage, minutes per page).
- 10 English-medium books are picture-only: Tesseract English OCR (250 dpi), about 1 minute per book with 4 workers. Five of them have no readable page numbers: PDF page order is used (check against the printed book).
- Page numbers stuck to Urdu headers ("اُردُو جماعت اوّل11") are now read.
- Only MathQuest 5 has an answer-key section. Teacher material found in 32 of 33 books (Teacher's Note, Dear Teachers, اساتذہ کرام ...).
- Not done: chapters are missing for most books (headings are not "Unit N"); Urdu exercise questions are not split out. Going live needs Cloudflare (api.cloudflare.com is blocked in the Default environment) and the owner's go-ahead.

## 3 Dec 2026: Android builds, books fixed
- Expo team ibrahim063s-team, project gohar-ai (c1d46a88...). Builds: APK (preview) and AAB (production, versionCode 2) FINISHED; keystore on Expo. expo-asset added (peer of expo-audio).
- Someone uploaded 33 books (Prep-Class 5) from the PC. Text is poor OCR (English: page images) and InPage glyph damage (Urdu); question detection found ~0 in Urdu books; nothing embedded.
- Qwen3-30b was deprecated by Cloudflare 2026-11-20 (error 5028); Gemma 4 burned all tokens on reasoning (empty content). Fix: chat_template_kwargs.enable_thinking=false for gemma-4, reasoning_effort low for gpt-oss; main gemma-4, backup gpt-oss-20b (migration 0005).
- New owner routes /admin/exercise-pages, /admin/read-exercises + scripts/read-exercises.mjs: AI reads each exercise page's text and stores questions with printed numbers. English: gpt-oss-20b (numbers as printed). Urdu: Gemma 4 (gpt-oss found nothing in Urdu).
- Lookup fallbacks: 'question 2' -> only B2 on page; '1b'/'1 ب' -> question whose text is marked (b)/(ب).
- All 33 books embedded (fingerprints). one_time_budget_usd 1.5; ai_gateway_id gohar-ai.

## 4 Dec 2026: keyboard fix, Google Play upload
- Typing box stays above the keyboard (Android edge-to-edge: KeyboardAvoidingView padding; web: visualViewport + interactive-widget). e2e test 5 simulates a keyboard (fails without the fix).
- Builds: APK 91b04185 and AAB d8e4c9b5 (versionCode 4) FINISHED.
- Owner reports the Google Play setup and closed-testing upload are done (via Claude in Chrome, using store/ assets and 0-PROMPT-FOR-CLAUDE-IN-CHROME.txt).
- Next: Google's review of the closed-test release; 12 testers opt in and keep the app 14 days; then apply for production. Before production: remake store screenshots from the real books.

## 15 Dec 2026: more accurate answers (PR 1)
- Found the live API was deployed from branch 73m1jy, without main's Dec 3-4 exercise work: both are merged now (plus the covers branch).
- Model test on 14 real questions: DeepSeek V4.1 Flash (thinking off) most accurate, Urdu included; gpt-oss-120b switched languages, GLM 5.3 returned empty answers. Main = DeepSeek, backup = Gemma 4 (migration 0007).
- With reasoning_effort low DeepSeek can think for 4,000+ tokens and return nothing: live answers use no thinking; pre-made answers think and retry without on an empty reply.
- Prompt sees up to 10 passages (14,000 chars) + BOOK CONTENTS. Chapter references read that chapter. Asked-for language (Roman Urdu / Urdu / English) wins.
- /admin/find-chapters run for all 45 books ($0.13; old chapter rows saved in the project files secrets/chapters-backup-2026-12-15.json).
- pregenerate redo:true remade all exercise answers with DeepSeek (one-time budget).
