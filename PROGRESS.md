# Gohar AI — build progress

Working notes so work can resume after a break. Owner-facing summary is in docs/OWNER_GUIDE.md.

## Done (tested)
- API (Cloudflare Worker, `api/`): answer order a–e, small talk, page/question parser, shared answer memory,
  book search, spending cap ($2.95/day hard), rate limits, ARL adapter (shadow/active/off, fallback),
  pictures, teacher documents, reports, teacher codes, app version, owner page at /admin. 169 tests pass.
- Book pipeline (`pipeline/`, Python, runs on Windows): inspect / catalog / extract / report / sql. 16 tests pass.
- App (`app/`, Expo SDK 58): splash, class, subject, syllabus, chat (streaming, copy, report, suggestions,
  pictures, documents), drawer (new chat, recent chats, change book, language, teacher mode, about),
  all error/empty/limit/offline/update states, English + Urdu (RTL, Nastaliq). Typechecks.
- End-to-end test (`scripts/e2e.sh`): class -> subject -> "page 63 question 2" -> answer; Urdu; off-topic;
  reopen into chat; syllabus; offline + retry. 3 pass.

## Next
1. scripts: model test runner, pre-generation runner, embed runner, deploy script.
2. docs: OWNER_GUIDE.md (what was built / not verified / tomorrow's steps), download page (EN/UR).
3. Polish: app unit tests (markdown/sse), screenshot pass, APK build config (eas.json).

## Blocked on the owner (tomorrow)
- Cloudflare API token (deploy, D1, model test). Workers Paid plan ($5/month).
- Gohar logo file + brand colour (placeholder "G" mark and green #0E6B4F in use).
- Teacher code rule (system supports any number of codes, hashed, switch-off, end date).
- Books folder on the Windows PC + Tesseract for Urdu OCR if needed.
- ARL repo (D:\ARL technology) not reachable from the cloud: protocol in api/src/ai/arl.ts is an assumption.
- GitHub repo for the code (cloud session cannot create one).
