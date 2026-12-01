// Makes the store pictures (JPEG, quality 95: both stores accept it) from the demo app: phone screenshots with a caption for Google Play
// (1080 x 1920) and the App Store (iPhone 6.9", 1320 x 2868), in English and Urdu, plus the
// Google Play feature graphic (1024 x 500).
//   bash scripts/build-demo.sh && node scripts/store-pictures.mjs
// The demo uses the sample books. Once Gohar's real books are loaded, point DEMO_URL at the
// live web app and run it again, so the pictures show real pages.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BRAND, markSvg } from './brand.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.join(ROOT, 'app', 'dist-demo');
const OUT = path.join(ROOT, 'store');
const FONT = path.join(ROOT, 'app', 'node_modules', '@expo-google-fonts', 'noto-nastaliq-urdu', '400Regular', 'NotoNastaliqUrdu_400Regular.ttf');
const urduFont = fs.existsSync(FONT) ? `@font-face{font-family:Nastaliq;src:url(data:font/ttf;base64,${fs.readFileSync(FONT).toString('base64')})}` : '';

const TARGETS = [
  { dir: 'play', W: 1080, H: 1920, frameTop: 430, frameW: 800, frameH: 1420, vw: 360 },
  { dir: 'appstore', W: 1320, H: 2868, frameTop: 640, frameW: 1040, frameH: 2140, vw: 400 },
];

const CAPTIONS = {
  en: [
    ['Type the page and question number', 'Get the answer to any exercise question'],
    ['Ask anything from your book', 'Clear, simple answers, only from your book'],
    ['Ask by speaking', 'Tap the microphone and ask in English or Urdu'],
    ['اردو میں بھی', 'Urdu and Roman Urdu too'],
  ],
  ur: [
    ['صفحہ اور سوال نمبر لکھیں', 'مشق کے ہر سوال کا جواب پائیں'],
    ['اپنی کتاب سے کچھ بھی پوچھیں', 'آسان جواب، صرف آپ کی کتاب سے'],
    ['بول کر پوچھیں', 'مائیکروفون دبائیں اور اردو یا انگریزی میں پوچھیں'],
  ],
};

// ---------- a tiny web server for the demo build ----------
function serve(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = path.normalize(path.join(dir, url));
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const vis = (id) => `[data-testid="${id}"]:visible`;

/** Opens the app on a phone-sized page and brings it to one scene. Returns a PNG of the screen. */
async function shoot(browser, base, t, lang, scene) {
  const scale = t.frameW / t.vw;
  const ctx = await browser.newContext({
    viewport: { width: t.vw, height: Math.round(t.frameH / scale) },
    deviceScaleFactor: scale,
    // isMobile stays off: the demo page has no mobile viewport setting, so a phone browser
    // would lay it out at desktop width. The size is set exactly by the viewport instead.
    hasTouch: true,
    permissions: ['microphone'],
  });
  await ctx.addInitScript((uiLang) => {
    try {
      localStorage.setItem('gohar:settings:v1', JSON.stringify({ uiLang, bookId: null, classId: null, subjectId: null }));
    } catch {}
  }, lang);
  const page = await ctx.newPage();
  await page.goto(base);
  await page.addStyleTag({ content: '#demo-bar{display:none!important}#root{top:0!important}' });
  await page.waitForSelector(vis('screen-class'), { timeout: 20_000 });
  const ask = async (q) => {
    await page.locator(vis('composer-input')).fill(q);
    await page.locator(vis('send')).click();
    await page.waitForFunction((n) => document.querySelectorAll('[data-testid="copy"]').length >= n, 1, { timeout: 15_000 });
    await page.waitForTimeout(400);
  };
  const pick = async (cls, subject) => {
    await page.locator(vis(cls)).click();
    await page.locator(vis(subject)).click();
    await page.waitForSelector(vis('empty-chat'));
  };
  if (scene === 0) {
    await pick('class-5', 'subject-science');
    await ask(lang === 'ur' ? 'صفحہ ۶۳ سوال ۲' : 'page 63 question 2');
  } else if (scene === 1) {
    if (lang === 'ur') {
      await pick('class-5', 'subject-urdu');
      await ask('ہمارے پیارے وطن کے بارے میں بتائیں');
    } else {
      await pick('class-5', 'subject-science');
      await ask('What does chlorophyll do?');
    }
  } else if (scene === 2) {
    await pick('class-5', 'subject-science');
    await page.locator(vis('mic')).click();
    await page.waitForTimeout(2200); // "listening" with the seconds counting
  } else if (scene === 3) {
    await pick('class-5', 'subject-urdu');
    await ask('صفحہ ۱۱ سوال ۲');
  }
  // The demo adds a note to its sample answers ("Demo: ..."); store pictures show the app only.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-testid="answer-text"] *')) {
      const own = (el.textContent || '').trim();
      const parent = (el.parentElement?.textContent || '').trim();
      const demo = /^\((Demo|ڈیمو)/;
      if (demo.test(own) && !demo.test(parent)) el.remove();
    }
  });
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.waitForTimeout(250);
  const png = await page.screenshot({ type: 'png' });
  await ctx.close();
  return png;
}

/** Puts a screenshot in a phone frame on the green background, with the caption above. */
async function compose(page, t, png, [title, sub], file) {
  const ur = (s) => /[؀-ۿ]/.test(s);
  const font = (s) => (ur(s) ? 'Nastaliq, serif' : 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif');
  const k = t.W / 1080;
  const bezel = Math.round(14 * k);
  const radius = Math.round(64 * k);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${urduFont}
    body{margin:0;width:${t.W}px;height:${t.H}px;overflow:hidden;position:relative;background:linear-gradient(160deg,${BRAND.greenLight},${BRAND.greenDeep});}
    .glow{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 18%,rgba(255,243,196,.18),rgba(255,243,196,0) 60%)}
    .cap{position:absolute;left:${70 * k}px;right:${70 * k}px;top:${(ur(title) ? 70 : 110) * k}px;text-align:center;color:#fff}
    .t{font-family:${font(title)};font-weight:${ur(title) ? 400 : 800};font-size:${(ur(title) ? 74 : 78) * k}px;line-height:${ur(title) ? 1.75 : 1.15};letter-spacing:${ur(title) ? 0 : -0.5}px}
    .s{font-family:${font(sub)};font-size:${(ur(sub) ? 40 : 44) * k}px;line-height:${ur(sub) ? 2 : 1.35};color:${BRAND.goldText};margin-top:${(ur(sub) ? 6 : 22) * k}px}
    .phone{position:absolute;left:${(t.W - t.frameW) / 2 - bezel}px;top:${t.frameTop - bezel}px;padding:${bezel}px;background:#0d1013;border-radius:${radius + bezel}px;box-shadow:0 ${30 * k}px ${90 * k}px rgba(0,0,0,.38)}
    .phone img{display:block;width:${t.frameW}px;height:${t.frameH}px;border-radius:${radius}px}
  </style></head><body><div class="glow"></div>
  <div class="cap"><div class="t" dir="auto">${title}</div><div class="s" dir="auto">${sub}</div></div>
  <div class="phone"><img src="data:image/png;base64,${png.toString('base64')}"></div></body></html>`;
  await page.setViewportSize({ width: t.W, height: t.H });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
}

async function featureGraphic(page, file) {
  const mark = markSvg().replace('<svg ', '<svg width="400" height="400" ');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${urduFont}
    body{margin:0;width:1024px;height:500px;overflow:hidden;position:relative;background:linear-gradient(135deg,${BRAND.greenLight},${BRAND.greenDeep});font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#fff}
    .mark{position:absolute;left:40px;top:50px}
    .words{position:absolute;left:470px;right:40px;top:120px}
    .name{font-size:84px;font-weight:800;letter-spacing:-1px;line-height:1}
    .name b{color:${BRAND.goldText}}
    .tag{font-size:30px;margin-top:22px;color:rgba(255,255,255,.88)}
    .ur{font-family:Nastaliq,serif;font-size:30px;line-height:2;margin-top:6px;color:${BRAND.goldText};direction:rtl;text-align:left}
  </style></head><body><div class="mark">${mark}</div>
  <div class="words"><div class="name">Gohar <b>AI</b></div><div class="tag">Your study helper for Gohar books</div><div class="ur" dir="rtl">گوہر کتابوں کے لیے آپ کا پڑھائی کا مددگار</div></div></body></html>`;
  await page.setViewportSize({ width: 1024, height: 500 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
}

async function main() {
  const base = process.env.DEMO_URL;
  let server = null;
  if (!base && !fs.existsSync(path.join(DEMO, 'index.html'))) throw new Error('Build the demo first: bash scripts/build-demo.sh');
  if (!base) server = await serve(DEMO);
  const url = base ?? `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const canvas = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage();
  try {
    for (const t of TARGETS) {
      for (const lang of ['en', 'ur']) {
        const dir = path.join(OUT, t.dir, lang);
        fs.mkdirSync(dir, { recursive: true });
        for (const [i, caption] of CAPTIONS[lang].entries()) {
          const png = await shoot(browser, url, t, lang, i);
          const file = path.join(dir, `${i + 1}.jpg`);
          await compose(canvas, t, png, caption, file);
          console.log('made', path.relative(ROOT, file));
        }
      }
    }
    await featureGraphic(canvas, path.join(OUT, 'play', 'feature-graphic-1024x500.jpg'));
    console.log('made store/play/feature-graphic-1024x500.jpg');
  } finally {
    await browser.close();
    server?.close();
  }
}

await main();
