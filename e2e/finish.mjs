// The finish of plan 10: the security policy the page is served with, the sheet of a blow played
// in time with the blow, a picture the video card lost and gave back, the battle summed up (and
// kept through a reload), and the game opening without a network once it has been opened.
import { SEED, SHOTS, check, load, openPage, stateOf } from './lib.mjs';
import { serve } from './server.mjs';

const shotOf = (page) => (name) => page.screenshot({ path: `${SHOTS}/finish-${name}.png` });

/** Gives the marauder a sheet of a blow: the frames of its walk, standing in for the art's own. */
async function withStrikeSheet(page) {
  await page.route('**/assets/manifest.json*', async (route) => {
    const res = await route.fetch();
    const list = await res.json();
    const walk = list.sprites['unit.marauder.walk'];
    if (walk) list.sprites['unit.marauder.strike'] = { ...walk, fps: 14, hitFrame: Math.floor((walk.frames ?? 8) * 0.6) };
    await route.fulfill({ response: res, body: JSON.stringify(list) });
  });
}

async function policyAndStrike(browser, url) {
  console.log('\nthe policy of the page, and a blow in time');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'finish');
  await withStrikeSheet(page);
  const res = await page.goto(`${url}/?dev=1&seed=${SEED}`);
  const csp = res.headers()['content-security-policy'] ?? '';
  check(/script-src 'self'/.test(csp) && /frame-ancestors 'none'/.test(csp), `the page comes with its security policy: ${csp.slice(0, 60)}…`);
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) =>
    st.phase === 'night' && st.day === 2 && st.units.some((u) => u.kind === 'marauder' && u.attacking)));
  const seen = await page.evaluate(() => new Promise((done) => {
    const o = window.__oplot;
    const view = o.game.battle.scene;
    const frames = new Set();
    let strikes = 0;
    const t0 = performance.now();
    const tick0 = o.state.tick;
    const look = () => {
      for (const u of o.state.units) {
        if (u.kind !== 'marauder') continue;
        const f = view.figureStatus(u.id);
        if (f && f.sheet === 'strike') {
          strikes += 1;
          frames.add(f.frame);
        }
      }
      // Four seconds of the battle are watched, however long a busy machine takes over them.
      if (o.state.tick - tick0 < 120 && performance.now() - t0 < 60_000 && o.state.phase === 'night') requestAnimationFrame(look);
      else done({ strikes, frames: [...frames].sort((a, b) => a - b) });
    };
    requestAnimationFrame(look);
  }));
  check(seen.strikes > 0 && seen.frames.length >= 2, `a marauder at its target plays its blow: ${seen.strikes} frames seen, of the sheet ${seen.frames.join(', ')}`);
  await page.screenshot({ path: `${SHOTS}/finish-01-strike.png` });
  await context.close();
}

async function lostPicture(browser, url) {
  console.log('\na picture the video card loses');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'lost picture');
  // The engine says in the console that it lost the picture and has it back: that is expected.
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  const can = await page.evaluate(() => {
    const r = window.__oplot.game.battle.scene.renderer;
    const ext = r && r.gl ? r.gl.getExtension('WEBGL_lose_context') : null;
    window.__lose = ext;
    return ext !== null;
  });
  if (!can) {
    console.log('  (the picture is not drawn by WebGL here: nothing to lose)');
    await context.close();
    return;
  }
  await page.evaluate(() => window.__lose.loseContext());
  await page.waitForSelector('[data-testid="restoring"]', { timeout: 5000 });
  check((await stateOf(page)).paused, 'a lost picture pauses the battle and says it is being made again');
  await shotOf(page)('02-context-lost');
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForSelector('[data-testid="restoring"]', { state: 'detached', timeout: 10_000 });
  check((await stateOf(page)).paused && await page.locator('[data-testid="pause"]').count() === 1, 'when it is back the battle waits in the pause');
  await page.click('[data-testid="resume"]');
  const t = (await stateOf(page)).tick;
  await page.waitForTimeout(800);
  check((await stateOf(page)).tick > t, 'and goes on from there');
  await shotOf(page)('03-context-back');
  await context.close();
}

async function summedUp(browser, url) {
  console.log('\nthe battle summed up');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'summed up');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase === 'day' && st.day === 3));
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.__oplot.game.battle.stats);
  check(before.slain > 0 && before.gold > 0 && before.built > 0, `two nights are counted: ${JSON.stringify(before)}`);
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
  await page.click('[data-testid="continue"]');
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => window.__oplot.game.battle.stats);
  check(JSON.stringify(after) === JSON.stringify(before), 'a reload by day keeps the count as it was');
  await page.evaluate(() => window.__oplot.playBot('sensible'));
  await page.waitForSelector('[data-testid="result"]', { timeout: 10_000 });
  await page.waitForTimeout(400);
  const slain = Number(await page.locator('[data-testid="stat-slain"]').innerText());
  check(slain >= before.slain && await page.locator('[data-testid="stats"] dt').count() >= 5, `the result shows the battle summed up: ${slain} enemies slain`);
  await shotOf(page)('04-result-stats');
  await context.close();
}

async function offline(browser) {
  console.log('\nwithout a network');
  const server = await serve('dist');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'allow' });
  const page = await openPage(context, 'offline');
  await page.goto(`${server.url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
  const ready = await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)).catch(() => false);
  check(ready, 'the game is kept for playing without a network');
  // Opened once more under the worker, and played a little: the pictures are kept as they are asked for.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(1500);
  await server.close();
  await page.reload();
  const opened = await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 }).then(() => true).catch(() => false);
  check(opened, 'with the server gone the game still opens');
  if (opened) {
    await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 30_000 });
    const art = await page.evaluate(() => window.__oplot.art());
    check(art.total > 0 && art.loaded === art.total, `and its pictures come from what was kept: ${art.loaded} of ${art.total}`);
    await page.click('[data-testid="continue"], [data-testid="land-greenford"] [data-testid="play"]');
    await page.waitForTimeout(800);
    check((await stateOf(page)).screen === 'battle', 'and a battle can be played');
    await shotOf(page)('05-offline');
  }
  await context.close();
}

export async function finish(browser, url) {
  await policyAndStrike(browser, url);
  await lostPicture(browser, url);
  await summedUp(browser, url);
  await offline(browser);
}
