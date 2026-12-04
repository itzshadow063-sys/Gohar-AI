// Gohar AI brand mark: a faceted gem (گوہر = gem) rising from an open book, with a small
// sparkle for "AI". Emerald green and gold. One drawing, every size made from it.
//   node scripts/brand.mjs          -> writes app/assets/brand/*.svg and every PNG the app needs
//   node scripts/brand.mjs --preview <file.png>   -> one sheet with every size, to check by eye
// Uses the Chromium that is already installed (Playwright) to turn the drawing into PNGs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'app', 'assets');

export const BRAND = {
  green: '#0E6B4F',
  greenDeep: '#0A513C',
  greenLight: '#14845F',
  gold: '#E9B949',
  /** Gold for text and dots on the green background. */
  goldText: '#F2C65A',
  cream: '#FFF9EC',
};

/** The mark in a 100 x 100 box. mono = one colour (Android themed icons). */
function markShapes({ mono = false } = {}) {
  const c = (color) => (mono ? '#FFFFFF' : color);
  return `
  <g>
    <!-- book: gold cover edge, then cream pages -->
    <path d="M50 61.5 C43 57.5 33 56 18 57.5 L18 79 C33 77.5 43 79 50 83.5 C57 79 67 77.5 82 79 L82 57.5 C67 56 57 57.5 50 61.5 Z" fill="${c('#D9A43A')}"/>
    <path d="M49 58.5 C42.5 54.2 32.5 52.8 19.5 54.2 L19.5 75.8 C32.5 74.6 42.5 76 49 80.2 Z" fill="${c(BRAND.cream)}"/>
    <path d="M51 58.5 C57.5 54.2 67.5 52.8 80.5 54.2 L80.5 75.8 C67.5 74.6 57.5 76 51 80.2 Z" fill="${c(BRAND.cream)}"/>
    ${mono ? '' : `
    <g stroke="#0E6B4F" stroke-opacity="0.22" stroke-width="1.3" stroke-linecap="round" fill="none">
      <path d="M25 61 C32 60.3 38.5 61 44 63.3"/><path d="M25 66.5 C32 65.8 38.5 66.5 44 68.8"/>
      <path d="M75 61 C68 60.3 61.5 61 56 63.3"/><path d="M75 66.5 C68 65.8 61.5 66.5 56 68.8"/>
    </g>`}
    <!-- gem: crown (top) and pavilion (bottom), each in three facets; it rests on the book's spine -->
    <g transform="translate(50 38) scale(1.1) translate(-50 -34)">
    <polygon points="41.5,18 58.5,18 67,28.5 33,28.5" fill="${c('#F6D778')}"/>
    <polygon points="41.5,18 45.8,28.5 33,28.5" fill="${c('#F9E29A')}"/>
    <polygon points="41.5,18 58.5,18 54.2,28.5 45.8,28.5" fill="${c('#FCEFC4')}"/>
    <polygon points="58.5,18 67,28.5 54.2,28.5" fill="${c('#EDBE4E')}"/>
    <polygon points="33,28.5 45.8,28.5 50,51" fill="${c('#E7B03F')}"/>
    <polygon points="45.8,28.5 54.2,28.5 50,51" fill="${c('#F4CB62')}"/>
    <polygon points="54.2,28.5 67,28.5 50,51" fill="${c('#C98E22')}"/>
    ${mono ? '' : '<polyline points="33,28.5 67,28.5" stroke="#FFF4D2" stroke-width="0.7" fill="none" opacity="0.9"/>'}
    </g>
    <!-- AI sparkle -->
    <path d="M74.5 15 Q75.1 20.4 80.5 21 Q75.1 21.6 74.5 27 Q73.9 21.6 68.5 21 Q73.9 20.4 74.5 15 Z" fill="${c('#FFFFFF')}"/>
    <path d="M82 29 Q82.3 31.2 84.5 31.5 Q82.3 31.8 82 34 Q81.7 31.8 79.5 31.5 Q81.7 31.2 82 29 Z" fill="${c('#FFFFFF')}" opacity="${mono ? 1 : 0.85}"/>
  </g>`;
}

const defs = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND.greenLight}"/>
      <stop offset="1" stop-color="${BRAND.greenDeep}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.4" r="0.38">
      <stop offset="0" stop-color="#FFF3C4" stop-opacity="0.2"/>
      <stop offset="0.6" stop-color="#FFF3C4" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#FFF3C4" stop-opacity="0"/>
    </radialGradient>
  </defs>`;

/** App icon: full square (stores add their own rounded corners). scale < 1 adds room around the mark. */
export function iconSvg({ rounded = false, scale = 0.86 } = {}) {
  const off = (100 - 100 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${defs}
  <rect width="100" height="100" ${rounded ? 'rx="22"' : ''} fill="url(#bg)"/>
  <rect width="100" height="100" ${rounded ? 'rx="22"' : ''} fill="url(#glow)"/>
  <g transform="translate(${off} ${off + 1}) scale(${scale})">${markShapes()}</g></svg>`;
}

/** The mark alone on a transparent background (for green screens). */
export function markSvg({ mono = false, scale = 1 } = {}) {
  const off = (100 - 100 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${mono ? '' : defs}
  ${mono ? '' : '<rect width="100" height="100" fill="url(#glow)"/>'}
  <g transform="translate(${off} ${off}) scale(${scale})">${markShapes({ mono })}</g></svg>`;
}

/**
 * The web app's first page. The loading screen inside #root shows at once, before the app's
 * code has downloaded (slow connections), and looks the same as the app's own loading screen
 * (src/app/index.tsx), which replaces it.
 */
export function webIndexHtml() {
  const mark = markSvg().replace('<svg ', '<svg class="mark" width="200" height="200" aria-hidden="true" ');
  return `<!doctype html>
<html lang="%LANG_ISO_CODE%">
  <head>
    <meta charset="utf-8" />
    <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content" />
    <title>%WEB_TITLE%</title>
    <!-- Made by scripts/brand.mjs: change the drawing there, not here. -->
    <!-- "Add to home screen": the web app gets the Gohar AI icon and opens like an app. -->
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Gohar AI" />
    <meta name="application-name" content="Gohar AI" />
    <style id="expo-reset">
      html, body { height: 100%; }
      body { overflow: hidden; }
      #root { display: flex; height: 100%; flex: 1; }
    </style>
    <style id="gohar-loader-css">
      #gohar-loader { position: fixed; inset: 0; background: ${BRAND.green}; color: #fff; z-index: 1000; transition: opacity 0.2s ease;
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
      #gohar-loader .mark { position: absolute; left: 50%; top: 50%; width: 200px; height: 200px; margin: -100px 0 0 -100px; }
      #gohar-loader .words { position: absolute; left: 0; right: 0; top: 50%; margin-top: 104px; text-align: center; }
      #gohar-loader .name { font-size: 32px; line-height: 40px; font-weight: 700; letter-spacing: 0.3px; }
      #gohar-loader .name b { color: ${BRAND.goldText}; }
      #gohar-loader .dots { display: flex; gap: 8px; justify-content: center; margin-top: 50px; }
      #gohar-loader .dots i { width: 8px; height: 8px; border-radius: 4px; background: ${BRAND.goldText}; opacity: 0.35; animation: gohar-dot 1.2s infinite ease-in-out; }
      #gohar-loader .dots i:nth-child(2) { animation-delay: 0.2s; }
      #gohar-loader .dots i:nth-child(3) { animation-delay: 0.4s; }
      #gohar-loader .by { position: absolute; left: 0; right: 0; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); text-align: center; font-size: 13px; line-height: 18px; letter-spacing: 0.4px; color: rgba(255, 255, 255, 0.62); }
      #gohar-loader .by small { display: block; margin-top: 2px; font-size: 11px; line-height: 15px; letter-spacing: 0.3px; color: rgba(255, 255, 255, 0.5); }
      @keyframes gohar-dot { 0%, 80%, 100% { opacity: 0.35; transform: scale(0.85); } 40% { opacity: 1; transform: scale(1); } }
      @media (prefers-reduced-motion: reduce) { #gohar-loader .dots i { animation: none; opacity: 0.7; } }
    </style>
  </head>
  <body>
    <noscript>You need to enable JavaScript to run this app.</noscript>
    <div id="root"></div>
    <!-- Shown at once; the app fades it out when its own (identical) loading screen is ready (src/lib/webLoader.ts). -->
    <!--loader--><div id="gohar-loader" role="progressbar" aria-label="Loading Gohar AI">
      ${mark}
      <div class="words"><div class="name">Gohar <b>AI</b></div><div class="dots"><i></i><i></i><i></i></div></div>
      <div class="by">Gohar Publishers<small>Made by sonoke.org</small></div>
    </div><!--/loader-->
  </body>
</html>
`;
}

/** Puts the small logo into the download and privacy pages (between the brand-mark comments). */
function updateSitePages() {
  const tile = iconSvg({ rounded: true, scale: 0.92 })
    .replace('<svg ', '<svg class="mark" width="36" height="36" aria-hidden="true" ')
    .replace(/id="(bg|glow)"/g, 'id="site-$1"')
    .replace(/url\(#(bg|glow)\)/g, 'url(#site-$1)');
  for (const name of ['download', 'privacy']) {
    const file = path.join(ROOT, 'site', name, 'index.html');
    const html = fs.readFileSync(file, 'utf8');
    const next = html.replace(/<!--brand-mark-->[\s\S]*?<!--\/brand-mark-->|<div class="mark" aria-hidden="true">G<\/div>/, `<!--brand-mark-->${tile.replace(/\s*\n\s*/g, '')}<!--/brand-mark-->`);
    if (next === html && !html.includes('<!--brand-mark-->')) throw new Error(`no logo place found in site/${name}`);
    fs.writeFileSync(file, next);
  }
}

/**
 * Makes PNGs that ship inside the app smaller. Lossless: fewer colours would put visible rings
 * in the soft glow. Needs Python with Pillow (skipped without it).
 */
function shrink(files) {
  const py = [path.join(ROOT, 'pipeline', '.venv', 'bin', 'python'), 'python3', 'py'].find((p) => {
    try {
      execFileSync(p, ['-c', 'import PIL'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  });
  if (!py) return console.log('(Pillow not found: PNGs left unshrunk; the app still works)');
  execFileSync(py, ['-c', `
import sys
from PIL import Image
for f in sys.argv[1:]:
    Image.open(f).convert("RGBA").save(f, optimize=True)
`, ...files]);
}

async function render(page, svg, size, file, { opaque = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: !opaque, clip: { x: 0, y: 0, width: size, height: size } });
}

async function main() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const preview = process.argv.indexOf('--preview');
  if (preview > 0) {
    const out = process.argv[preview + 1];
    const tile = iconSvg({ rounded: true });
    const sizes = [512, 180, 96, 48, 32, 20];
    const row = sizes.map((s) => `<div style="display:inline-block;vertical-align:bottom;margin:12px">${tile.replace('<svg ', `<svg width="${s}" height="${s}" `)}<div style="font:12px sans-serif;color:#666;text-align:center">${s}px</div></div>`).join('');
    const onGreen = `<div style="display:inline-block;background:${BRAND.green};padding:24px;margin:12px;border-radius:12px">${markSvg({ scale: 1 }).replace('<svg ', '<svg width="220" height="220" ')}</div>`;
    const mono = `<div style="display:inline-block;background:#333;padding:24px;margin:12px;border-radius:12px">${markSvg({ mono: true, scale: 0.6 }).replace('<svg ', '<svg width="160" height="160" ')}</div>`;
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.setContent(`<html><body style="margin:0;padding:12px;background:#fff">${row}<br>${onGreen}${mono}</body></html>`);
    await page.screenshot({ path: out, fullPage: true });
  } else {
    fs.mkdirSync(path.join(ASSETS, 'brand'), { recursive: true });
    fs.writeFileSync(path.join(ASSETS, 'brand', 'icon.svg'), iconSvg());
    fs.writeFileSync(path.join(ASSETS, 'brand', 'mark.svg'), markSvg());
    // iOS + store icon: square, no see-through parts (Apple rejects icons with transparency)
    await render(page, iconSvg(), 1024, path.join(ASSETS, 'icon.png'), { opaque: true });
    // Android adaptive icon: the mark inside the middle 60% (phones cut the edges into a circle, squircle...)
    await render(page, markSvg({ scale: 0.6 }), 1024, path.join(ASSETS, 'android-icon-foreground.png'));
    await render(page, markSvg({ mono: true, scale: 0.6 }), 1024, path.join(ASSETS, 'android-icon-monochrome.png'));
    await render(page, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${defs}<rect width="100" height="100" fill="url(#bg)"/></svg>`, 1024, path.join(ASSETS, 'android-icon-background.png'), { opaque: true });
    // Splash: the mark on the green screen (the app's loading screen continues from it)
    await render(page, markSvg(), 512, path.join(ASSETS, 'splash-icon.png'));
    // In the app: header/drawer tile, and the mark for the loading screen
    await render(page, iconSvg({ rounded: true }), 144, path.join(ASSETS, 'logo.png'));
    await render(page, markSvg(), 400, path.join(ASSETS, 'logo-mark.png'));
    // Web tab icon
    await render(page, iconSvg({ rounded: true, scale: 0.92 }), 48, path.join(ASSETS, 'favicon.png'));
    // Store pictures: Google Play icon 512 x 512 (square, no transparency)
    fs.mkdirSync(path.join(ROOT, 'store'), { recursive: true });
    await render(page, iconSvg(), 512, path.join(ROOT, 'store', 'play-icon-512.png'), { opaque: true });
    // Web app "add to home screen" icons and manifest (copied to the site root when building)
    const pub = path.join(ROOT, 'app', 'public');
    fs.mkdirSync(path.join(pub, 'icons'), { recursive: true });
    await render(page, iconSvg({ rounded: true, scale: 0.9 }), 192, path.join(pub, 'icons', 'icon-192.png'));
    await render(page, iconSvg({ rounded: true, scale: 0.9 }), 512, path.join(pub, 'icons', 'icon-512.png'));
    await render(page, iconSvg({ scale: 0.72 }), 512, path.join(pub, 'icons', 'maskable-512.png'), { opaque: true }); // phones cut it to a circle
    await render(page, iconSvg(), 180, path.join(pub, 'apple-touch-icon.png'), { opaque: true }); // iPhone rounds the corners itself
    fs.writeFileSync(
      path.join(pub, 'manifest.webmanifest'),
      JSON.stringify(
        {
          name: 'Gohar AI',
          short_name: 'Gohar AI',
          description: "Study helper for Gohar Publishers' books",
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: BRAND.green,
          theme_color: '#FFFFFF',
          lang: 'en',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        null,
        2,
      ) + '\n',
    );
    shrink([
      path.join(ASSETS, 'logo.png'),
      path.join(ASSETS, 'logo-mark.png'),
      path.join(ASSETS, 'favicon.png'),
      ...['icon-192.png', 'icon-512.png', 'maskable-512.png'].map((f) => path.join(pub, 'icons', f)),
      path.join(pub, 'apple-touch-icon.png'),
    ]);
    fs.mkdirSync(pub, { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'app', 'public', 'index.html'), webIndexHtml());
    updateSitePages();
    console.log('Brand images, web start page and site logos written.');
  }
  await browser.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
