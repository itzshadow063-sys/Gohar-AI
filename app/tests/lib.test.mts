// Unit tests for the app's pure helpers. Run: npm test  (uses Node's built-in test runner)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isUrduText, STRINGS } from '../src/lib/i18n.ts';
import { parseInline, parseMarkdown, plainMaths } from '../src/lib/markdown.ts';
import { SseParser } from '../src/lib/sse.ts';

test('markdown: lists, numbered lists, headings, tables', () => {
  const b = parseMarkdown('# Title\n\nA plant needs:\n- sunlight\n- water\n\n1. First\n2. Second\n\n| Part | Job |\n|---|---|\n| Root | Takes water |');
  assert.deepEqual(b.map((x) => x.type), ['heading', 'paragraph', 'list', 'list', 'table']);
  const list = b[2];
  assert.ok(list.type === 'list' && !list.ordered && list.items.length === 2);
  const ol = b[3];
  assert.ok(ol.type === 'list' && ol.ordered && ol.items[1]!.marker === '2.');
  const t = b[4];
  assert.ok(t.type === 'table' && t.rows.length === 1 && t.header.length === 2);
});

test('markdown: bold, italic and code', () => {
  assert.deepEqual(parseInline('a **b** _c_ `d`'), [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', italic: true }, { text: ' ' }, { text: 'd', code: true }]);
});

test('markdown: keeps single line breaks', () => {
  const b = parseMarkdown('**Page 63, Question 2**\nName the three things.\n\nAnswer');
  assert.equal(b.length, 2);
  assert.ok(b[0]!.type === 'paragraph' && b[0]!.inlines.map((i) => i.text).join('').includes('\n'));
});

test('maths written as LaTeX becomes readable text', () => {
  assert.equal(plainMaths('\\frac{3}{4} \\times 2'), '3/4 × 2');
  assert.equal(plainMaths('x^2 + y^{3}'), 'x² + y³');
  assert.equal(plainMaths('$\\sqrt{9} = 3$'), '√(9) = 3');
  assert.equal(plainMaths('\\pi r^2'), 'π r²');
});

test('streaming parser handles pieces split anywhere', () => {
  const p = new SseParser();
  const raw = 'event: meta\ndata: {"source":"model"}\n\nevent: delta\ndata: {"t":"Hel"}\n\nevent: delta\ndata: {"t":"lo"}\n\nevent: done\ndata: {}\n\n';
  const out = [];
  for (let i = 0; i < raw.length; i += 7) out.push(...p.push(raw.slice(i, i + 7)));
  assert.deepEqual(out.map((e) => e.event), ['meta', 'delta', 'delta', 'done']);
  assert.equal(out.filter((e) => e.event === 'delta').map((e) => JSON.parse(e.data).t).join(''), 'Hello');
});

test('Urdu text detection for right-to-left answers', () => {
  assert.equal(isUrduText('پودے کو خوراک'), true);
  assert.equal(isUrduText('A plant needs water'), false);
  assert.equal(isUrduText('Page 63: پودے کو خوراک بنانے کے لیے'), true);
});

test('every English text has an Urdu translation', () => {
  const en = Object.keys(STRINGS.en).sort();
  const ur = Object.keys(STRINGS.ur).sort();
  assert.deepEqual(ur, en);
  for (const k of en) {
    const v = (STRINGS.ur as Record<string, unknown>)[k];
    assert.ok(v !== '' && v !== undefined, `missing Urdu for ${k}`);
  }
});
