import { loadConfig } from './config';
import { cleanupRate } from './db/rate';
import type { Env } from './env';
import { corsHeaders, HttpError, json } from './http';
import { adminRoute } from './routes/admin';
import { chatRoute } from './routes/chat';
import { makeCtx } from './routes/context';
import { chaptersRoute, documentRoute, imageGetRoute, imageRoute } from './routes/media';
import { appVersionRoute, catalogRoute, reportRoute, teacherUnlockRoute } from './routes/simple';

/** GET /download/<name>.apk : the Android app, from the R2 bucket (key apk/<name>.apk). */
async function downloadRoute(env: Env, name: string): Promise<Response> {
  if (!env.FILES || !/^[\w.-]{1,80}\.apk$/.test(name)) throw new HttpError(404, 'not_found', 'Not found');
  const obj = await env.FILES.get(`apk/${name}`);
  if (!obj) throw new HttpError(404, 'not_found', 'Not found');
  return new Response(obj.body, {
    headers: {
      'content-type': 'application/vnd.android.package-archive',
      'content-disposition': `attachment; filename="${name}"`,
      'content-length': String(obj.size),
      'cache-control': 'public, max-age=3600',
      etag: obj.httpEtag,
    },
  });
}

async function route(env: Env, req: Request, exec: ExecutionContext): Promise<Response> {
  const c = await makeCtx(env, req, exec);
  const path = c.url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;

  if (path === '/' || path === '/health') return json({ ok: true, service: 'gohar-ai' });
  if (m === 'GET' && path === '/v1/catalog') return catalogRoute(c);
  if (m === 'GET' && path === '/v1/app-version') return appVersionRoute(c);
  if (m === 'GET' && path === '/v1/chapters') return chaptersRoute(c);
  if (m === 'POST' && path === '/v1/chat') return chatRoute(c);
  if (m === 'POST' && path === '/v1/image') return imageRoute(c);
  if (m === 'GET' && path.startsWith('/v1/image/')) return imageGetRoute(c, path.slice('/v1/image/'.length));
  if (m === 'POST' && path === '/v1/document') return documentRoute(c);
  if (m === 'POST' && path === '/v1/report') return reportRoute(c);
  if (m === 'POST' && path === '/v1/teacher/unlock') return teacherUnlockRoute(c);
  if (m === 'GET' && path.startsWith('/download/')) return downloadRoute(env, path.slice('/download/'.length));
  if (path === '/admin' || path.startsWith('/admin/')) return adminRoute(c, path);
  throw new HttpError(404, 'not_found', 'Not found');
}

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await route(env, req, exec);
    } catch (e) {
      if (e instanceof HttpError) {
        res = json({ ok: false, code: e.code, message: e.message, ...e.extra }, e.status);
      } else {
        console.error('unhandled', e instanceof Error ? `${e.message}\n${e.stack}` : e);
        res = json({ ok: false, code: 'server', message: 'Something went wrong. Please try again.' }, 500);
      }
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    out.headers.set('x-content-type-options', 'nosniff');
    return out;
  },

  /** Daily clean-up of old counters (runs at 00:15 Pakistan time). */
  async scheduled(_ev: ScheduledController, env: Env): Promise<void> {
    await loadConfig(env.DB);
    await cleanupRate(env.DB);
    await env.DB.prepare('DELETE FROM arl_shadow WHERE created_at < ?').bind(Date.now() - 30 * 86_400_000).run();
  },
} satisfies ExportedHandler<Env>;
