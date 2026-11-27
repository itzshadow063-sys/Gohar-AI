/**
 * A very small Markdown reader for answers: paragraphs, headings, bullet and
 * numbered lists, tables, bold/italic/code, and simple maths. Small on purpose:
 * no big library on 2 GB phones.
 */

export type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean };

export type Block =
  | { type: 'heading'; level: number; inlines: Inline[] }
  | { type: 'paragraph'; inlines: Inline[] }
  | { type: 'list'; ordered: boolean; items: { marker: string; inlines: Inline[] }[] }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] }
  | { type: 'rule' };

const SUPERS: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', n: 'ⁿ' };

/** Turns leftover LaTeX into readable plain text: \frac{1}{2} -> 1/2, x^2 -> x², \times -> × */
export function plainMaths(s: string): string {
  return s
    .replace(/\\\(|\\\)|\\\[|\\\]/g, '')
    .replace(/\$\$?([^$]+)\$\$?/g, '$1')
    .replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\cdot/g, '·')
    .replace(/\\pm/g, '±')
    .replace(/\\leq?/g, '≤')
    .replace(/\\geq?/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\pi/g, 'π')
    .replace(/\\degree|\^\\circ|\^\{\\circ\}/g, '°')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\(left|right)/g, '')
    .replace(/\^\{([0-9n-]+)\}/g, (_, d: string) => [...d].map((c) => SUPERS[c] ?? c).join(''))
    .replace(/([A-Za-z0-9)])\^([0-9n])(?![0-9])/g, (_, b: string, d: string) => b + (SUPERS[d] ?? d));
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push({ text: src.slice(last, m.index) });
    if (m[2] ?? m[3]) out.push({ text: (m[2] ?? m[3])!, bold: true });
    else if (m[4]) out.push({ text: m[4], code: true });
    else out.push({ text: (m[5] ?? m[6])!, italic: true });
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ text: src.slice(last) });
  return out.filter((x) => x.text.length > 0);
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) =>
  l
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => parseInline(c.trim()));

export function parseMarkdown(text: string): Block[] {
  const lines = plainMaths(text.replace(/\r\n/g, '\n')).split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    // Single line breaks are kept: answers often use them on purpose (steps, poems, addresses).
    if (para.length) blocks.push({ type: 'paragraph', inlines: parseInline(para.join('\n').trim()) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (h) {
      flush();
      blocks.push({ type: 'heading', level: h[1]!.length, inlines: parseInline(h[2]!.replace(/#+$/, '').trim()) });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ type: 'rule' });
      continue;
    }
    if (isTableRow(trimmed) && i + 1 < lines.length && isTableSep(lines[i + 1]!)) {
      flush();
      const header = cells(trimmed);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i]!)) rows.push(cells(lines[i++]!));
      i--;
      blocks.push({ type: 'table', header, rows });
      continue;
    }
    const li = /^([-*•]|\d{1,3}[.)]|[a-z][.)])\s+(.*)$/.exec(trimmed);
    if (li) {
      flush();
      const ordered = /^\d|^[a-z]/.test(li[1]!);
      const prev = blocks[blocks.length - 1];
      const item = { marker: ordered ? li[1]!.replace(')', '.') : '•', inlines: parseInline(li[2]!) };
      if (prev && prev.type === 'list' && prev.ordered === ordered) prev.items.push(item);
      else blocks.push({ type: 'list', ordered, items: [item] });
      continue;
    }
    // A line that continues a list item
    const prev = blocks[blocks.length - 1];
    if (!para.length && prev?.type === 'list' && /^\s{2,}/.test(line)) {
      const lastItem = prev.items[prev.items.length - 1]!;
      lastItem.inlines.push({ text: ' ' }, ...parseInline(trimmed));
      continue;
    }
    para.push(trimmed);
  }
  flush();
  return blocks;
}
