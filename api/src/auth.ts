import type { Env, Role } from './env';

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(data));
}

export async function sha256Hex(data: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(data));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Device ids are random strings made by the app. Only a one-way hash is ever stored. */
export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export async function deviceKey(env: Env, deviceId: string): Promise<string> {
  return b64url(await hmac(env.DEVICE_SALT, `device:${deviceId}`)).slice(0, 32);
}

export async function ipKey(env: Env, ip: string): Promise<string> {
  return b64url(await hmac(env.DEVICE_SALT, `ip:${ip}`)).slice(0, 24);
}

/** Teacher codes are compared by hash; the plain code is never stored. */
export async function teacherCodeHash(env: Env, code: string): Promise<string> {
  const clean = code.trim().toUpperCase().replace(/[\s-]+/g, '');
  return sha256Hex(`${env.TOKEN_SECRET}:teacher:${clean}`);
}

interface TokenPayload {
  d: string; // device key
  r: Role;
  exp: number; // unix seconds
}

export async function makeTeacherToken(env: Env, dKey: string, days = 180, now = Date.now()): Promise<string> {
  const payload: TokenPayload = { d: dKey, r: 'teacher', exp: Math.floor(now / 1000) + days * 86400 };
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = b64url(await hmac(env.TOKEN_SECRET, body));
  return `${body}.${sig}`;
}

/** Returns 'teacher' only for a valid, unexpired token made for this device. */
export async function roleFromToken(env: Env, token: string | null, dKey: string, now = Date.now()): Promise<Role> {
  if (!token) return 'student';
  const [body, sig] = token.split('.');
  if (!body || !sig) return 'student';
  const expected = b64url(await hmac(env.TOKEN_SECRET, body));
  if (!timingSafeEqual(expected, sig)) return 'student';
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body))) as TokenPayload;
    if (p.d !== dKey || p.r !== 'teacher' || p.exp * 1000 < now) return 'student';
    return 'teacher';
  } catch {
    return 'student';
  }
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function isAdmin(env: Env, req: Request): boolean {
  const h = req.headers.get('authorization') ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  return !!env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 8 && timingSafeEqual(token, env.ADMIN_TOKEN);
}
