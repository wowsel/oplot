// The music starts whenever the player first touches the game, and goes on from the lands through
// the day, the night and the dawn. The real audio graph is used: there is no sound device in the
// container, but the state of the context, the theme the engine says it plays and the level that
// leaves the mixer are all there to be read. Each case is a page opened anew: a first press at once,
// a little later or late; on the page, on «В бой», or a key; with the list of the sounds coming at
// once or slowly; a first visit, a second one, a reload, and a tab that was hidden and came back.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const VIEW = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

/** What is heard now: the context, the themes, and the loudest sample of a tenth of a second at the mixer's end. */
const heard = (page) => page.evaluate(async () => {
  const e = window.__oplot.sound.engine;
  const st = e.status();
  let peak = 0;
  if (e.ctx && e.master) {
    if (!window.__tap) {
      window.__tap = e.ctx.createAnalyser();
      window.__tap.fftSize = 2048;
      e.master.connect(window.__tap);
    }
    const data = new Float32Array(window.__tap.fftSize);
    for (let i = 0; i < 6; i += 1) {
      window.__tap.getFloatTimeDomainData(data);
      for (const v of data) peak = Math.max(peak, Math.abs(v));
      await new Promise((r) => setTimeout(r, 40));
    }
  }
  return { state: st.state, theme: st.theme, ambience: st.ambience, peak };
});

/** Waits until a theme sounds: the engine names it, the context runs and the mixer is not silent. */
async function sounds(page, want, ms = 6000) {
  const t0 = Date.now();
  let h = await heard(page);
  while (Date.now() - t0 < ms && !(h.state === 'running' && want(h) && h.peak > 0.0005)) {
    await page.waitForTimeout(150);
    h = await heard(page);
  }
  return { ...h, ok: h.state === 'running' && want(h) && h.peak > 0.0005, ms: Date.now() - t0 };
}

const CASES = [];
for (const listDelay of [0, 1500]) {
  for (const wait of [0, 200, 3000]) {
    for (const gesture of ['click', 'play', 'key']) CASES.push({ listDelay, wait, gesture, visit: 'first' });
  }
}
CASES.push({ listDelay: 0, wait: 200, gesture: 'click', visit: 'second' }, { listDelay: 0, wait: 200, gesture: 'play', visit: 'second' });
CASES.push({ listDelay: 0, wait: 200, gesture: 'click', visit: 'reload' }, { listDelay: 1500, wait: 0, gesture: 'play', visit: 'reload' });
CASES.push({ listDelay: 0, wait: 200, gesture: 'click', visit: 'hidden' }, { listDelay: 0, wait: 200, gesture: 'play', visit: 'hidden' });

async function one(context, url, c) {
  const page = await openPage(context, 'music');
  if (c.listDelay > 0) {
    await page.route('**/assets/audio/audio.json*', async (r) => { await new Promise((ok) => setTimeout(ok, c.listDelay)); await r.continue().catch(() => {}); });
  }
  const open = async () => {
    await page.goto(`${url}/?dev=1&seed=${SEED}`);
    await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  };
  await open();
  if (c.visit === 'second' || c.visit === 'reload') {
    // A visit before this one: the files are in the browser's store. Then the page again, or the same page reloaded.
    await page.mouse.click(640, 60);
    await page.waitForTimeout(1500);
    if (c.visit === 'reload') await page.reload(); else await open();
    await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  }
  await page.waitForTimeout(c.wait);
  if (c.gesture === 'click') await page.mouse.click(640, 60);
  else if (c.gesture === 'key') await page.keyboard.press('ShiftLeft');
  else await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  const inBattle = c.gesture === 'play';
  if (c.visit === 'hidden') {
    // The tab is hidden a moment after the press and comes back.
    await page.waitForTimeout(300);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  }
  const first = await sounds(page, (h) => h.theme === (inBattle ? 'day' : 'title'));
  await page.close();
  return first;
}

export async function music(browser, url) {
  console.log('\nthe music starts with the first touch, whenever that is');
  let good = 0;
  const bad = [];
  for (const c of CASES) {
    // A context of its own: a first visit finds nothing in the browser's store.
    const context = await browser.newContext(VIEW);
    const r = await one(context, url, c);
    await context.close();
    const name = `${c.visit} visit, the list ${c.listDelay ? `${c.listDelay} ms late` : 'at once'}, ${c.gesture === 'play' ? '«В бой»' : c.gesture === 'key' ? 'a key' : 'a press on the page'} after ${c.wait} ms`;
    if (r.ok) good += 1;
    else bad.push(`${name}: ${r.state}, theme ${r.theme}, level ${r.peak.toFixed(4)}`);
    console.log(`  ${r.ok ? 'plays ' : 'SILENT'} ${name}: ${r.theme ?? 'no theme'} after ${r.ms} ms, level ${r.peak.toFixed(3)}`);
  }
  check(bad.length === 0, `the music sounds within six seconds of the first touch in ${good} of ${CASES.length} cases${bad.length ? ` — silent: ${bad.join('; ')}` : ''}`);

  // And it goes on: the lands, the day, the night, the dawn and the day after it.
  console.log('\nthe music goes on from the lands through a day, a night and the dawn');
  const context = await browser.newContext(VIEW);
  const page = await openPage(context, 'music through');
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  await page.mouse.click(640, 60);
  let h = await sounds(page, (x) => x.theme === 'title');
  check(h.ok, `on the lands: ${h.theme}, level ${h.peak.toFixed(3)}`);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  h = await sounds(page, (x) => x.theme === 'day' && x.ambience === 'ambience.day');
  check(h.ok, `by day: ${h.theme} with ${h.ambience}, level ${h.peak.toFixed(3)}`);
  await page.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.game.battle.session.dispatch({ type: 'startNight' }); });
  h = await sounds(page, (x) => x.theme === 'night' && x.ambience === 'ambience.night');
  check(h.ok, `by night: ${h.theme} with ${h.ambience}, level ${h.peak.toFixed(3)}`);
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'day'));
  h = await sounds(page, (x) => x.theme === 'dawn' || x.theme === 'day');
  check(h.ok, `in the morning: ${h.theme}, level ${h.peak.toFixed(3)}`);
  h = await sounds(page, (x) => x.theme === 'day', 30_000);
  check(h.ok, `and after the dawn the day's theme again: ${h.theme}, level ${h.peak.toFixed(3)}`);
  // Back to the lands and into a battle again: the second time as the first.
  await page.click('[data-testid="pause-button"]');
  await page.click('[data-testid="pause-to-lands"]');
  h = await sounds(page, (x) => x.theme === 'title');
  check(h.ok, `back on the lands: ${h.theme}, level ${h.peak.toFixed(3)}`);
  await page.click('[data-testid="land-greenford"] [data-testid="continue"]');
  h = await sounds(page, (x) => x.theme === 'day' || x.theme === 'dawn');
  check(h.ok, `and in the battle again: ${h.theme}, level ${h.peak.toFixed(3)}`);
  await page.screenshot({ path: `${SHOTS}/music-01-day.png` });
  await context.close();
  await ofLands(browser, url);
}

/** What the engine plays the theme under, and which files of music it has sent for. */
const playing = (page) => page.evaluate(() => { const st = window.__oplot.sound.engine.status(); return { name: st.playing, music: st.fetched.filter((f) => f.startsWith('music/')) }; });

/** Plan 25: a land's own themes — played on that land, sent for when its battle begins and not before. */
async function ofLands(browser, url) {
  console.log('\nthe music of each land');
  const context = await browser.newContext(VIEW);
  const page = await openPage(context, 'music of lands');
  const asked = [];
  page.on('request', (r) => { const m = /assets\/audio\/(music\/[\w.]+\.mp3)/.exec(r.url()); if (m) asked.push(m[1]); });
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  await page.mouse.click(640, 60);
  let h = await sounds(page, (x) => x.theme === 'title');
  await page.waitForTimeout(1500);
  const own = (list) => list.filter((f) => /stonepass|serpentine/.test(f));
  check(h.ok && asked.includes('music/title.mp3') && asked.length <= 2 && own(asked).length === 0, `on the lands only what the lands play is sent for (${asked.join(', ')}): the music of a battle waits for a battle`);
  const size = await page.evaluate(async () => {
    const list = await (await fetch('./assets/audio/audio.json')).json();
    let common = 0, lands = 0;
    for (const [key, e] of Object.entries(list.music)) {
      const bytes = Number((await fetch(`./assets/audio/${e.file}`, { method: 'HEAD' })).headers.get('content-length') ?? 0);
      if (/\.(stonepass|serpentine)$/.test(key)) lands += bytes; else common += bytes;
    }
    return { common, lands };
  });
  console.log(`  (music fetched with the game: ${(size.common / 1e6).toFixed(1)} MB; left for the battles of the two lands: ${(size.lands / 1e6).toFixed(1)} MB)`);
  const enter = async (land) => {
    await page.click(`[data-testid="land-${land}"] [data-testid="play"], [data-testid="land-${land}"] [data-testid="new-battle"]`);
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  };
  const leave = async () => {
    await page.click('[data-testid="pause-button"]');
    await page.click('[data-testid="pause-to-lands"]');
    await page.waitForSelector('[data-testid="lands"]');
  };
  for (const land of ['stonepass', 'serpentine']) {
    const other = land === 'stonepass' ? 'serpentine' : 'stonepass';
    const before = asked.filter((f) => f.includes(other)).length;
    await enter(land);
    h = await sounds(page, (x) => x.theme === 'day' && x.ambience === 'ambience.day', 12_000);
    let p = await playing(page);
    check(h.ok && p.name === `day.${land}`, `${land} by day: the land's own theme «${p.name}», level ${h.peak.toFixed(3)}`);
    check(asked.includes(`music/day.${land}.mp3`) && asked.includes(`music/night.${land}.mp3`) && asked.filter((f) => f.includes(other)).length === before,
      `its two themes are sent for as its battle begins, and nothing of the other land (${own(asked).join(', ')})`);
    await page.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.game.battle.session.dispatch({ type: 'startNight' }); });
    h = await sounds(page, (x) => x.theme === 'night' && x.ambience === 'ambience.night', 12_000);
    p = await playing(page);
    check(h.ok && p.name === `night.${land}`, `${land} by night: «${p.name}», level ${h.peak.toFixed(3)}`);
    // The king alone does not clear a night of these lands: a bot of the balance run plays it to its morning.
    await page.evaluate((row) => window.__oplot.playBot(row, (st) => st.phase === 'day', 60_000), land === 'serpentine' ? 'towers-mix' : 'sensible');
    h = await sounds(page, (x) => x.theme === 'day', 30_000);
    p = await playing(page);
    check(h.ok && p.name === `day.${land}`, `and after the dawn the land's day again: «${p.name}» (the theme asked for: ${h.theme}, level ${h.peak.toFixed(3)})`);
    await leave();
    h = await sounds(page, (x) => x.theme === 'title');
    check(h.ok, `back on the lands: ${h.theme}`);
  }
  // The first land keeps the themes it always had.
  await enter('greenford');
  h = await sounds(page, (x) => x.theme === 'day');
  check(h.ok && (await playing(page)).name === 'day', `the first land plays the theme of every land: «${(await playing(page)).name}»`);
  // A late night on a land with no late theme of its own: the late theme of every land.
  await leave();
  await enter('stonepass');
  await page.evaluate(() => { window.__oplot.jumpToDay(6); window.__oplot.setInvulnerable(true); window.__oplot.game.battle.session.dispatch({ type: 'startNight' }); });
  h = await sounds(page, (x) => x.theme === 'night.late', 12_000);
  check(h.ok && (await playing(page)).name === 'night.late', `a late night on «Каменный перевал», which has no late theme of its own: «${(await playing(page)).name}»`);
  await context.close();

  // A land's theme that does not come: the battle plays the theme of every land instead of silence.
  const c2 = await browser.newContext(VIEW);
  // A page of its own making: the browser's word of the file that did not come is what this page is for, not a fault.
  const p2 = await c2.newPage();
  p2.on('pageerror', (e) => check(false, `music of lands, a theme missing: page error: ${e.message}`));
  await p2.route('**/assets/audio/music/day.serpentine.mp3*', (r) => r.fulfill({ status: 404, body: 'not found' }));
  await p2.goto(`${url}/?dev=1&seed=${SEED}`);
  await p2.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  await p2.click('[data-testid="land-serpentine"] [data-testid="play"]');
  h = await sounds(p2, (x) => x.theme === 'day', 12_000);
  check(h.ok && (await playing(p2)).name === 'day', `with the land's day theme missing the day of every land is played: «${(await playing(p2)).name}», level ${h.peak.toFixed(3)}`);
  await c2.close();
}
