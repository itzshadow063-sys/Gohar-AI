# Gohar AI — owner guide (plain language)

Last updated: 1 Dec 2026.

## 1. What is built and tested

Everything below was tested on my side with **demo books I wrote for testing** (not Gohar's books). Nothing is live yet.

| Part | What it does | Tested? |
|---|---|---|
| **Server (API)** | Answers every message **cheapest first**: greetings, "page 63 question 2", saved answers, "not in your book" and blocked messages all cost nothing. Only new questions use AI. | Yes: 185 automatic checks pass |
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

## 4. What I need from you tomorrow (Saturday) morning

1. **Cloudflare:** a **free** account and an **API token** pasted into the secure form I show you (never in the chat). This is the main blocker. Then, for AI beyond the free daily amount: in the dashboard, open **AI → AI Gateway**, create a gateway named **gohar-ai** (switch request logging off: students' questions don't need to be kept there), set it to pay with **credits** ("Unified billing"), and load **$20** of credits. Tell me when it's done and I'll switch Gohar AI to use it (one setting). The menu names may differ slightly; tell me what you see.
2. **GitHub:** done: the code is at github.com/itzshadow063-sys/Gohar-AI. It is **public**; switch it to private (repo Settings → Danger Zone → Change visibility), then I'll upload the newest changes.
3. **Your Windows PC:** open the Claude desktop app → Settings → Claude Code → Remote Control, and share the **books folder** and `D:\ARL technology`. Then I can run the book script with you and read ARL.
4. **Logo:** look at the new Gohar AI logo and loading screen and say if Gohar likes them (or send Gohar's official logo).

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

Gohar wants official store apps on both, in **one trusted person's name** (no D-U-N-S number needed). The steps, costs ($25 once for Google, $99 a year for Apple), the 12-tester rule for Google, the permission letter, the timeline and ready-to-copy listing texts are in **docs/STORES.md**. The web app still goes live first, so the QR code works for everyone right away.

## 7. Reminder: Google developer verification (2027)

Google is bringing in **developer verification for Android apps installed from outside the Play Store**, and it will reach Pakistan in 2027. After that, phones may refuse apps from unverified developers. **The person who owns the Google Play account is verified through Google Play**, so the store app is covered. The APK from a website would need the same verification. Google may charge a small fee; check when you register.

## 8. How to use the owner tools

- **Owner page:** open `https://<api address>/admin` and paste the admin token (it's in `secrets/admin-token.txt` after deploying; keep it private).
- **Command line** (I can run these for you):
  - `node scripts/owner.mjs stats`: today's spend, and messages answered free vs by AI.
  - `node scripts/owner.mjs pregenerate all`: shows the cost first; nothing is made without `--yes`.
  - `node scripts/owner.mjs config arl_mode '"active"'`: switch ARL on, only after the shadow check shows answers are unchanged.
