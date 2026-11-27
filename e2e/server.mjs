// A tiny static server over dist/, for the browser check. Listens on this machine only.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};
/** The game is checked under the same security policy it is served with. */
const CSP = readFileSync(new URL('../deploy/csp.txt', import.meta.url), 'utf8').trim();

/**
 * `opts.api` answers everything under /api/ (the receiver of replays, in its check); `opts.auth` is
 * a { user, pass } asked of every request, as the password at the game's door is — it may be
 * changed while the server runs. `opts.prefix` (e.g. '/oplot/') serves the game under that path only,
 * as a static host serves a project under its name: anything outside it is not found.
 */
export async function serve(root, opts = {}) {
  const base = resolve(root);
  const server = createServer(async (req, res) => {
    if (opts.auth) {
      const want = `Basic ${Buffer.from(`${opts.auth.user}:${opts.auth.pass}`).toString('base64')}`;
      if (req.headers.authorization !== want) {
        res.writeHead(401, { 'www-authenticate': 'Basic realm="oplot"', 'content-type': 'text/plain' });
        res.end('the password, please');
        return;
      }
    }
    if ((req.url ?? '').startsWith('/api/')) {
      // Without a receiver of its own a check takes the records of battles and throws them away: a
      // player's page sends them, and a refusal would be written to the browser's console as an error.
      if (opts.api) opts.api(req, res);
      else { req.resume(); res.writeHead(204); res.end(); }
      return;
    }
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (opts.prefix) {
        if (!path.startsWith(opts.prefix)) throw new Error('outside the prefix');
        path = `/${path.slice(opts.prefix.length)}`;
      }
      const file = normalize(join(base, path.endsWith('/') ? path + 'index.html' : path));
      if (!file.startsWith(base)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store',
        'content-security-policy': CSP, 'x-frame-options': 'DENY',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}
