import type { Env } from './env';

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret: string, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(data));
}

/** Device ids are random strings made by the app. Only a one-way hash is ever stored. */
export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export async function deviceKey(env: Env, deviceId: string): Promise<string> {
  return b64url(await hmac(env.DEVICE_SALT, `device:${deviceId}`)).slice(0, 32);
}

export async function ipKey(env: Env, ip: string): Promise<string> {
  return b64url(await hmac(env.DEVICE_SALT, `ip:${ip}`)).slice(0, 24);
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
