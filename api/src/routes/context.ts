import type { RunCtx } from '../ai/runner';
import { getAi } from '../ai/runner';
import { DEVICE_ID_RE, deviceKey, ipKey } from '../auth';
import { loadConfig } from '../config';
import { hit } from '../db/rate';
import type { Env } from '../env';
import { HttpError } from '../http';

export interface ReqCtx extends RunCtx {
  req: Request;
  url: URL;
}

export interface DeviceCtx {
  dKey: string;
}

export async function makeCtx(env: Env, req: Request, exec: ExecutionContext): Promise<ReqCtx> {
  const cfg = await loadConfig(env.DB);
  return {
    env,
    db: env.DB,
    ai: getAi(env, cfg.ai_gateway_id),
    cfg,
    req,
    url: new URL(req.url),
    waitUntil: (p) => exec.waitUntil(p.catch(() => undefined)),
  };
}

/** Anonymous device id (random, made by the app) -> hashed key. Also limits requests per network address. */
export async function device(c: ReqCtx): Promise<DeviceCtx> {
  const id = c.req.headers.get('x-device-id') ?? '';
  if (!DEVICE_ID_RE.test(id)) throw new HttpError(400, 'no_device', 'Missing device id');
  const ip = c.req.headers.get('cf-connecting-ip');
  if (ip) {
    const r = await hit(c.db, `ip:${await ipKey(c.env, ip)}`, 60, c.cfg.ip_per_minute);
    if (!r.ok) throw new HttpError(429, 'rate', 'Too many requests', { retryAfter: r.retryAfter });
  }
  return { dKey: await deviceKey(c.env, id) };
}
