# Gohar AI — owner guide (plain language)

Last updated: 3 Dec 2026.

## 0. Live now (2 Dec 2026)

| | Address |
|---|---|
| **Web app** (give this link to Gohar for the QR popup) | https://gohar-ai.itzshadow063.workers.dev |
| "Get the app" page | https://gohar-ai.itzshadow063.workers.dev/download |
| Privacy policy (for both stores) | https://gohar-ai.itzshadow063.workers.dev/privacy |
| Server (API) | https://gohar-ai-api.itzshadow063.workers.dev |
| Owner page | https://gohar-ai-api.itzshadow063.workers.dev/admin (admin token: `secrets/admin-token.txt`, kept off GitHub) |

Running on Cloudflare's **free plan**. AI is paid from your **prepaid credits** through the gateway **gohar-ai** (logging off).

**Books (3 Dec 2026):** 33 books are loaded (Prep to Class 5). Their text came from the PDFs by OCR, which was messy, so the AI re-read every exercise page and saved the questions with the book's own numbers (Urdu parts (الف), (ب) work too). All books are searchable. Cost of all this: under $0.50 from the credits.

**AI models:** Cloudflare retired the old main model (Qwen3) on 20 Nov 2026. Now: **Gemma 4** (main, "thinking" switched off so it answers quickly) and **gpt-oss-20b** (backup).

**When new books are uploaded:** `GOHAR_API=<server> node scripts/owner.mjs embed all`, then `node scripts/read-exercises.mjs <bookId ...>` (English books are best with `--model @cf/openai/gpt-oss-20b`, Urdu books with `--model @cf/google/gemma-4-26b-a4b-it`). Both are paid from the one-time budget.

**Web hosting note:** the web app is packed into a small Worker (`web/`, made by `scripts/web-worker.mjs`) instead of Cloudflare Pages: Cloudflare now hosts websites as Workers, and this cloud session can't use the separate file-upload step.

## 1. What is built and tested

Everything below was tested on my side with **demo books I wrote for testing** (not Gohar's books). Nothing is live yet.

| Part | What it does | Tested? |
|---|---|---|
| **Server (API)** | Answers every message **cheapest first**: greetings, "page 63 question 2", saved answers, "not in your book" and blocked messages all cost nothing. Only new questions use AI. | Yes: 185 automatic checks pass |
| **Spending limit** | AI spending stops at **$2.95 a day**, even if many students ask at once. The limit can't be set higher. Saved answers keep working after it's reached. | Yes |
| **Per-phone limits** | 8 messages a minute and 200 a day per phone. | Yes |
| **Shared answer memory** | Each new AI answer is saved once and reused for everyone with the same book. Kept separate per language. Numbers must match exactly, so radius 5 never gets the radius 7 answer. Follow-ups ("why?") are not shared. A reported answer is not reused until you check it. | Yes |
| **Safety** | Rule-breaking messages ("ignore your instructions", "act as …"), off-topic and unsafe messages get a fixed reply. Self-harm messages get a caring reply that points to a trusted adult and 1122. | Yes |
| **App: web, Android and iPhone, one codebase** | Loading screen → class → subject (→ syllabus, only when a subject has two books) → chat. The chip at the top shows the book; tap it to change. **Text only** (no pictures, no worksheets or other documents, no teacher mode). **Voice questions:** tap the microphone, speak in English, Urdu or Roman Urdu, tap again; the words become the question and the answer comes back as text (speech-to-text about $0.0005 per minute, inside the daily limit; the recording is not kept). Not yet tried with real voices or on a real phone. Streaming answers, copy, report, suggestions, a page-and-question button, recent chats on the phone, English ↔ اردو with right-to-left layout and the Nastaliq font. | Web version checked on a small-phone screen. Not yet on a real Android phone. |
| **Every state** | Loading, writing, no internet (banner with Try again), server error (Try again), daily limit, empty chat, new version. | Yes (web) |
| **End-to-end test** | A browser on a small-phone screen: class → subject → "page 63 question 2" → right answer in under 5 seconds. Also checks Urdu, off-topic, reopening straight into the chat, the privacy link, offline + Try again, and voice. | Yes: 4 tests pass |
| **Book script (Windows)** | Reads the PDFs on your PC and keeps text only. Finds the number **printed** on each page, the chapters and the numbered exercise questions. Uses OCR only for pages without readable text (old InPage Urdu). The PDFs never leave your PC. | Yes: 16 checks pass, including a generated test PDF. Not yet run on Gohar's books. |
| **Owner page** | `…/admin` in a browser. Shows: today's spend; messages answered free vs by AI; most-used saved answers (approve or remove); reports; ARL check; settings. | Yes (local) |
| **Logo and loading screen** | Gem-and-book logo on every icon (Android, iPhone, web, store). The same green loading screen on the phone's start screen, the web page (shows before the app has downloaded) and inside the app. | Yes (screenshots checked, English and Urdu) |
| **"Get the app" page** (`/download`) | English and Urdu: "Open Gohar AI now", Google Play and App Store buttons (they say "coming soon" until each store app is live), and how to put the web app on the home screen with the Gohar AI icon. | Yes (screenshots checked) |
| **Store pictures** (`store/`) | Google Play: icon 512, banner 1024 × 500, 4 English + 3 Urdu screenshots (1080 × 1920). App Store: 4 English + 3 Urdu screenshots (1320 × 2868). Made from the sample books; remade with Gohar's real books by one command (`node scripts/store-pictures.mjs`). | Yes (sizes checked) |
| **Privacy** | Full privacy policy page (English and Urdu), and a link to it inside the app (About and privacy). | Yes |

## 2. Not verified yet (be honest with Gohar about these)

1. **Real AI answers.** Every test used a stand-in model. Answer quality, Urdu quality, speed and real cost per answer are **unknown until the 20-question model test** runs on Cloudflare.
2. **Gohar's real books.** Page numbers, chapters and exercise questions are detected automatically. This must be spot-checked on one English and one Urdu book first. Urdu books made in InPage may need OCR, and OCR quality for Nastaliq is uncertain.
3. **ARL.** Your `D:\ARL technology` folder can't be reached from this cloud session, so I couldn't read how ARL works. The connection in `api/src/ai/arl.ts` is my **best guess** and is switched to "shadow" (measure only). If ARL fails, students always get the answer straight from the model. **No ARL saving has been measured.** I won't quote one until it is.
4. **Store apps.** Not built yet: building needs the free Expo account, uploading needs the store accounts. Not tested on a real phone.
5. **The "search the book" thresholds** (`search_low` 0.38, `match_threshold` 0.90) are starting values. They must be tuned on real books after the model test.
6. **Brand.** The Gohar AI logo is new: a gold gem (گوہر) rising from an open book, with a small sparkle for AI, in emerald green and gold. It's used for the app icon, the loading screen, the header, the web page and the store icon. If Gohar Publishers has an official logo or colour that must be used instead, send it: everything is made from one drawing (`scripts/brand.mjs`), so changing it takes minutes.
7. **Prices.** The AI prices in the settings come from Cloudflare's price page, checked tonight: chat model $0.051 in / $0.335 out per million tokens; Gemma 4 $0.10 in / $0.30 out (from third-party sites, needs checking). The real bill must be compared with the owner page after day one.

## 3. Money

**No card bound to Cloudflare, no subscription.** Gohar AI runs on Cloudflare's **free plan**. AI is paid with **prepaid credits**: you load money once, and each AI call is taken from that balance.

**How AI is paid, in order:**
1. **Cloudflare's free daily amount** (10,000 "neurons" a day, roughly 400 new AI answers). Costs nothing.
2. Then the **prepaid AI credits** in your Cloudflare account. Cloudflare adds 5% when you buy them ($20 of credit costs $21).
3. **Our own limit stays on:** at most **$2.95 a day** of AI, plus at most $0.05 a day for search. So one busy day can't empty the balance. Worst case for a full month: (2.95 + 0.05) × 31 = **$93**.
4. If the credits run out, students see the friendly "daily limit, come back tomorrow" message (not an error), saved answers keep working, and the owner page shows a red **"AI credits are used up"** box. Top up and it works again straight away.

**What to have ready now:** **$21** (a $20 top-up). That covers the one-time work below and the first weeks.

**Free plan limits (checked against Cloudflare's pages):**
- Each request may use only **10 ms of computer time**. The book search was rebuilt to fit: it compares short "fingerprints" first and the full numbers only for the best few dozen. Measured: about 1–8 ms per search, for books up to 3,000 passages. **Must be checked on the live server** in the first days (Cloudflare dashboard → Workers → gohar-ai-api → Metrics → CPU time). If students ever get errors from it, the fix is the $5/month Workers Paid plan.
- 100,000 requests a day, and the database's free daily reads and writes: enough for several thousand students a day.
- Web app hosting (Pages): free.
- **No file storage (R2)**: the apps come from Google Play and the App Store. Offering the Android APK on Gohar's website as well would need R2 switched on (its free amount is enough).

**One-time costs (estimates, paid from the same credits; I'll show the real number before spending):**
- Making every book searchable: about **$0.05** in total.
- Answers made in advance for every exercise question: roughly **$4–7** for 36 books. This has its own **one-time budget**, separate from the students' daily limit. It is **$0 until you approve an amount**, and can't go above $50.
- 20-question model test: under **$0.05**.
- If both small models write weak Urdu, I'll **ask you** before making the Urdu content with a stronger model.

## 4. What's left: only accounts, keys and Gohar's own material

The product is finished on my side. Everything below needs a person: a login, a payment, a signature or a file only Gohar has. Each step says what I do once you've done it.

| # | You do | Cost | Then I do |
|---|---|---|---|
| 1 | ~~Cloudflare account + API token~~ **done** | $0 | ~~Put it online~~ **done, 2 Dec** |
| 2 | ~~Cloudflare AI credits~~ **bought**; gateway created by me | $21 | Switch the app to the credits when books are in. |
| 4 | **Gohar's book PDFs:** on your Windows PC, Claude desktop app → Settings → Claude Code → Remote Control, share the books folder | $0 | Run the book script with you (text only; PDFs never leave the PC), upload the text, make the books searchable (about $0.05). |
| 5 | **20 real questions** from Gohar teachers (`scripts/model-test-questions.json`) | under $0.05 | Run the model test, pick the model, tune the search settings. |
| 6 | **Approve the one-time budget** for ready-made exercise answers | about $4–7 | Make them in advance, so most exercise questions cost nothing afterwards. |
| 7 | **Expo account** (free) and log in when I ask | $0 | Build the Android and iPhone apps in Expo's cloud. |
| 8 | **Google Play** personal account + **permission letter** from Gohar + **12 testers' Gmail addresses** | $25 once | Upload the app, run the 14-day test, then send it for review. |
| 9 | **Apple Developer** individual account (when you're ready) | $99 a year | Build, upload and send for review. |
| 10 | **ARL:** share `D:\ARL technology` the same way as the books (optional) | $0 | Read how ARL works, fix the connection, measure real savings in shadow mode. |
| 11 | **Look at the logo** with Gohar | $0 | Swap it if they have an official one. |

Also: switch the GitHub repository to **private** (repo Settings → Danger Zone → Change visibility).

**Order:** 1 → 2 → 3 make the web app live (the QR code works for everyone). 4 → 5 → 6 put Gohar's books in. 7 → 8 → 9 make the store apps.

## 5. Official apps in Google Play and the App Store

Gohar wants official store apps on both, in **one trusted person's name** (no D-U-N-S number needed). The steps, costs ($25 once for Google, $99 a year for Apple), the 12-tester rule for Google, the permission letter, the timeline and ready-to-copy listing texts are in **docs/STORES.md**. The web app still goes live first, so the QR code works for everyone right away.

## 6. Reminder: Google developer verification (2027)

Google is bringing in **developer verification for Android apps installed from outside the Play Store**, and it will reach Pakistan in 2027. After that, phones may refuse apps from unverified developers. **The person who owns the Google Play account is verified through Google Play**, so the store app is covered. The APK from a website would need the same verification. Google may charge a small fee; check when you register.

## 7. How to use the owner tools

- **Owner page:** open `https://gohar-ai-api.itzshadow063.workers.dev/admin` and paste the admin token (it's in `secrets/admin-token.txt` after deploying; keep it private).
- **Command line** (I can run these for you):
  - `node scripts/owner.mjs stats`: today's spend, and messages answered free vs by AI.
  - `node scripts/owner.mjs pregenerate all`: shows the cost first; nothing is made without `--yes`.
  - `node scripts/owner.mjs config arl_mode '"active"'`: switch ARL on, only after the shadow check shows answers are unchanged.
  - `node scripts/brand.mjs`: remake every logo file after a change to the drawing.
  - `node scripts/store-pictures.mjs`: remake the store pictures (with `DEMO_URL=https://gohar-ai.itzshadow063.workers.dev/` once real books are in).
  - `PLAY_URL=… APPSTORE_URL=… bash scripts/deploy.sh`: once a store app is public, this lights up its button on the "Get the app" page and the in-app update link.
