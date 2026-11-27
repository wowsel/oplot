// node --test server/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITS, problemOf, receiver } from './replays.mjs';

const envelope = (over = {}) => ({
  v: 1, battleId: 'ab'.repeat(16), clientId: 'cd'.repeat(16), commit: 'abc1234', content: '0123abcd', landId: 'greenford', seed: 7,
  difficulty: 'normal', loadout: { perks: ['loan'], mutations: [] }, dev: false, startedAt: '2026-10-05T10:00:00.000Z',
  device: { w: 844, h: 390, touch: true }, segment: 0, reloads: 0, log: { base: {}, entries: [], outcome: null }, refused: [], marks: [], nights: [],
  ...over,
});

async function start(opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'oplot-replays-'));
  let t = Date.UTC(2026, 9, 5, 12);
  const server = createServer(receiver({ dir, now: () => t, ...opts }));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = { 'content-type': 'application/json' }) =>
    fetch(`${url}/api/replays`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { dir, url, post, tick: (ms) => { t += ms; }, close: () => new Promise((ok) => server.close(ok)) };
}

test('a segment is stored under the date, the battle and its number', async () => {
  const s = await start();
  assert.equal((await s.post(envelope({ segment: 3 }))).status, 204);
  const file = join(s.dir, '2026-10-05', 'ab'.repeat(16), '03.json');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).segment, 3);
  assert.deepEqual(await readdir(join(s.dir, '2026-10-05', 'ab'.repeat(16))), ['03.json']);
  await s.close();
});

test('the same segment sent again takes the place of the first; many at once leave no temporary files', async () => {
  const s = await start();
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => s.post(envelope({ segment: 1, nights: [i] }))));
  assert.ok(all.every((r) => r.status === 204));
  const names = await readdir(join(s.dir, '2026-10-05', 'ab'.repeat(16)));
  assert.deepEqual(names, ['01.json']);
  assert.equal(JSON.parse(await readFile(join(s.dir, '2026-10-05', 'ab'.repeat(16), '01.json'), 'utf8')).nights.length, 1);
  await s.close();
});

test('only the two paths and their methods are answered; nothing can be read back', async () => {
  const s = await start();
  await s.post(envelope());
  assert.equal((await fetch(`${s.url}/api/health`)).status, 200);
  assert.equal((await fetch(`${s.url}/api/replays`)).status, 405);
  assert.equal((await fetch(`${s.url}/api/replays/${'ab'.repeat(16)}`)).status, 404);
  assert.equal((await fetch(`${s.url}/2026-10-05/${'ab'.repeat(16)}/00.json`)).status, 404);
  assert.equal((await fetch(`${s.url}/`)).status, 404);
  assert.equal((await fetch(`${s.url}/api/health`, { method: 'POST' })).status, 405);
  await s.close();
});

test('what is not a segment is refused without a word', async () => {
  const s = await start();
  assert.equal((await s.post('{not json')).status, 400);
  assert.equal((await s.post(envelope(), { 'content-type': 'text/plain' })).status, 415);
  for (const bad of [
    { battleId: '../../etc/passwd' }, { battleId: 'AB'.repeat(16) }, { battleId: 'ab' }, { clientId: 'zz'.repeat(16) }, { v: 2 }, { segment: -1 },
    { segment: 1.5 }, { segment: LIMITS.segments }, { nick: 'x'.repeat(25) }, { landId: 5 }, { log: 'text' }, { nights: ['a'] }, { loadout: [] }, { dev: 'no' },
  ]) {
    assert.equal((await s.post(envelope(bad))).status, 400, JSON.stringify(bad));
    assert.notEqual(problemOf(envelope(bad)), null);
  }
  const reply = await s.post(envelope({ v: 2 }));
  assert.equal(await reply.text(), '');
  assert.deepEqual(await readdir(s.dir), []);
  assert.equal(problemOf(envelope()), null);
  assert.equal(problemOf(envelope({ nick: 'Алёша', log: null, end: { result: 'won' } })), null);
  await s.close();
});

test('a body over the limit is refused', async () => {
  const s = await start();
  const reply = await s.post(envelope({ refused: ['x'.repeat(LIMITS.body)] })).catch(() => ({ status: 413 }));
  assert.equal(reply.status, 413);
  assert.deepEqual(await readdir(s.dir), []);
  await s.close();
});

test('one limit of rate for everyone, by the minute and by the hour', async () => {
  const s = await start({ limits: { ...LIMITS, perMinute: 3, perHour: 5 } });
  for (let i = 0; i < 3; i += 1) assert.equal((await s.post(envelope({ segment: i }))).status, 204);
  assert.equal((await s.post(envelope({ segment: 4 }))).status, 429);
  s.tick(61_000);
  for (let i = 0; i < 2; i += 1) assert.equal((await s.post(envelope({ segment: 5 + i }))).status, 204);
  assert.equal((await s.post(envelope({ segment: 9 }))).status, 429);
  s.tick(3_600_000);
  assert.equal((await s.post(envelope({ segment: 9 }))).status, 204);
  await s.close();
});

test('a full directory answers 507 and takes nothing more', async () => {
  const s = await start({ limits: { ...LIMITS, dir: 700 } });
  assert.equal((await s.post(envelope())).status, 204);
  assert.equal((await s.post(envelope({ segment: 1 }))).status, 507);
  assert.deepEqual(await readdir(join(s.dir, '2026-10-05', 'ab'.repeat(16))), ['00.json']);
  await s.close();
});
