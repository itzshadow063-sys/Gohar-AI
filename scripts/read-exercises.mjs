// Reads the exercise questions of every book page with the AI (owner tool).
// Paid from the one-time budget, which the owner sets after approving the cost; the server
// stops by itself when that budget is used up.
//   node scripts/read-exercises.mjs [bookId ...] [--model @cf/openai/gpt-oss-20b] [--parallel 12]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fromLog = () => fs.readFileSync(path.join(ROOT, 'secrets', 'deploy.log'), 'utf8').match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)[0];
const API = (process.env.API_URL || fromLog()).replace(/\/$/, '');
const TOKEN = fs.readFileSync(path.join(ROOT, 'secrets', 'admin-token.txt'), 'utf8').trim();
const args = process.argv.slice(2);
function option(name, fallback) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
}
const model = option('--model', '@cf/openai/gpt-oss-20b');
const parallel = Number(option('--parallel', '12'));
const headers = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };

async function call(method, route, body) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(API + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status === 429) return { stop: true, ...j };
      if (r.ok) return j;
      if (attempt >= 3) return { error: `HTTP ${r.status}` };
    } catch (e) {
      if (attempt >= 3) return { error: String(e.message || e) };
    }
    await new Promise((ok) => setTimeout(ok, 2000 * attempt));
  }
}

const books = args.length ? args : (await call('GET', '/admin/books')).books.map((b) => b.id);
let cost = 0;
let stopped = null;
for (const bookId of books) {
  const { pages = [] } = await call('GET', `/admin/exercise-pages?bookId=${encodeURIComponent(bookId)}`);
  let found = 0;
  let failed = 0;
  const queue = [...pages];
  const worker = async () => {
    while (queue.length && !stopped) {
      const page = queue.shift();
      let r = await call('POST', '/admin/read-exercises', { bookId, page, model });
      if (!r.ok && !r.stop) r = await call('POST', '/admin/read-exercises', { bookId, page }); // the server's own models
      if (r.stop) {
        stopped = r.code || 'limit';
        break;
      }
      if (r.ok) {
        found += r.found;
        cost += r.costUsd || 0;
      } else failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, worker));
  console.log(`${bookId}: ${pages.length} pages read, ${found} questions${failed ? `, ${failed} pages failed` : ''} · total so far $${cost.toFixed(3)}`);
  if (stopped) break;
}
if (stopped) console.log(`Stopped: ${stopped === 'no_credit' ? 'Cloudflare AI credits used up' : 'one-time budget used up'}.`);
console.log(`Done. Estimated cost $${cost.toFixed(3)}.`);
