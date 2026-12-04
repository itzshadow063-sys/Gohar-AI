// End-to-end test: a student opens the web app, picks a class and subject,
// asks "page 63 question 2" and gets the saved answer. Also checks Urdu, an
// off-topic question, and that the next visit opens straight into the chat.
// Run with: bash scripts/e2e.sh   (starts the local API and web app first)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:8081';
const vis = (id) => `[data-testid="${id}"]:visible`;

test('class -> subject -> question -> answer', { timeout: 90_000 }, async () => {
  const browser = await chromium.launch();
  // A small Android phone
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
    // The first page's loading screen is gone as soon as the app shows (not left up until its 4 s safety timer).
    await page.waitForFunction(() => !document.getElementById('gohar-loader'), null, { timeout: 2000 });
    await page.locator(vis('class-5')).click();
    await page.waitForSelector(vis('screen-subject'));
    await page.locator(vis('subject-science')).click();
    await page.waitForSelector(vis('empty-chat'));
    assert.match(await page.locator(vis('book-chip')).innerText(), /Class 5 · Science/);

    // Three taps to a working chat; now ask.
    const t0 = Date.now();
    await page.locator(vis('composer-input')).fill('page 63 question 2');
    await page.locator(vis('send')).click();
    const answer = page.locator(vis('answer-text')).last();
    await answer.waitFor({ timeout: 10_000 });
    await page.waitForSelector(vis('copy'));
    const text = await answer.innerText();
    assert.match(text, /Page 63, Question 2/);
    assert.match(text, /carbon dioxide/);
    assert.ok(Date.now() - t0 < 5000, 'answer should arrive within seconds');

    // Urdu question gets the Urdu answer.
    await page.locator(vis('composer-input')).fill('صفحہ ۶۳ سوال ۲');
    await page.locator(vis('send')).click();
    await page.waitForFunction(() => document.body.innerText.includes('کاربن ڈائی آکسائیڈ'), null, { timeout: 10_000 });

    // Off-topic: fixed reply.
    await page.locator(vis('composer-input')).fill('Who won the cricket world cup?');
    await page.locator(vis('send')).click();
    await page.waitForFunction(() => document.body.innerText.includes('I can only help with your Class 5 Science book'), null, { timeout: 10_000 });

    // Next launch opens straight into the chat for the same book.
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-chat'), { timeout: 20_000 });
    assert.match(await page.locator(vis('book-chip')).innerText(), /Class 5 · Science/);

    // The chat was saved on the device.
    await page.locator(vis('menu')).click();
    await page.waitForSelector(vis('drawer-chat'));

    // About: the full privacy policy is one tap away (the app stores ask for this).
    await page.locator(vis('drawer-about')).click();
    await page.waitForSelector(vis('privacy-link'));
    assert.match(await page.locator(vis('privacy-link')).innerText(), /privacy policy/i);
    assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`);
  } finally {
    await browser.close();
  }
});

test('syllabus choice appears only when a subject has two books', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  try {
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
    await page.locator(vis('class-6')).click();
    await page.locator(vis('subject-science')).click();
    await page.waitForSelector(vis('screen-syllabus'));
    await page.locator(vis('book-demo-c6-science-punjab')).click();
    await page.waitForSelector(vis('empty-chat'));
    assert.match(await page.locator(vis('book-chip')).innerText(), /Class 6 · Science · Punjab/);
  } finally {
    await browser.close();
  }
});

test('no internet: banner with retry, then the answer arrives', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await ctx.newPage();
  try {
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
    await page.locator(vis('class-5')).click();
    await page.locator(vis('subject-science')).click();
    await page.waitForSelector(vis('empty-chat'));
    await ctx.setOffline(true);
    await page.locator(vis('composer-input')).fill('page 63 question 1');
    await page.locator(vis('send')).click();
    await page.waitForSelector(vis('msg-error'), { timeout: 20_000 });
    await page.waitForSelector(vis('offline-banner'));
    await ctx.setOffline(false);
    await page.locator(vis('retry')).click();
    await page.waitForFunction(() => document.body.innerText.includes('Photosynthesis is the way green plants'), null, { timeout: 15_000 });
  } finally {
    await browser.close();
  }
});

test('voice: tap the microphone, speak, tap again, the question is sent and answered', { timeout: 90_000 }, async () => {
  // A fake microphone (a test tone) stands in for a real voice.
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  try {
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
    await page.locator(vis('class-5')).click();
    await page.locator(vis('subject-science')).click();
    await page.waitForSelector(vis('empty-chat'));
    await page.locator(vis('mic')).click();
    await page.waitForFunction(() => document.body.innerText.includes('Listening'), null, { timeout: 10_000 });
    await page.waitForTimeout(2000);
    await page.locator(vis('mic')).click();
    await page.waitForSelector(vis('msg-user'), { timeout: 20_000 });
    await page.waitForSelector(vis('msg-assistant'), { timeout: 20_000 });
  } finally {
    await browser.close();
  }
});

test('keyboard: the typing box moves up above a phone keyboard (web)', { timeout: 60_000 }, async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  // A stand-in for the browser's visible area, which a real phone keyboard shrinks.
  await ctx.addInitScript(() => {
    const target = new EventTarget();
    let h = 740;
    const vv = Object.assign(target, { offsetTop: 0, offsetLeft: 0, width: 360, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(vv, 'height', { get: () => h });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    window.__keyboard = (open) => {
      h = open ? 420 : 740;
      vv.dispatchEvent(new Event('resize'));
    };
  });
  const page = await ctx.newPage();
  try {
    await page.goto(WEB);
    await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
    await page.locator(vis('class-5')).click();
    await page.locator(vis('subject-science')).click();
    await page.waitForSelector(vis('empty-chat'));
    await page.locator(vis('composer-input')).focus();
    await page.evaluate(() => window.__keyboard(true)); // keyboard opens: 320 px covered
    await page.waitForTimeout(300);
    const box = await page.locator(vis('composer-input')).boundingBox();
    assert.ok(box && box.y + box.height <= 420, `typing box must stay above the keyboard (bottom at ${box && box.y + box.height})`);
    await page.evaluate(() => window.__keyboard(false)); // keyboard closes: full height again
    await page.waitForTimeout(300);
    const after = await page.locator(vis('composer-input')).boundingBox();
    assert.ok(after && after.y > 600, 'typing box back at the bottom when the keyboard closes');
  } finally {
    await browser.close();
  }
});
