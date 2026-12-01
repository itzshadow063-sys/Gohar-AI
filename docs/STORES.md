# Putting Gohar AI in the Google Play Store and the Apple App Store

The same app code builds both store apps; nothing needs to be rebuilt by hand. The builds are made in Expo's cloud service (no Mac needed). What Gohar Publishers must do itself: create the two developer accounts and pay the fees.

## 1. What Gohar needs to do (accounts and fees)

| | Google Play | Apple App Store |
|---|---|---|
| Account | Google Play Console, **organisation** account in Gohar Publishers' name | Apple Developer Program, **organisation** account in Gohar Publishers' name |
| Fee | **$25 once** | **$99 every year** |
| Company proof | D-U-N-S number (free, from Dun & Bradstreet) and company documents | D-U-N-S number and company documents |
| Account checks | usually a few days | usually a few days to two weeks |
| App review | usually 1–7 days for a new app | usually 1–3 days |

**Why an organisation account:** the app is published as "Gohar Publishers", which parents trust. Google also requires new **personal** accounts to run a 14-day closed test with at least 12 testers before going public; organisation accounts skip that. A Google Play account also covers Google's 2027 Android developer verification.

**Getting the D-U-N-S number:** if Gohar doesn't have one yet, request it first (search "D-U-N-S number lookup"). It is free but can take several working days, and both stores need it.

Also needed:
1. **Expo account** (free) to make the store builds.
2. **A support email address** for Gohar AI. Both stores show it, and it goes on the privacy page.
3. **Confirm the app ID** `com.goharpublishers.ai`. **It can never be changed after the first upload.**

## 2. Timeline

- **Sunday:** the web app goes live. The QR code works for every student, on Android phones and iPhones, with no install.
- **As soon as each account is approved:** I build, upload and send each app for review.
- **About 1–3 weeks from now** (depending on the D-U-N-S number and account checks): both store apps are public.

Until the Play Store app is approved, the Android APK from Gohar's website can be offered as well. Once both stores are live, the download page switches to "Get it on Google Play" and "Download on the App Store".

## 3. Builds (Claude runs these with you)

```
cd app
npx eas-cli@latest login                                  # Gohar's Expo account
npx eas-cli@latest build --platform android --profile production   # .aab for Google Play
npx eas-cli@latest build --platform ios --profile production       # for the App Store (asks for the Apple login once)
npx eas-cli@latest submit --platform ios --profile production
```

The first Android upload is done by hand in Play Console (Internal testing → upload the `.aab`). Later uploads can be automatic. Expo keeps the signing keys. Also **download a backup of the Android upload key** (`eas credentials`) and keep it in two places.

Set `EXPO_PUBLIC_API_URL` in `app/eas.json` to the live API address first.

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

**Privacy policy URL:** `https://<web app address>/privacy` (published with the web app)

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

**Screenshots needed**
- Google: at least 2 phone screenshots, a 512 × 512 icon (ready: `store/play-icon-512.png`), and a 1024 × 500 feature graphic.
- Apple: iPhone 6.9-inch screenshots (1320 × 2868), at least 1. The app is iPhone-only (not iPad), so no iPad screenshots are needed.
- Claude can make these from the live app once real books are loaded.

## 6. Already prepared in the code

- iPhone and Android settings, and the app ID `com.goharpublishers.ai` (confirm it before the first upload).
- Permissions: Android asks only for internet and the microphone. The iPhone asks only for the microphone, with a clear reason shown to the user. No background audio, no location, no storage.
- Store builds (`app/eas.json`: `production` makes the Google `.aab` and the App Store build).
- The "New version, tap to update" message opens the right store on each phone. The store links are set on the owner page under `app_version`.
- Privacy policy page in English and Urdu (`site/privacy`), published with the web app.
