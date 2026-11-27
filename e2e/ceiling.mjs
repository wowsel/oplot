// A measurement, not a check: how far the game is from what the machine can draw and step.
//   sh e2e/docker.sh ceiling
// The last night of «Зелёный брод» on the normal level, three ways: as it is; with the horde at the
// night's limit of enemies; with the horde, the order and the bats. On a desk, on a phone at 3×, and
// on that phone with the processor slowed four times. Then what the scene holds after the night, and
// what is fetched to the first screen and to the first battle on each land.
// The container draws in software (SwiftShader): the time of a frame here is mostly the drawing, done
// by the processor, and says little of a device with a video card. The time of the game's own work in
// a frame (`work`) and of a step (`step`) are processor time, and those do carry over.
import { SEED, openPage } from './lib.mjs';
import { loadNumbers } from './firstload.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const WAYS = [
  { name: 'night 10 as it is', perks: 'default', mutations: '', bot: 'sensible' },
  { name: 'horde', perks: 'default', mutations: 'horde', bot: 'sensible' },
  { name: 'horde + order + bats', perks: 'order,banner,farming,unbreakable', mutations: 'horde', bot: 'sensible+order' },
];
const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const f1 = (x) => x.toFixed(1);

async function night(browser, url, device, slow, way) {
  const context = await browser.newContext(device);
  const page = await openPage(context, 'ceiling');
  if (slow > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow }); }
  await page.goto(`${url}/?dev=1&seed=${SEED}&perks=${way.perks}${way.mutations ? `&mutations=${way.mutations}` : ''}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 120_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  const sel = '[data-testid="land-greenford"] [data-testid="play"]';
  if (device.hasTouch) await page.tap(sel); else await page.click(sel);
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.evaluate(() => window.__oplot.setInvulnerable(true));
  const fresh = await page.evaluate(() => ({ ...window.__oplot.census(), heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null }));
  // To the thick of the last night: by the bot, without pictures, until most of the night's enemies are on the field.
  const reached = await page.evaluate((bot) => {
    const o = window.__oplot;
    // The thick of it: sixty on the field at once, or — on a night that never gathers so many — two thirds of the night's enemies already out.
    let all = 0;
    o.playBot(bot, (st) => {
      if (st.phase !== 'night' || st.day < 10) return false;
      const n = st.units.filter((u) => u.side === 'enemy').length;
      all = Math.max(all, st.spawns.length + n);
      return n >= 60 || st.spawns.length <= all / 3;
    }, 900_000);
    const st = o.state;
    return { day: st.day, phase: st.phase, enemies: st.units.filter((u) => u.side === 'enemy').length, units: st.units.length, waiting: st.spawns.length, loadout: st.loadout };
  }, way.bot);
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(slow > 1 ? 4000 : 2000);
  const m = await page.evaluate((ms) => new Promise((done) => {
    const o = window.__oplot;
    const gaps = [], work = [], steps = [], units = [], foes = [];
    const tick0 = o.state.tick, t0 = performance.now();
    let last = t0;
    const frame = (now) => {
      const t = o.timings();
      gaps.push(now - last);
      last = now;
      work.push(t.frameMs);
      steps.push(t.stepMs);
      units.push(o.state.units.length);
      foes.push(o.state.units.filter((u) => u.side === 'enemy').length);
      if (now - t0 < ms && o.state.phase === 'night') requestAnimationFrame(frame);
      else done({ gaps: gaps.slice(1), work, steps, units, foes, sec: (now - t0) / 1000, ticks: o.state.tick - tick0, phase: o.state.phase });
    };
    requestAnimationFrame(frame);
  }), 8000);
  const sorted = (a) => [...a].sort((x, y) => x - y);
  const g = sorted(m.gaps), w = sorted(m.work), s = sorted(m.steps);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const held = await page.evaluate(() => {
    const o = window.__oplot, v = o.game.battle.scene;
    return { census: o.census(), scene: v.sceneSize(), textures: v.scene.textures.getTextureKeys().length, heapMb: performance.memory ? performance.memory.usedJSHeapSize / 1e6 : null, shots: o.state.projectiles.length };
  });
  console.log(`  ${way.name}: enemies ${Math.round(avg(m.foes))} on the field (${reached.enemies} at the start, ${reached.waiting} still to come), units ${Math.round(avg(m.units))}; `
    + `frame every ${f1(q(g, 0.5))} ms median, ${f1(q(g, 0.95))} at the 95th, ${f1(g.at(-1))} worst (${f1(m.gaps.length / m.sec)} a second); `
    + `the game's own work in a frame ${f1(q(w, 0.5))} / ${f1(q(w, 0.95))} / ${f1(w.at(-1))} ms; a step ${q(s, 0.5).toFixed(2)} / ${q(s, 0.95).toFixed(2)} / ${s.at(-1).toFixed(2)} ms; `
    + `${f1(m.ticks / m.sec)} steps a second of 30; scene ${held.scene} things, ${held.textures} textures, heap ${held.heapMb ? f1(held.heapMb) : '?'} MB; night ${reached.day}, ${m.phase}`);
  console.log(`    held now: ${JSON.stringify(held.census)}`);
  console.log(`    held as the battle began: ${JSON.stringify(fresh)}`);
  await context.close();
}

export async function ceiling(browser, url) {
  for (const [label, device, slow] of [['desk 1440×900', DESK, 1], ['phone 844×390 at 3×', PHONE, 1], ['the same phone, the processor four times slower', PHONE, 4]]) {
    console.log(`\n${label}`);
    for (const way of WAYS) {
      try { await night(browser, url, device, slow, way); } catch (e) { console.log(`  ${way.name}: not measured — ${String(e.message).split('\n')[0]}`); }
    }
  }
  // What is fetched, and when: the numbers of the check of the first load (e2e/firstload.mjs).
  await loadNumbers(browser, url);
}
