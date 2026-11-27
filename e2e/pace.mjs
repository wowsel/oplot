// The pace of the battle on a slow machine: the steps keep to the real clock when the frames are few.
//   sh e2e/docker.sh pace
// The page's processor is slowed four and six times, and every frame is given work of its own (as much
// as takes 15 ms unslowed: 60 and 90 ms slowed), so that the frames are as few as on a weak phone in a
// thick night — about 15 and 11 a second — and the window has just been come back to. A night is watched for a few seconds at the plain speed and at
// the double one, and the steps made are counted against the seconds gone. A frame longer
// than the cap of the loop (MAX_STEPS_PER_FRAME steps, 267 ms) is owed only the cap: that is said, and
// such frames are counted out of what was owed — the check is of the loop, not of the machine it runs on.
import { SEED, check, openPage } from './lib.mjs';

const VIEW = { viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 };
const STEPS_A_SECOND = 30, CAP_MS = (8 * 1000) / 30, WATCH_MS = 4000;
/** What the check asks for at the plain speed, in steps a second; at a speed, times it. */
export const PACE_FLOOR = 28;

async function watch(page, speed) {
  return page.evaluate(([ms, times]) => new Promise((done) => {
    const o = window.__oplot;
    o.setSpeed(times);
    // The work of a frame on a weak machine: a fixed count of sums, so that a slowed processor is slower at it.
    const burn = () => { let x = 0; for (let i = 0; i < window.__burn; i += 1) x += Math.sqrt(i); return x; };
    const gaps = [];
    let t0 = 0, tick0 = 0, last = 0;
    const frame = (now) => {
      if (t0 === 0) { t0 = now; last = now; tick0 = o.state.tick; requestAnimationFrame(frame); return; }
      gaps.push(now - last);
      last = now;
      if (window.__burn > 0) burn();
      if (now - t0 < ms && o.state.phase === 'night') requestAnimationFrame(frame);
      else { o.setSpeed(1); done({ gaps, sec: (now - t0) / 1000, steps: o.state.tick - tick0, phase: o.state.phase }); }
    };
    requestAnimationFrame(frame);
  }), [WATCH_MS, speed]);
}

export async function pace(browser, url) {
  console.log('\nthe pace of the battle on a slowed processor');
  const context = await browser.newContext(VIEW);
  const page = await openPage(context, 'pace');
  const cdp = await context.newCDPSession(page);
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 120_000 });
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.setQuality('full'); });
  // How many sums take 15 ms on this machine unslowed.
  const sums = await page.evaluate(() => {
    const run = (n) => { const t = performance.now(); let x = 0; for (let i = 0; i < n; i += 1) x += Math.sqrt(i); return [performance.now() - t, x][0]; };
    run(2e6);
    const n = 2e7, ms = Math.min(run(n), run(n), run(n));
    return Math.round((n * 15) / ms);
  });
  let day = 1;
  for (const [slow, speed] of [[1, 1], [4, 1], [6, 1], [4, 2], [6, 2]]) {
    // Each watch is of the first seconds of a night of its own: the enemies are still on the road, and no blow of the king's holds the battle.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.evaluate((d) => window.__oplot.runUntil((st) => st.phase === 'night' && st.day >= d), day);
    await page.waitForTimeout(600);
    await page.evaluate((n) => { window.__burn = n; }, slow > 1 ? sums : 0);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    await page.waitForTimeout(1500);
    // The player looked away to another window and came back. (The engine then cuts its own figure of a
    // frame's time to a sixtieth of a second for 120 frames: a battle stepped by that figure crawled.)
    // The game pauses when the window is left; the player takes the pause off.
    if (slow > 1) {
      await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); window.__oplot.game.battle.setPaused(false); });
      await page.waitForTimeout(300);
    }
    const m = await watch(page, speed);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    day = (await page.evaluate(() => window.__oplot.state.day)) + 1;
    const owedMs = m.gaps.reduce((a, g) => a + Math.min(g, CAP_MS), 0);
    const long = m.gaps.filter((g) => g > CAP_MS).length;
    const sorted = [...m.gaps].sort((a, b) => a - b);
    const perSec = m.steps / m.sec, owed = (owedMs / 1000) * STEPS_A_SECOND * speed;
    console.log(`  processor ÷${slow}, speed ×${speed}: ${perSec.toFixed(1)} steps a second of ${STEPS_A_SECOND * speed} (${m.steps} in ${m.sec.toFixed(2)} s); `
      + `${(m.gaps.length / m.sec).toFixed(1)} frames a second, a frame every ${sorted[Math.floor(sorted.length / 2)].toFixed(0)} ms median, ${sorted.at(-1).toFixed(0)} worst; ${long} frames longer than the cap of ${CAP_MS.toFixed(0)} ms; still ${m.phase}`);
    check(m.phase === 'night' && m.gaps.length > 4, `÷${slow} ×${speed}: the night was watched for ${m.sec.toFixed(1)} s`);
    check(m.steps >= owed * 0.95 - 2 && m.steps <= owed + 2 + 8 * speed, `÷${slow} ×${speed}: the steps made are the steps owed by the real clock: ${m.steps} of ${owed.toFixed(0)}`);
    if (long === 0) check(perSec >= PACE_FLOOR * speed, `÷${slow} ×${speed}: no slow motion: ${perSec.toFixed(1)} steps a second, no fewer than ${PACE_FLOOR * speed}`);
    else console.log(`    (${long} frames were longer than the cap: the machine was busier than the check slows it, and the floor of ${PACE_FLOOR * speed} is not asked of this watch)`);
  }
  await context.close();
}
