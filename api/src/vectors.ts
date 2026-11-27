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
