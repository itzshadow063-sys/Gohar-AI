import type { DocBody } from './api';
import type { Strings } from './i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Turns a teacher document (JSON from the server) into a printable page. The PDF is made on the phone. */
export function docToHtml(doc: DocBody, t: Strings, publisher: string): string {
  const rtl = doc.lang === 'ur';
  const isPlan = doc.kind === 'lesson_plan';
  let n = 0;
  const sections = doc.sections
    .map((s) => {
      const items = s.items
        .map((it) => {
          n++;
          const opts = it.options?.length ? `<ol class="opts" type="a">${it.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ol>` : '';
          const marks = it.marks ? `<span class="marks">(${it.marks} ${esc(t.marks)})</span>` : '';
          return isPlan ? `<li>${esc(it.text)}</li>` : `<li><div class="q">${esc(it.text)} ${marks}</div>${opts}${it.options?.length ? '' : '<div class="line"></div>'}</li>`;
        })
        .join('');
      return `<section><h2>${esc(s.heading)}</h2>${s.instructions ? `<p class="ins">${esc(s.instructions)}</p>` : ''}<ol>${items}</ol></section>`;
    })
    .join('');
  const answers = isPlan
    ? ''
    : `<section class="key"><h2>${esc(t.answerKey)}</h2>${doc.sections
        .map((s) => `<h3>${esc(s.heading)}</h3><ol>${s.items.map((it) => `<li>${esc(it.answer ?? '-')}</li>`).join('')}</ol>`)
        .join('')}</section>`;
  const header = isPlan
    ? ''
    : `<div class="meta"><span>${esc(t.name)}: ____________________</span><span>${esc(t.date)}: ____________</span>${doc.totalMarks ? `<span>${esc(t.totalMarks)}: ${doc.totalMarks}</span>` : ''}</div>`;
  void n;
  return `<!doctype html><html lang="${doc.lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.title)}</title>
<style>
@page{margin:16mm}body{font-family:${rtl ? "'Noto Nastaliq Urdu','Jameel Noori Nastaleeq','Noto Naskh Arabic',serif" : "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif"};color:#16191d;font-size:${rtl ? 15 : 13}pt;line-height:${rtl ? 2 : 1.5}}
h1{font-size:18pt;margin:0}h2{font-size:14pt;margin:18px 0 6px;border-bottom:1px solid #e4e6e9;padding-bottom:4px}h3{font-size:12pt;margin:10px 0 4px}
.sub{color:#646c76;margin:2px 0 12px}.meta{display:flex;gap:24px;flex-wrap:wrap;margin:8px 0 12px;color:#3c434b}
ol{padding-${rtl ? 'right' : 'left'}:22px}li{margin:6px 0}.opts{margin:4px 0}.line{border-bottom:1px dotted #aab;height:22px}
.marks{color:#646c76;font-size:10pt}.ins{color:#3c434b;margin:2px 0 6px}.key{page-break-before:always}
footer{margin-top:24px;color:#646c76;font-size:9pt;text-align:center}
</style></head><body>
<h1>${esc(doc.title)}</h1><p class="sub">${esc(doc.subtitle)}</p>${header}${sections}${answers}
<footer>${esc(publisher)}</footer></body></html>`;
}
