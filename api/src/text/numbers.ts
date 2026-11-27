import { toAsciiDigits } from './normalize';

/**
 * All numbers in a question, in order, as one string ("5|3.14|1/2").
 * Two questions can share a saved answer only when this matches exactly,
 * so "radius 5" never gets the answer written for "radius 7".
 */
export function numbersSignature(text: string): string {
  const t = toAsciiDigits(text).replace(/(\d),(\d{3})/g, '$1$2'); // 1,000 -> 1000
  const out: string[] = [];
  const re = /(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const a = canon(m[1]!);
    out.push(m[2] ? `${a}/${canon(m[2])}` : a);
  }
  return out.join('|');
}

function canon(n: string): string {
  const v = Number(n);
  return Number.isFinite(v) ? String(v) : n;
}
