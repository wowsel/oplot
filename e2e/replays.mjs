// Plan 24: the records of battles reach their receiver. The real receiver (server/replays.mjs) runs
// in this process on localhost, behind the same kind of door as the game's: HTTP Basic auth on every
// request, page and records alike. The browser is Chromium with Playwright's handling of the
// password (httpCredentials) — not a person's browser asking for it in a dialog.
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { receiver } from '../server/replays.mjs';
import { serve } from './server.mjs';
import { SEED, SHOTS, check, count, problems, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const DOOR = { user: 'guest', pass: 'right-password' };

/** The segments stored so far, by battle: { battleId: { '00': envelope, … } }. */
async function storedIn(dir) {
  const out = {};
  for (const date of await readdir(dir)) {
    for (const battle of await readdir(join(dir, date))) {
      out[battle] ??= {};
      for (const name of await readdir(join(dir, date, battle))) {
        if (name.endsWith('.json')) out[battle][name.slice(0, -5)] = JSON.parse(await readFile(join(dir, date, battle, name), 'utf8'));
      }
    }
  }
  return out;
}
const segmentsOf = (all) => Object.values(all).flatMap((b) => Object.keys(b)).length;
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };

async function open(context, url, name, extra = '') {
  const page = await context.newPage();
  page.on('pageerror', (e) => { console.log(`  (page error) ${String(e.stack).split('\n').slice(0, 8).join(' | ')}`); problems.push(`${name}: page error: ${e.message}`); });
  // A record refused at the door is said by the browser in its console; anything else there is a fault.
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${name}: console.error: ${m.text()}`); });
  await page.goto(`${url}/?dev=1&seed=${SEED}&replays=1${extra}`);
  await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
  await page.waitForSelector('[data-testid="lands"]');
  return page;
}

/** A night played by a bot of the balance run, without drawing, to the next morning (or the end). */
const playNight = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const day = o.state.day;
  // The bot buys, walks the king to his station and leads him through the night.
  o.playBot('sensible', (st) => st.phase !== 'night' && st.day !== day);
  return { day: o.state.day, phase: o.state.phase };
});

export async function replays(browser) {
  console.log('\nthe records of battles: sent, stored, played back');
  const dir = await mkdtemp(join(tmpdir(), 'oplot-replays-e2e-'));
  const seen = [];
  const take = receiver({ dir });
  const door = { ...DOOR };
  let alive = true;
  const server = await serve('dist', {
    auth: door,
    api: (req, res) => {
      if (!alive) { req.socket.destroy(); return; }
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? '', type: req.headers['content-type'] ?? '' });
      take(req, res);
    },
  });
  const url = server.url;
  try {
    // 1. Two nights, a load in the middle of a day, and the battle to its end.
    let context = await browser.newContext({ ...DESK, httpCredentials: { username: DOOR.user, password: DOOR.pass } });
    let page = await open(context, url, 'replays');
    check(await count(page, 'settings-open') === 1, 'the first screen has its settings');
    await page.click('[data-testid="settings-open"]');
    const note = await page.locator('[data-testid="replays-note"]').textContent();
    check(await page.locator('[data-testid="replays-switch"]').getAttribute('data-on') === 'true' && /ходы партии/.test(note) && /номер этого браузера/.test(note),
      `records are sent unless the player says no, and the settings say what is sent: «${note}»`);
    await page.fill('[data-testid="nick"]', 'Проверка wasd');
    check((await stateOf(page)).screen === 'lands', 'typing a name is typing: the game takes none of the keys');
    await page.screenshot({ path: `${SHOTS}/replays-desk-01-settings.png` });
    await page.click('[data-testid="settings-close"]');
    await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    await playNight(page);
    await playNight(page);
    const two = await stateOf(page);
    check(two.phase === 'day' && two.day === 3, `two nights are lived through: day ${two.day}, ${two.phase}`);
    check(await until(async () => segmentsOf(await storedIn(dir)) === 2), 'two nights played: two stretches are stored');
    let all = await storedIn(dir);
    const battleId = Object.keys(all)[0];
    check(Object.keys(all).length === 1 && Object.keys(all[battleId]).join() === '00,01', `one battle, its stretches by number: ${Object.keys(all[battleId] ?? {}).join(', ')}`);
    const posts = seen.filter((r) => r.method === 'POST' && r.url === '/api/replays');
    check(posts.length === 2 && posts.every((r) => r.auth === `Basic ${Buffer.from(`${DOOR.user}:${DOOR.pass}`).toString('base64')}` && /^application\/json/.test(r.type)),
      'each record came as a POST of JSON with the door\'s password in its Authorization header');
    const first = all[battleId]['00'];
    check(first.v === 1 && first.nick === 'Проверка wasd' && first.landId === 'greenford' && first.seed === SEED && first.difficulty === 'normal' && first.reloads === 0
      && /^[0-9a-f]{32}$/.test(first.clientId) && first.device.w === 1330 && first.device.h === 800 && first.device.touch === false && typeof first.commit === 'string' && first.commit.length > 0,
      `the envelope says who and what: nick «${first.nick}», commit ${first.commit}, content ${first.content}, device ${JSON.stringify(first.device)}`);

    // A purchase by day, and the page is loaded anew: «Продолжить» goes on with the same record.
    await page.evaluate(() => { window.__oplot.bot('sensible').buy(); });
    await page.waitForTimeout(300);
    const mid = await stateOf(page);
    await page.reload();
    await page.waitForFunction(() => window.__oplot !== undefined);
    await page.click('[data-testid="land-greenford"] [data-testid="continue"]');
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    const back = await stateOf(page);
    check(back.day === mid.day && back.gold === mid.gold, `the battle is taken up again on day ${back.day}`);
    const end = await page.evaluate(() => { const o = window.__oplot; o.playBot('sensible'); return { phase: o.state.phase, nights: o.state.nightScores }; });
    await page.waitForSelector('[data-testid="result"]');
    const total = Number(await page.locator('[data-testid="total-score"]').textContent());
    check(await until(async () => Object.values((await storedIn(dir))[battleId] ?? {}).some((e) => e.end)), `the battle is over (${end.phase}); its last stretch is stored`);
    all = await storedIn(dir);
    const mine = all[battleId];
    const names = Object.keys(mine).sort();
    const whole = names.filter((n) => mine[n].log !== null);
    const last = mine[names.at(-1)];
    check(Object.keys(all).length === 1 && mine['03']?.reloads === 1 && mine['03'].marks[0]?.kind === 'continued',
      `after the load the same battle goes on with a new stretch: ${names.join(', ')}`);
    check(mine['02'] === undefined || (mine['02'].log === null && mine['02'].partial === true), `the stretch cut by the load is ${mine['02'] ? 'a small note that the player left' : 'not there'}`);
    // Each stretch is played back in the game's rules, to its sealed digest.
    const played = [];
    for (const n of whole) played.push({ n, ...(await page.evaluate((e) => window.__oplot.checkReplay(e), mine[n])), nights: mine[n].nights });
    check(played.length >= 4 && played.every((p) => p.ok), `every stretch plays back to its digest: ${played.map((p) => `${p.n}${p.ok ? '' : ` (${p.error})`}`).join(', ')}`);
    check(last.end && last.end.result === end.phase && last.nights.join() === end.nights.join() && last.end.total === total && last.nights.reduce((a, b) => a + b, 0) === total,
      `the last stretch ends as the screen does: ${last.end?.result}, nights ${last.nights.join(', ')}, total ${last.end?.total} against ${total} on the result`);
    const nightMarks = whole.map((n) => mine[n].marks.filter((m) => m.kind === 'nightStart' || m.kind === 'nightEnd').map((m) => `${m.kind}:${m.day}`).join());
    check(whole.every((n, i) => /^nightStart:(\d+),nightEnd:\1$/.test(nightMarks[i])), `every stretch marks where its night began and ended: ${nightMarks.slice(0, 3).join(' | ')} …`);
    check(whole.every((n, i) => i === 0 || mine[n].nights.length >= mine[whole[i - 1]].nights.length), 'the scores of the nights grow from stretch to stretch');
    await context.close();

    // 2. The switch off: nothing is sent.
    context = await browser.newContext({ ...DESK, httpCredentials: { username: DOOR.user, password: DOOR.pass } });
    page = await open(context, url, 'replays-off');
    await page.click('[data-testid="settings-open"]');
    await page.click('[data-testid="replays-switch"]');
    check(await page.locator('[data-testid="replays-switch"]').getAttribute('data-on') === 'false', 'the switch is off');
    await page.click('[data-testid="settings-close"]');
    const before = seen.length;
    await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    await playNight(page);
    await page.reload();
    await page.waitForFunction(() => window.__oplot !== undefined);
    await page.waitForTimeout(1000);
    check(seen.length === before && Object.keys(await storedIn(dir)).length === 1, 'with the switch off a night and a leaving send nothing');
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('oplot.replays') ?? '{}').queue?.length ?? 0) === 0, 'and nothing waits in the queue');
    await context.close();

    // 3. The door's password is changed under the page, then the receiver dies: the game plays on, the records wait.
    context = await browser.newContext({ ...DESK, httpCredentials: { username: DOOR.user, password: DOOR.pass } });
    page = await open(context, url, 'replays-refused');
    await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    const queued = () => page.evaluate(() => JSON.parse(localStorage.getItem('oplot.replays') ?? '{}').queue?.length ?? 0);
    door.pass = 'another-password';
    const stored0 = segmentsOf(await storedIn(dir));
    const n1 = await playNight(page);
    await page.waitForTimeout(800);
    check(n1.day === 2 && n1.phase === 'day' && await queued() === 1 && segmentsOf(await storedIn(dir)) === stored0, `turned away at the door (401), the game is on day ${n1.day} and the record waits in the queue`);
    alive = false;
    door.pass = DOOR.pass;
    const n2 = await playNight(page);
    await page.waitForTimeout(800);
    const s2 = await stateOf(page);
    check(n2.day === 3 && s2.phase === 'day' && await queued() === 2 && await count(page, 'toast') === 0, `with the receiver dead the game is on day ${n2.day}, two records wait, and the player is told nothing`);
    const asked = seen.length;
    await page.waitForTimeout(2500);
    check(seen.length === asked, 'and it does not knock again and again');
    await page.screenshot({ path: `${SHOTS}/replays-desk-02-plays-on.png` });
    // The receiver is back: the next visit sends what waited.
    alive = true;
    await page.reload();
    await page.waitForFunction(() => window.__oplot !== undefined);
    await page.click('[data-testid="land-greenford"] [data-testid="continue"]');
    check(await until(async () => await queued() === 0 && segmentsOf(await storedIn(dir)) >= stored0 + 2, 10_000), 'the receiver back, the next visit sends what waited');
    await context.close();
  } finally {
    await server.close();
  }
}
