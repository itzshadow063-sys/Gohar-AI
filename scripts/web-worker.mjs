// Packs the built web app (app/dist) into the web Worker (web/): each file becomes a module
// the Worker imports, plus a list with its content type and caching rule.
// Run after `expo export`; scripts/deploy.sh does it for you.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'app', 'dist');
const OUT = path.join(ROOT, 'web', 'build');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SKIP = new Set(['_redirects', '_headers', 'metadata.json']);

if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('Build the web app first (expo export --platform web --output-dir dist).');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'files'), { recursive: true });

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const lines = [];
const entries = [];
let total = 0;
walk(DIST)
  .sort()
  .forEach((file, i) => {
    const rel = '/' + path.relative(DIST, file).split(path.sep).join('/');
    if (SKIP.has(path.basename(file))) return;
    fs.copyFileSync(file, path.join(OUT, 'files', `${i}.bin`));
    total += fs.statSync(file).size;
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    // File names with a content hash never change: keep them a year. Everything else: always check.
    const cache = rel.startsWith('/_expo/static/') || rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    lines.push(`import f${i} from './files/${i}.bin';`);
    entries.push(`  ${JSON.stringify(rel)}: { body: f${i}, type: ${JSON.stringify(type)}, cache: ${JSON.stringify(cache)} },`);
  });
fs.writeFileSync(path.join(OUT, 'manifest.js'), `// Made by scripts/web-worker.mjs. Do not edit.\n${lines.join('\n')}\n\nexport const FILES = {\n${entries.join('\n')}\n};\n`);
console.log(`Packed ${entries.length} files (${(total / 1048576).toFixed(1)} MB before compression) into web/build.`);
