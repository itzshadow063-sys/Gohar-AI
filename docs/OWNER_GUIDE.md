# Gohar AI — owner guide (plain language)

Last updated: Friday night, 27 Nov 2026.

## 1. What is built and tested

Everything below was tested on my side with **demo books I wrote for testing** (not Gohar's books). Nothing is live yet.

| Part | What it does | Tested? |
|---|---|---|
| **Server (API)** | Answers every message **cheapest first**: greetings, "page 63 question 2", saved answers, "not in your book" and blocked messages all cost nothing. Only new questions use AI. | Yes: 172 automatic checks pass |
| **Spending limit** | AI spending stops at **$2.95 a day**, even if many students ask at once. The limit can't be set higher. Saved answers keep working after it's reached. | Yes |
| **Per-phone limits** | 8 messages a minute and 200 a day per phone. | Yes |
| **Shared answer memory** | Each new AI answer is saved once and reused for everyone with the same book. Kept separate per language. Numbers must match exactly, so radius 5 never gets the radius 7 answer. Follow-ups ("why?") are not shared. A reported answer is not reused until you check it. | Yes |
| **Safety** | Rule-breaking messages ("ignore your instructions", "act as …"), off-topic and unsafe messages get a fixed reply. Self-harm messages get a caring reply that points to a trusted adult and 1122. | Yes |
| **App: web and Android, one codebase** | Splash → class → subject (→ syllabus, only when a subject has two books) → chat. The chip at the top shows the book; tap it to change. **Text only** (no pictures, no worksheets or other documents, no teacher mode). **Voice questions:** tap the microphone, speak in English, Urdu or Roman Urdu, tap again; the words become the question and the answer comes back as text (speech-to-text about $0.0005 per minute, inside the daily limit; the recording is not kept). Not yet tried with real voices or on a real phone. Streaming answers, copy, report, suggestions, a page-and-question button, recent chats on the phone, English ↔ اردو with right-to-left layout and the Nastaliq font. | Web version checked on a small-phone screen. Not yet on a real Android phone. |
| **Every state** | Loading, writing, no internet (banner with Try again), server error (Try again), daily limit, empty chat, new version. | Yes (web) |
| **End-to-end test** | A browser on a small-phone screen: class → subject → "page 63 question 2" → right answer in under 5 seconds. Also checks Urdu, off-topic, reopening straight into the chat, and offline + Try again. | Yes: 3 tests pass |
| **Book script (Windows)** | Reads the PDFs on your PC and keeps text only. Finds the number **printed** on each page, the chapters and the numbered exercise questions. Uses OCR only for pages without readable text (old InPage Urdu). The PDFs never leave your PC. | Yes: 16 checks pass, including a generated test PDF. Not yet run on Gohar's books. |
| **Owner page** | `…/admin` in a browser. Shows: today's spend; messages answered free vs by AI; most-used saved answers (approve or remove); reports; ARL check; settings. | Yes (local) |
| **Download page** | English and Urdu install steps for the Android app, with a warning to download only from this page. | Yes (looks right). The step pictures are drawings; real phone screenshots are still to come. |

## 2. Not verified yet (be honest with Gohar about these)

1. **Real AI answers.** Every test used a stand-in model. Answer quality, Urdu quality, speed and real cost per answer are **unknown until the 20-question model test** runs on Cloudflare.
2. **Gohar's real books.** Page numbers, chapters and exercise questions are detected automatically. This must be spot-checked on one English and one Urdu book first. Urdu books made in InPage may need OCR, and OCR quality for Nastaliq is uncertain.
3. **ARL.** Your `D:\ARL technology` folder can't be reached from this cloud session, so I couldn't read how ARL works. The connection in `api/src/ai/arl.ts` is my **best guess** and is switched to "shadow" (measure only). If ARL fails, students always get the answer straight from the model. **No ARL saving has been measured.** I won't quote one until it is.
4. **Android APK.** Not built or signed yet (Sunday). Not tested on a real phone.
5. **The "search the book" thresholds** (`search_low` 0.38, `match_threshold` 0.90) are starting values. They must be tuned on real books after the model test.
6. **Brand.** The logo is a placeholder "G" mark and the colour is a placeholder green (#0E6B4F). Send the logo file and I'll swap both. It's one setting.
7. **Prices.** The AI prices in the settings come from Cloudflare's price page, checked tonight: chat model $0.051 in / $0.335 out per million tokens; Gemma 4 $0.10 in / $0.30 out (from third-party sites, needs checking). The real bill must be compared with the owner page after day one.

## 3. Money

**Monthly running cost (hard limits in the code):**
- Cloudflare Workers Paid plan: **$5/month**.
- AI: at most **$2.95 a day**, plus at most $0.05 a day for search (so saved answers still work after the limit). Worst case for a full month: (2.95 + 0.05) × 31 + 5 = **$98**.
- Database, web hosting and file storage are covered by the plan's included amounts at the expected traffic. Only extreme traffic (over 10 million requests a month) would add small charges. The AI limit does not cover those.

**One-time costs (estimates; I'll show the real number before spending):**
- Making every book searchable: about **$0.05** in total.
- Answers made in advance for every exercise question: roughly **$4–7** for 36 books. This has its own **one-time budget**, separate from the students' daily limit. It is **$0 until you approve an amount**, and can't go above $50.
- 20-question model test: under **$0.05**.
- If both small models write weak Urdu, I'll **ask you** before making the Urdu content with a stronger model.

## 4. What I need from you tomorrow (Saturday) morning

1. **Cloudflare:** an account with the **Workers Paid plan ($5/month)**, plus an **API token** pasted into the secure form I show you (never in the chat). This is the main blocker.
2. **GitHub:** done: the code is at github.com/itzshadow063-sys/Gohar-AI. It is **public**; switch it to private (repo Settings → Danger Zone → Change visibility), then I'll upload the newest changes.
3. **Your Windows PC:** open the Claude desktop app → Settings → Claude Code → Remote Control, and share the **books folder** and `D:\ARL technology`. Then I can run the book script with you and read ARL.
4. **Logo file** (PNG, transparent background).

## 5. Plan

**Saturday**
1. Deploy the server and an empty web app (`scripts/deploy.sh`).
2. On your PC: install Python, then `py gohar_books.py inspect` on one English and one Urdu PDF. Check that the text reads correctly, then run the whole folder (`catalog` → check `books.csv` in Excel → `extract` → `report` → `sql`). Upload the text. Then, once you approve a small one-time budget (about $0.05 for all books), make the books searchable (`owner.mjs embed all`). Windows steps are in `pipeline/README.md`.
3. Fill the 20 real questions in `scripts/model-test-questions.json`, run `owner.mjs model-test --yes`, read the report together and pick the model.
4. With your approval of the one-time budget: make the exercise answers in advance.
5. **Web app live**, and send Gohar the link for the QR popup (they only change the popup link).

**Sunday**
1. Build and **sign the Android APK**. Back up the signing key in **two places** (for example your Google Drive and a USB stick). If it's lost, existing users can't update.
2. Upload the APK, publish the download page, take real install screenshots on a phone.
3. Test on real phones: a cheap 2 GB Android phone and an iPhone in Safari.

## 6. Official apps in Google Play and the App Store

Gohar wants official store apps on both. The steps, costs ($25 once for Google, $99 a year for Apple), the timeline and ready-to-copy listing texts are in **docs/STORES.md**. The web app still goes live first, so the QR code works for everyone on Sunday.

## 7. Reminder: Google developer verification (2027)

Google is bringing in **developer verification for Android apps installed from outside the Play Store**, and it will reach Pakistan in 2027. After that, phones may refuse apps from unverified developers. **Gohar Publishers should register as a verified Android developer before then**, in the company's name, using the same signing key. Google may charge a small fee; check when you register.

## 8. How to use the owner tools

- **Owner page:** open `https://<api address>/admin` and paste the admin token (it's in `secrets/admin-token.txt` after deploying; keep it private).
- **Command line** (I can run these for you):
  - `node scripts/owner.mjs stats`: today's spend, and messages answered free vs by AI.
  - `node scripts/owner.mjs pregenerate all`: shows the cost first; nothing is made without `--yes`.
  - `node scripts/owner.mjs config arl_mode '"active"'`: switch ARL on, only after the shadow check shows answers are unchanged.
