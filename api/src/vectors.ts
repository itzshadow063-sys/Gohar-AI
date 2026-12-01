/**
 * Embedding vectors are stored as int8 to keep the database small:
 * 4 bytes float32 scale, then one signed byte per dimension.
 */

export function unit(v: ArrayLike<number>): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]! * v[i]!;
  const n = Math.sqrt(s) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n;
  return out;
}

export function quantize(v: ArrayLike<number>): Uint8Array {
  const u = unit(v);
  let max = 0;
  for (let i = 0; i < u.length; i++) max = Math.max(max, Math.abs(u[i]!));
  const scale = max / 127 || 1;
  const buf = new ArrayBuffer(4 + u.length);
  new DataView(buf).setFloat32(0, scale, true);
  const q = new Int8Array(buf, 4);
  for (let i = 0; i < u.length; i++) q[i] = Math.round(u[i]! / scale);
  return new Uint8Array(buf);
}

export interface PackedVec {
  scale: number;
  q: Int8Array;
}

export function unpack(blob: ArrayBuffer | Uint8Array | number[]): PackedVec {
  const bytes = blob instanceof Uint8Array ? blob : blob instanceof ArrayBuffer ? new Uint8Array(blob) : Uint8Array.from(blob);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { scale: view.getFloat32(0, true), q: new Int8Array(bytes.buffer, bytes.byteOffset + 4, bytes.byteLength - 4) };
}

/** Cosine similarity of a float vector with a packed vector (neither needs to be unit length). */
export function cosine(query: ArrayLike<number>, p: PackedVec): number {
  const n = Math.min(query.length, p.q.length);
  let dot = 0;
  let norm = 0;
  let qq = 0;
  for (let i = 0; i < n; i++) {
    const x = p.q[i]!;
    const y = query[i]!;
    dot += y * x;
    norm += x * x;
    qq += y * y;
  }
  if (norm === 0 || qq === 0) return 0;
  return dot / Math.sqrt(norm * qq);
}

/*
 * Fingerprints: one bit per dimension (is the number above zero?). 1024 dimensions
 * become 128 bytes, stored as text (hex) so the database hands them over cheaply.
 * Comparing two fingerprints (count of differing bits) is about 30x less work than
 * comparing the full vectors. Searches use fingerprints to pick a short list, then
 * the full vectors only for that list. This keeps each request inside the free
 * plan's 10 ms of computer time.
 */

const HEX = '0123456789abcdef';

/** Fingerprint of a vector, as hex text (8 hex characters per 32 dimensions). */
export function fingerprint(v: ArrayLike<number>): string {
  const words = Math.ceil(v.length / 32);
  let out = '';
  for (let w = 0; w < words; w++) {
    let x = 0;
    for (let b = 0; b < 32; b++) {
      const i = w * 32 + b;
      if (i < v.length && v[i]! > 0) x |= 1 << b;
    }
    for (let s = 28; s >= 0; s -= 4) out += HEX[(x >>> s) & 15];
  }
  return out;
}

function hexVal(c: number): number {
  return c <= 57 ? c - 48 : (c | 32) - 87; // '0'-'9', 'a'-'f' / 'A'-'F'
}

/** Writes a hex fingerprint into `out` at word offset `at`. */
export function readFingerprint(hex: string, out: Uint32Array, at: number, words: number): void {
  for (let w = 0; w < words; w++) {
    let x = 0;
    const base = w * 8;
    for (let k = 0; k < 8; k++) x = (x << 4) | hexVal(hex.charCodeAt(base + k));
    out[at + w] = x >>> 0;
  }
}

export function fingerprintWords(v: ArrayLike<number>): Uint32Array {
  const hex = fingerprint(v);
  const out = new Uint32Array(hex.length / 8);
  readFingerprint(hex, out, 0, out.length);
  return out;
}

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Number of differing bits between query q and the fingerprint stored at `at` in `all`. */
export function distance(q: Uint32Array, all: Uint32Array, at: number): number {
  let d = 0;
  for (let w = 0; w < q.length; w++) d += popcount((q[w]! ^ all[at + w]!) >>> 0);
  return d;
}

/** Indexes of the `n` closest fingerprints (smallest distance first). */
export function closest(q: Uint32Array, all: Uint32Array, count: number, n: number): number[] {
  const words = q.length;
  const d = new Int32Array(count);
  for (let i = 0; i < count; i++) d[i] = distance(q, all, i * words);
  if (count <= n) return [...Array(count).keys()].sort((a, b) => d[a]! - d[b]!);
  // keep a small sorted list of the best n (n is small: 10 to 30)
  const best: number[] = [];
  for (let i = 0; i < count; i++) {
    const di = d[i]!;
    if (best.length === n && di >= d[best[n - 1]!]!) continue;
    let j = best.length === n ? n - 1 : best.length; // the slot to fill (the last one drops out)
    while (j > 0 && d[best[j - 1]!]! > di) {
      best[j] = best[j - 1]!;
      j--;
    }
    best[j] = i;
  }
  return best;
}
