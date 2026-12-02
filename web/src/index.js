// Gohar AI web app: serves the built app (app/dist), packed into this Worker by
// scripts/web-worker.mjs. Any path that is not a file opens the app, which has its own screens.
import { FILES } from '../build/manifest.js';

const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };

function find(path) {
  return FILES[path] ?? FILES[path.replace(/\/$/, '') + '/index.html'];
}

export default {
  fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    let path;
    try {
      path = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    let file = find(path);
    if (!file) {
      // A missing file (has an extension) is a real 404; anything else is a screen of the app.
      if (/\.[a-z0-9]{1,8}$/i.test(path)) return new Response('Not found', { status: 404, headers: SECURITY });
      file = FILES['/index.html'];
    }
    const headers = { 'Content-Type': file.type, 'Cache-Control': file.cache, ...SECURITY };
    // A copy per response, so the packed file is never handed out (and used up) itself.
    return new Response(request.method === 'HEAD' ? null : file.body.slice(0), { headers });
  },
};
