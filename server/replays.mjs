// The receiver of battle replays of «Оплот». One file, Node 24, no dependencies.
//
//   POST /api/replays   one segment of a battle, JSON, at most MAX_BODY bytes -> 204
//   GET  /api/health    -> 200 "ok"
//
// Nothing can be read back over the network: no listing, no fetching of what was stored. A segment is
// written to <dir>/<date>/<battleId>/<nn>.json through a temporary file and a rename; the names are
// built here from checked hex and a number, never from what the sender wrote.
//
//   REPLAYS_DIR   where to write (default ./replays)
//   REPLAYS_PORT  the port (default 8080)
//   REPLAYS_HOST  the address to listen on (default 0.0.0.0: inside its container; the container has no ports)
import { createServer } from 'node:http';
import { mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIMITS = {
  /** The largest body, in bytes: the same as nginx lets through. */
  body: 512 * 1024,
  /** Segments accepted in a minute and in an hour, from everyone together: all requests come from the proxy's address. */
  perMinute: 120,
  perHour: 2000,
  /** The directory never grows beyond this many bytes: after that, 507. */
  dir: 500 * 1024 * 1024,
  /** A battle has at most this many segments. */
  segments: 200,
};

const HEX = /^[0-9a-f]{16,64}$/;
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v, max) => typeof v === 'string' && v.length <= max;
const isCount = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

/** What is wrong with an envelope, or null: the types of the top level and the lengths, nothing deeper. */
export function problemOf(e) {
  if (!isObject(e)) return 'not an object';
  if (e.v !== 1) return 'v';
  if (typeof e.battleId !== 'string' || !HEX.test(e.battleId)) return 'battleId';
  if (typeof e.clientId !== 'string' || !HEX.test(e.clientId)) return 'clientId';
  if (e.nick !== undefined && !isText(e.nick, 24)) return 'nick';
  if (!isText(e.commit, 64)) return 'commit';
  if (!isText(e.content, 64)) return 'content';
  if (!isText(e.landId, 40)) return 'landId';
  if (typeof e.seed !== 'number' || !Number.isFinite(e.seed)) return 'seed';
  if (!isText(e.difficulty, 20)) return 'difficulty';
  if (!isObject(e.loadout) || !Array.isArray(e.loadout.perks) || !Array.isArray(e.loadout.mutations)) return 'loadout';
  if (typeof e.dev !== 'boolean') return 'dev';
  if (!isText(e.startedAt, 40)) return 'startedAt';
  if (!isObject(e.device) || typeof e.device.w !== 'number' || typeof e.device.h !== 'number' || typeof e.device.touch !== 'boolean') return 'device';
  if (!isCount(e.segment, LIMITS.segments - 1)) return 'segment';
  if (!isCount(e.reloads, 10_000)) return 'reloads';
  if (e.log !== null && !isObject(e.log)) return 'log';
  if (!Array.isArray(e.refused) || e.refused.length > 5000) return 'refused';
  if (!Array.isArray(e.marks) || e.marks.length > 5000) return 'marks';
  if (!Array.isArray(e.nights) || e.nights.length > 100 || !e.nights.every((n) => typeof n === 'number')) return 'nights';
  if (e.end !== undefined && !isObject(e.end)) return 'end';
  return null;
}

/** The bytes under a directory. */
async function sizeOf(dir) {
  let total = 0;
  let names = [];
  try { names = await readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const n of names) {
    const path = join(dir, n.name);
    if (n.isDirectory()) total += await sizeOf(path);
    else if (n.isFile()) total += (await stat(path)).size;
  }
  return total;
}

/**
 * The handler of requests, for a server of one's own or for a test. `now` gives the time (ms): the
 * limits and the date in the path are counted by it.
 */
export function receiver({ dir, limits = LIMITS, now = Date.now, log = () => {} }) {
  const taken = [];
  let used = null;
  let n = 0;
  const reply = (res, status, text = '') => {
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(text);
  };
  const body = (req) => new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limits.body) { reject(new Error('large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

  return async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      if (path === '/api/health') return reply(res, req.method === 'GET' ? 200 : 405, req.method === 'GET' ? 'ok' : '');
      if (path !== '/api/replays') return reply(res, 404);
      if (req.method !== 'POST') return reply(res, 405);
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reply(res, 415);
      if (Number(req.headers['content-length'] ?? 0) > limits.body) return reply(res, 413);

      const t = now();
      while (taken.length > 0 && t - taken[0] > 3_600_000) taken.shift();
      if (taken.length >= limits.perHour || taken.filter((x) => t - x < 60_000).length >= limits.perMinute) return reply(res, 429);
      taken.push(t);

      let raw;
      try { raw = await body(req); } catch { return reply(res, 413); }
      let envelope;
      try { envelope = JSON.parse(raw.toString('utf8')); } catch { return reply(res, 400); }
      const problem = problemOf(envelope);
      if (problem !== null) { log(`refused: ${problem}`); return reply(res, 400); }

      if (used === null) used = await sizeOf(dir);
      if (used + raw.length > limits.dir) return reply(res, 507);

      const date = new Date(t).toISOString().slice(0, 10);
      const folder = join(dir, date, envelope.battleId);
      const name = `${String(envelope.segment).padStart(2, '0')}.json`;
      await mkdir(folder, { recursive: true });
      n += 1;
      const tmp = join(folder, `.${name}.${process.pid}.${n}.tmp`);
      await writeFile(tmp, raw, { flag: 'wx' });
      await rename(tmp, join(folder, name));
      used += raw.length;
      log(`stored ${date}/${envelope.battleId}/${name} ${raw.length} bytes`);
      return reply(res, 204);
    } catch (e) {
      log(`error: ${e?.message ?? e}`);
      if (!res.headersSent) reply(res, 500);
      return undefined;
    }
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.env.REPLAYS_DIR ?? './replays';
  const port = Number(process.env.REPLAYS_PORT ?? 8080);
  const host = process.env.REPLAYS_HOST ?? '0.0.0.0';
  await mkdir(dir, { recursive: true });
  const server = createServer(receiver({ dir, log: (line) => console.log(`${new Date().toISOString()} ${line}`) }));
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;
  server.listen(port, host, () => console.log(`replays: listening on ${host}:${port}, writing to ${dir}`));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
}
