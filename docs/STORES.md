# Putting Gohar AI in the Google Play Store and the Apple App Store

The same app code builds both store apps; nothing needs to be rebuilt by hand. The builds are made in Expo's cloud service (no Mac needed). What Gohar Publishers must do itself: create the two developer accounts and pay the fees.

## 1. Accounts: in one person's name (chosen)

Gohar decided the store accounts will be in **one trusted person's name** (not a company account). So **no D-U-N-S number is needed**. The app is still called "Gohar AI", uses Gohar's books, and says "by Gohar Publishers" in its description.

| | Google Play | Apple App Store |
|---|---|---|
| Account | Google Play Console, **personal** account | Apple Developer Program, **individual** account |
| Fee | **$25 once** | **$99 every year** |
| Needed | A Gmail account, CNIC or passport, phone number, international card. Google also asks to confirm access to a **real Android phone** (Play Console app). | An Apple ID with two-step login, CNIC or passport, international card. Easiest from an **iPhone** with the Apple Developer app. |
| Shown in the store | The developer name chosen in Play Console | The person's **legal name** as the seller |
| Extra step | **New personal accounts must first run a closed test: at least 12 testers keep the app for 14 days** in a row, then apply for "production" (public). | none |
| Account checks | usually a few days | usually a few days |
| App review | usually 1–7 days | usually 1–3 days |

**Who should own the accounts:** someone Gohar trusts for the long term (for example the owner of Gohar Publishers). Whoever owns the accounts controls the app and its updates. Both stores can move the app to another account later (for example a company account), so this is not a final choice.

**Permission letter (important):** because the app uses Gohar Publishers' name and books but is published by a person, the stores may ask for proof of permission (Apple often does). Ask Gohar for a short signed letter on their letterhead, scanned as a PDF:

> Gohar Publishers allows [full name, CNIC number] to publish the "Gohar AI" app on Google Play and the Apple App Store, using the name Gohar Publishers and the content of our books. Signed: [name, position, date, stamp]

I add it to the review notes in both stores.

**The 12 testers (Google):** Gohar staff, teachers, family. Each needs an Android phone and a Gmail address, joins the test with a link I prepare, installs the app and keeps it for 14 days. Collect the 12+ Gmail addresses early.

Also needed:
1. **Expo account** (free) to make the store builds.
2. **Contact email:** the store accounts' own Gmail / Apple ID email is used (no separate support email). The privacy page says "contact Gohar Publishers".
3. **Confirm the app ID** `com.goharpublishers.ai`. **It can never be changed after the first upload.**

## 2. Timeline

- **As soon as Cloudflare is set up:** the web app goes live. The QR code works for every student, on Android phones and iPhones, with no install.
- **Google Play:** account checks (a few days) → closed test with 12 testers for **14 days** → apply for production → review → public. About **3–4 weeks** in total.
- **App Store:** account checks (a few days) → build and review (1–3 days). About **1–2 weeks**.

Once both stores are live, the download page switches to "Get it on Google Play" and "Download on the App Store".

## 3. Builds (Claude runs these with you)

**Set up (3 Dec 2026):** Expo team account `ibrahim063s-team`, project `gohar-ai` (expo.dev → Projects → gohar-ai). Claude builds with an Expo access key saved in the cloud environment's secrets, never in the code. The Android signing key was created by Expo and is kept on Expo's servers. **Download a backup copy of it once** (expo.dev → gohar-ai → Credentials → Android → Download keystore) and keep it in two safe places. The version number goes up automatically with each store build.


```
cd app
npx eas-cli@latest login                                  # Gohar's Expo account
npx eas-cli@latest build --platform android --profile production   # .aab for Google Play
npx eas-cli@latest build --platform ios --profile production       # for the App Store (asks for the Apple login once)
npx eas-cli@latest submit --platform ios --profile production
```

The first Android upload is done by hand in Play Console (Internal testing → upload the `.aab`). Later uploads can be automatic. Expo keeps the signing keys. Also **download a backup of the Android upload key** (`eas credentials`) and keep it in two places.

`scripts/deploy.sh` writes the live server address into `app/eas.json`, so deploy first, then build.

## 4. Store listing (ready to copy)

**App name:** Gohar AI: Study Helper

**Short description (Google, 80 characters):** Ask about your Gohar book by typing or speaking. Clear answers from your book.

**Subtitle (Apple, 30 characters):** Help with your Gohar books

**Category:** Education

**Full description:**

> Gohar AI is the official study helper for Gohar Publishers' school books.
>
> Choose your class and subject, then ask anything about your book, by typing or by speaking, in English, Urdu or Roman Urdu. Gohar AI answers in clear, simple text, only from your book.
>
> • Type a page and question number, like "page 63 question 2", to get the answer to an exercise question.
> • Ask about any topic in your book and get a simple explanation.
> • Speak your question: tap the microphone, ask, and read the answer.
> • Full Urdu support with right-to-left text.
> • Your chats stay on your phone. No login and no personal details needed.
>
> Gohar AI answers only from the book you choose and refuses questions that are not about it. AI can make mistakes: check with your book or your teacher, and tap Report if an answer is wrong.

**Urdu description:**

> گوہر اے آئی گوہر پبلشرز کی درسی کتابوں کے لیے سرکاری پڑھائی کا مددگار ہے۔ اپنی جماعت اور مضمون چنیں اور اپنی کتاب کے بارے میں لکھ کر یا بول کر انگریزی، اردو یا رومن اردو میں کچھ بھی پوچھیں۔ گوہر اے آئی صرف آپ کی کتاب سے آسان الفاظ میں لکھ کر جواب دیتا ہے۔ صفحہ اور سوال نمبر لکھیں، جیسے "صفحہ 63 سوال 2"، اور مشق کا جواب پائیں۔ کوئی لاگ اِن نہیں، آپ کی بات چیت صرف آپ کے فون پر رہتی ہے۔

**Keywords (Apple):** Gohar, textbook, homework, study, Urdu, science, maths, school, Pakistan

**Privacy policy URL:** `https://gohar-ai.itzshadow063.workers.dev/privacy`

## 5. Form answers

**Google Play: Data safety**
- Data collected:
  - *App activity → Other user-generated content* (questions): used for app functionality; not shared; not linked to the user.
  - *Audio → Voice or sound recordings*: processed **ephemerally** (only to turn speech into text), not stored, not shared.
  - *Device or other IDs* (a random app ID): used for app functionality and fraud prevention (daily limits).
- Data encrypted in transit: **yes**. No account, so there is nothing to delete on request beyond the anonymous data. Chats on the phone are deleted with the app.
- Ads: **none**.

**Google Play: Target audience and content**
- Target ages: include children (the app is for school students). This puts the app under Google's **Families policy**: no ads, a privacy policy, suitable content. Gohar AI meets these.
- AI-generated content: the app has an in-app **Report** button and content filters, which Google requires for apps that generate content with AI.
- Content rating: fill in the IARC questionnaire honestly (no violence, no user-to-user chat, no purchases). Expected: **Everyone / 3+**.

**Apple: App Privacy ("nutrition label")**
- *User Content → Other user content* (questions) and *Audio data* (voice, not stored): app functionality; not linked to identity; not used for tracking.
- *Identifiers → Device ID* (random app ID): app functionality; not linked to identity; not used for tracking.
- Tracking: **no**.

**Apple: Age rating and category**
- Category: **Education**. I recommend **not** choosing the special "Kids" category: it adds extra rules, such as a parent check before any link that leaves the app. The app still works for children.
- Answer the age-rating questions honestly. The app has no user-to-user chat, no web browsing and no purchases.
- **Export compliance:** already set in the app (it uses only standard encryption), so Apple won't ask.

**Store pictures (ready in `store/`)**
- Google Play: icon `store/play-icon-512.png`, feature graphic `store/play/feature-graphic-1024x500.jpg`, phone screenshots `store/play/en/1–4.jpg` (English listing) and `store/play/ur/1–3.jpg` (Urdu listing), 1080 × 1920.
- App Store: iPhone 6.9-inch screenshots `store/appstore/en/1–4.jpg` and `store/appstore/ur/1–3.jpg`, 1320 × 2868. The app is iPhone-only (not iPad), so no iPad screenshots are needed.
- They are made from the **sample books**. Once Gohar's books are live, remake them from the real app: `DEMO_URL=https://gohar-ai.itzshadow063.workers.dev/ node scripts/store-pictures.mjs`.

## 6. Already prepared in the code

- iPhone and Android settings, and the app ID `com.goharpublishers.ai` (confirm it before the first upload).
- Permissions: Android asks only for internet and the microphone. The iPhone asks only for the microphone, with a clear reason shown to the user. No background audio, no location, no storage.
- Store builds (`app/eas.json`: `production` makes the Google `.aab` and the App Store build).
- The "New version, tap to update" message opens the right store on each phone. The store links are set on the owner page under `app_version`.
- Privacy policy page in English and Urdu (`site/privacy`), published with the web app.
