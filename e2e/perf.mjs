// A measurement, not a check: a busy night at the size of a desk, five seconds of it, and the same
// on a phone with the night hurried twice. Prints the time the game's own frame takes (steps and the
// placing of the picture; the drawing itself is the video card's), the time of a step, the frames
// a second, and how often the panels are redrawn.
//   sh e2e/docker.sh perf
import { load, openPage, stateOf } from './lib.mjs';

const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

async function measure(page, label, { night, fast, whole = false }) {
  // The castle cannot fall: the bot's battle must reach the busy night whatever the balance is.
  await page.evaluate(() => window.__oplot.setInvulnerable(true));
  await page.evaluate((n) => window.__oplot.playBot('sensible', (st) =>
    st.phase === 'night' && st.day >= n && st.units.filter((u) => u.side === 'enemy').length >= 14), night);
  if (fast) await page.evaluate(() => { if (!window.__oplot.game.battle.fast) window.__oplot.game.battle.toggleFast(); });
  // With the whole land in sight, or close to the king.
  await page.evaluate((w) => { const b = window.__oplot.game.battle; if (w) b.overview(); else b.toKing(); }, whole);
  await page.waitForTimeout(2500);
  const before = await stateOf(page);
  const m = await page.evaluate(() => new Promise((done) => {
    const o = window.__oplot;
    let frames = 0, sum = 0, worst = 0, steps = 0, stepMs = 0, bumps = 0, units = 0;
    const stop = o.game.battle.store.subscribe(() => { bumps += 1; });
    const tick0 = o.state.tick;
    const t0 = performance.now();
    const tick = () => {
      const t = o.timings();
      frames += 1;
      sum += t.frameMs;
      worst = Math.max(worst, t.frameMs);
      stepMs = Math.max(stepMs, t.stepMs);
      units += o.state.units.length;
      if (performance.now() - t0 < 5000) requestAnimationFrame(tick);
      else {
        stop();
        const sec = (performance.now() - t0) / 1000;
        steps = (o.state.tick - tick0) / sec;
        done({ fps: frames / sec, frameMs: sum / frames, worst, bumps: bumps / sec, units: units / frames, steps, stepMs, fast: o.game.battle.fast });
      }
    };
    requestAnimationFrame(tick);
  }));
  console.log(`  ${label}: night ${before.day}, ${m.units.toFixed(0)} units${m.fast ? ', ×2' : ''}; the game's frame ${m.frameMs.toFixed(2)} ms on average (worst ${m.worst.toFixed(1)}), `
    + `${m.fps.toFixed(1)} frames a second, ${m.steps.toFixed(0)} steps a second (the longest ${m.stepMs.toFixed(2)} ms), panels redrawn ${m.bumps.toFixed(1)} times a second`);
}

export async function perf(browser, url) {
  console.log('\na busy night, measured');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await openPage(context, 'perf');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  for (const quality of ['full', 'reduced']) {
    await page.evaluate((q) => window.__oplot.setQuality(q), quality);
    await measure(page, `desk, ${quality}, by the king`, { night: 8, fast: false });
    await measure(page, `desk, ${quality}, the whole land`, { night: 8, fast: false, whole: true });
  }
  // The second land, the taller one, with the whole of it in sight.
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await page.click('[data-testid="pause-button"]');
  await page.click('[data-testid="pause-to-lands"]');
  await page.click('[data-testid="land-stonepass"] [data-testid="play"]');
  await page.waitForTimeout(800);
  await measure(page, 'desk, full, the whole of the second land', { night: 8, fast: false, whole: true });
  // The third land, the land of the march: towers and a long road, the whole of it in sight.
  await page.click('[data-testid="pause-button"]');
  await page.click('[data-testid="pause-to-lands"]');
  await page.click('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(800);
  await measure(page, 'desk, full, the whole of the third land', { night: 8, fast: false, whole: true });
  await context.close();

  const phone = await browser.newContext(PHONE);
  const p2 = await openPage(phone, 'perf phone');
  await load(p2, url);
  await p2.tap('[data-testid="land-greenford"] [data-testid="play"]');
  await p2.waitForTimeout(500);
  for (const quality of ['full', 'reduced']) {
    await p2.evaluate((q) => window.__oplot.setQuality(q), quality);
    await measure(p2, `phone, ${quality}, by the king`, { night: 9, fast: true });
    await measure(p2, `phone, ${quality}, the whole land`, { night: 9, fast: true, whole: true });
  }
  await p2.evaluate(() => window.__oplot.setQuality('full'));
  await p2.tap('[data-testid="pause-button"]');
  await p2.tap('[data-testid="pause-to-lands"]');
  await p2.tap('[data-testid="land-stonepass"] [data-testid="play"]');
  await p2.waitForTimeout(800);
  await measure(p2, 'phone, full, the whole of the second land', { night: 9, fast: true, whole: true });
  await p2.tap('[data-testid="pause-button"]');
  await p2.tap('[data-testid="pause-to-lands"]');
  await p2.tap('[data-testid="land-serpentine"] [data-testid="play"]');
  await p2.waitForTimeout(800);
  await measure(p2, 'phone, full, the whole of the third land', { night: 9, fast: true, whole: true });
  await phone.close();
}
