#!/usr/bin/env node
// Gohar AI owner tools. Talks to the live API with the admin token.
//
// Settings come from environment variables or a file named .owner.env in this folder:
//   GOHAR_API=https://gohar-ai-api.<account>.workers.dev
//   GOHAR_ADMIN_TOKEN=...            (never printed)
//
// Commands:
//   node scripts/owner.mjs stats
//   node scripts/owner.mjs books
//   node scripts/owner.mjs embed all|<bookId>                       make the book searchable (about $0.01 per book)
//   node scripts/owner.mjs pregenerate all|<bookId> --kind answers|documents|pictures [--lang en|ur] [--yes]
//   node scripts/owner.mjs model-test [questions.json] [--yes]          compare the two models on 20 real book questions
//   node scripts/owner.mjs teacher-code add <CODE> [label] [YYYY-MM-DD]
//   node scripts/owner.mjs teacher-code off <CODE>
//   node scripts/owner.mjs config <key> <json-value>                e.g. config arl_mode '"active"'
//   node scripts/owner.mjs smalltalk <intent> <pattern> [reply] [lang]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

function loadEnv() {
  const f = join(HERE, '.owner.env');
  if (existsSync(f)) {
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  const tokenFile = join(ROOT, 'secrets', 'admin-token.txt');
  if (!process.env.GOHAR_ADMIN_TOKEN && existsSync(tokenFile)) process.env.GOHAR_ADMIN_TOKEN = readFileSync(tokenFile, 'utf8').trim();
}
loadEnv();
const API = (process.env.GOHAR_API ?? '').replace(/\/$/, '');
const TOKEN = process.env.GOHAR_ADMIN_TOKEN ?? '';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && ['kind', 'lang'].includes(args[i - 1].slice(2))));

async function call(path, body) {
  if (!API || !TOKEN) throw new Error('Set GOHAR_API and GOHAR_ADMIN_TOKEN (or scripts/.owner.env).');
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 300) };
  }
  if (!res.ok && res.status !== 429) throw new Error(`${path}: HTTP ${res.status} ${data.message ?? data.raw ?? ''}`);
  return data;
}

const usd = (n) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`;

async function bookIds(which) {
  if (which && which !== 'all') return [which];
  const { books } = await call('/admin/books');
  return books.filter((b) => b.active).map((b) => b.id);
}

// Rough cost per item, from the price list in the database (checked against the real spend afterwards).
const EST = {
  answers: { en: 0.00025, ur: 0.0005 }, // one exercise answer (about 1,500 tokens in, 400-800 out)
  documents: { en: 0.0012, ur: 0.0024 }, // one worksheet / test / lesson plan
  pictures: { en: 0.00065, ur: 0.00065 }, // one 1024x1024 picture
};

async function cmdEmbed() {
  for (const id of await bookIds(positional[1])) {
    let total = 0;
    for (;;) {
      const r = await call('/admin/embed', { bookId: id, batch: 50 });
      if (r.code === 'limit') {
        console.log(`${id}: the one-time budget is used up. After you approve more, raise it with: node scripts/owner.mjs config one_time_budget_usd <dollars>`);
        return;
      }
      total += r.done;
      if (!r.remaining || !r.done) break;
    }
    console.log(`${id}: ${total} passages made searchable.`);
  }
}

async function cmdPregenerate() {
  const kind = opt('kind', 'answers');
  const lang = opt('lang');
  if (!['answers', 'documents', 'pictures'].includes(kind)) throw new Error('--kind must be answers, documents or pictures');
  const ids = await bookIds(positional[1]);
  let missing = 0;
  const per = [];
  for (const id of ids) {
    const r = await call('/admin/pregenerate', { bookId: id, kind, lang, dryRun: true });
    per.push([id, r.missing]);
    missing += r.missing;
  }
  const each = EST[kind][lang === 'ur' ? 'ur' : 'en'];
  console.log(per.map(([id, n]) => `  ${id}: ${n}`).join('\n'));
  const st = await call('/admin/stats?days=1');
  const left = Math.max(0, st.one_time_budget_usd - st.one_time_spent_usd);
  console.log(`\n${missing} ${kind} to make. Estimated cost: about ${usd(missing * each)} (one time).`);
  console.log(`One-time budget: ${usd(st.one_time_budget_usd)} approved, ${usd(st.one_time_spent_usd)} used, ${usd(left)} left.`);
  console.log("This never uses the students' daily budget. To allow it: node scripts/owner.mjs config one_time_budget_usd <dollars>");
  if (!flag('yes')) {
    console.log('\nNothing was made. Run again with --yes to start.');
    return;
  }
  for (const id of ids) {
    for (;;) {
      const r = await call('/admin/pregenerate', { bookId: id, kind, lang, limit: kind === 'answers' ? 10 : 3 });
      const made = (r.made ?? []).length;
      process.stdout.write(`${id}: +${made}${r.remaining !== undefined ? `, ${r.remaining} left` : ''}\n`);
      if (r.code === 'limit') {
        console.log('The one-time budget is used up. Raise it (after approving the cost) and run the same command again; it continues where it stopped.');
        return;
      }
      if (!made || r.remaining === 0 || r.remainingApprox === 0) break;
    }
  }
  console.log('Done. Check the cost with: node scripts/owner.mjs stats');
}

async function cmdModelTest() {
  const file = positional[1] && !positional[1].startsWith('--') ? positional[1] : join(HERE, 'model-test-questions.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const questions = (data.questions ?? data).filter((q) => q.bookId && q.message && !/\bTODO\b/.test(q.message));
  if (questions.length < 1) throw new Error(`No questions filled in ${file} (replace the TODO lines with real book questions).`);
  const models = data.models ?? ['@cf/qwen/qwen3-30b-a3b-fp8', '@cf/google/gemma-4-26b-a4b-it'];
  console.log(`${questions.length} questions x ${models.length} models. Estimated cost: about ${usd(questions.length * models.length * 0.0006)}.`);
  if (!flag('yes')) {
    console.log('Run again with --yes to start.');
    return;
  }
  const results = [];
  for (let i = 0; i < questions.length; i += 5) {
    const r = await call('/admin/model-test', { questions: questions.slice(i, i + 5), models });
    results.push(...r.results);
    console.log(`${Math.min(i + 5, questions.length)}/${questions.length} done`);
  }
  const report = buildReport(questions, results, models);
  mkdirSync(join(ROOT, 'docs'), { recursive: true });
  const out = join(ROOT, 'docs', 'model-test-report.html');
  writeFileSync(out, report.html);
  writeFileSync(join(ROOT, 'docs', 'model-test-results.json'), JSON.stringify(results, null, 1));
  console.log(`\n${report.summary}\nReport: ${out}`);
}

const URDU = /[؀-ۿ]/;
function langOf(t) {
  const u = (t.match(/[؀-ۿ]/g) ?? []).length;
  const l = (t.match(/[A-Za-z]/g) ?? []).length;
  return u > l ? 'ur' : 'latin';
}

function buildReport(questions, results, models) {
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const score = Object.fromEntries(models.map((m) => [m, { ok: 0, langOk: 0, notInBookOk: 0, ms: 0, usd: 0, n: 0, errors: 0 }]));
  const rows = results.map((r, i) => {
    const q = questions[i] ?? {};
    const cells = models.map((m) => {
      const a = r[m] ?? {};
      const s = score[m];
      if (a.error) {
        s.errors++;
        return `<td class="err">error: ${esc(a.error)}</td>`;
      }
      s.n++;
      s.ms += a.ms ?? 0;
      s.usd += a.usd ?? 0;
      const text = a.text ?? '';
      const wantUrdu = URDU.test(q.message);
      const langOk = wantUrdu ? langOf(text) === 'ur' : langOf(text) !== 'ur' || text.includes('NOT_IN_BOOK');
      if (langOk) s.langOk++;
      const said = /NOT_IN_BOOK/.test(text);
      if (q.expect === 'not_in_book' ? said : !said) s.notInBookOk++;
      return `<td><div class="meta">${a.ms} ms · ${a.inTokens}→${a.outTokens} tokens · ${langOk ? 'language OK' : '<b>wrong language</b>'}</div><div class="a" dir="auto">${esc(text)}</div></td>`;
    });
    return `<tr><td><b dir="auto">${esc(q.message)}</b><div class="meta">${esc(q.bookId)} · ${esc(q.kind ?? '')}${q.expect ? ' · expect ' + esc(q.expect) : ''} · search ${r.searchBest} p${(r.pages ?? []).join(',')}</div></td>${cells.join('')}</tr>`;
  });
  const summary = models
    .map((m) => {
      const s = score[m];
      return `${m}: language right ${s.langOk}/${s.n}, "not in book" handled right ${s.notInBookOk}/${s.n}, average ${Math.round(s.ms / Math.max(1, s.n))} ms, cost ${usd(s.usd)}, errors ${s.errors}`;
    })
    .join('\n');
  const html = `<!doctype html><meta charset="utf-8"><title>Model test</title><style>body{font:14px/1.5 system-ui;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px;vertical-align:top}.a{white-space:pre-wrap}.meta{color:#666;font-size:12px}.err{color:#a00}</style>
<h1>Model test: ${questions.length} real book questions</h1><pre>${esc(summary)}</pre><p>Read every row. Pick the model whose answers are correct, follow the book, and read well in Urdu. Automatic checks above are only a first filter.</p>
<table><tr><th>Question</th>${models.map((m) => `<th>${esc(m)}</th>`).join('')}</tr>${rows.join('')}</table>`;
  return { html, summary };
}

async function main() {
  const cmd = positional[0];
  if (cmd === 'stats') console.log(JSON.stringify(await call('/admin/stats?days=7'), null, 2));
  else if (cmd === 'books') console.table((await call('/admin/books')).books);
  else if (cmd === 'embed') await cmdEmbed();
  else if (cmd === 'pregenerate') await cmdPregenerate();
  else if (cmd === 'model-test') await cmdModelTest();
  else if (cmd === 'teacher-code' && positional[1] === 'add') {
    await call('/admin/teacher-codes', { code: positional[2], label: positional[3] ?? '', expiresAt: positional[4] });
    console.log('Teacher code added. It is stored only as a hash: keep your own copy.');
  } else if (cmd === 'teacher-code' && positional[1] === 'off') {
    const r = await call('/admin/teacher-codes/disable', { code: positional[2] });
    console.log(r.ok ? 'Code switched off.' : 'Code not found.');
  } else if (cmd === 'config') {
    await call('/admin/config', { key: positional[1], value: JSON.parse(positional[2]) });
    console.log('Saved.');
  } else if (cmd === 'smalltalk') {
    await call('/admin/smalltalk', { intent: positional[1], pattern: positional[2], reply: positional[3], lang: positional[4] });
    console.log('Saved.');
  } else {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 20).join('\n'));
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
