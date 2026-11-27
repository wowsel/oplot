// The tar tower seen at work, by name (`sh e2e/docker.sh tar`): a night staged with one tar tower and
// enemies in its reach. A glob flies when an enemy is in the tar, bursts, leaves a puddle; the puddles are
// never more than their cap; those in the tar are dark and leave footprints, those alight have a flame; the cauldron is at
// work only while someone is within reach; the lighter picture keeps the glob and the dark and nothing
// else. On a phone, the frames with all of it are measured against the same standing night without it,
// the way `pace` measures frames: the gaps between them, on a slowed processor.
import { SHOTS, check, load, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
/** The game's own work in a frame with the tar may be longer than without by this share of a frame's whole time. */
const MAY_GROW = 1.1;

const shown = (page) => page.evaluate(() => {
  const o = window.__oplot, t = o.game.battle.scene.tarShown;
  const spot = t.towers[0]?.spotId;
  const foes = o.state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  return {
    ...t, held: t.towers[0]?.tarred ?? 0,
    slowed: foes.filter((u) => u.effects.some((e) => e.kind === 'slow')).length,
    alight: foes.filter((u) => u.effects.some((e) => e.kind === 'burn' && e.source?.spotId === spot)).length,
  };
});
/**
 * Frames of the game made by hand on a clock the check holds, a step of the battle each — the battle's
 * own frame, with its picture and its events — until `until` says so of what is shown. The battle
 * stands still between them.
 */
const stepUntil = (page, until, max = 900) => page.evaluate(([src, n]) => {
  const o = window.__oplot, b = o.game.battle, v = b.scene, done = new Function('t', 'st', `return (${src})(t, st)`);
  window.__clock ??= 7_000_000;
  let top = 0, ok = false, steps = 0;
  b.speed = 1;
  for (; steps < n && !ok; steps += 1) {
    window.__clock += 1000 / 30;
    o.stepShown(0, window.__clock);
    b.play(1000 / 30);
    top = Math.max(top, v.tarShown.puddles);
    ok = done(v.tarShown, o.state);
  }
  b.speed = 0;
  return { steps, top, ok };
}, [until.toString(), max]);

/** The held clock moved on a little with no step made: the flash of a blow, lit by the last step, has passed, and the picture is drawn again. */
async function settle(page, ms = 80) {
  await page.evaluate((d) => { const o = window.__oplot; window.__clock += d; o.stepShown(0, window.__clock); o.game.battle.play(0); }, ms);
  await page.waitForTimeout(200);
}

async function stage(page, url, finger) {
  await load(page, url, 'full', '&perks=fortifications');
  const first = '[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]';
  await (finger ? page.tap(first) : page.click(first));
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(400);
    o.setInvulnerable(true);
    // The westmost tower spot: the first night comes from the west.
    const spot = b.world.land.spots.filter((sp) => sp.kind === 'tower').sort((p, q) => p.x - q.x)[0];
    const ok = b.session.dispatch({ type: 'build', spotId: spot.id, variantId: 'tartower' }).ok;
    o.runUntil((st) => st.phase === 'night');
    b.speed = 0;
    b.closeCard();
    return { ok, spot: spot.id };
  });
}

/** The camera left where the check puts it: the tower and those in its tar in the middle of the screen. */
const lookAt = (page, spot) => page.evaluate((id) => {
  const o = window.__oplot, b = o.game.battle, cam = b.scene.camera;
  cam.free();
  for (let i = 0; i < 3; i += 1) {
    const pts = [o.screenOfSpot(id)];
    for (const u of o.state.units) if (u.side === 'enemy' && u.hp > 0 && u.effects.some((e) => e.kind === 'slow')) pts.push(o.screenOfCell(u.x, u.y));
    const mid = (k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2;
    cam.pan(innerWidth / 2 - mid('x'), innerHeight * 0.55 - mid('y'));
    b.play(0);
  }
}, spot);

/** How fast an enemy's walk moves on, in frames of its sheet a step of the battle, over some steps; and whether it was slowed on all or none of them. */
const walkRate = (page, id, steps) => page.evaluate(([unitId, n]) => {
  const o = window.__oplot, b = o.game.battle, v = b.scene;
  let frames = 0, slowed = 0, walked = 0, last = v.figureStatus(unitId)?.walked ?? 0;
  const x0 = o.state.units.find((u) => u.id === unitId)?.x ?? 0;
  b.speed = 1;
  for (let i = 0; i < n; i += 1) {
    window.__clock += 1000 / 30;
    o.stepShown(0, window.__clock);
    b.play(1000 / 30);
    const now = v.figureStatus(unitId)?.walked ?? 0;
    if (now > last) { frames += now - last; walked += 1; }
    last = now;
    if (o.state.units.find((u) => u.id === unitId)?.effects.some((e) => e.kind === 'slow')) slowed += 1;
  }
  b.speed = 0;
  const u = o.state.units.find((x) => x.id === unitId);
  return { rate: frames / n, slowed, walked, steps: n, went: u ? Math.abs(u.x - x0) / n : 0 };
}, [id, steps]);

/** The part of the screen the tower and those in its tar are on, with some room around: for a still of that alone. */
const around = async (page, spot) => {
  const box = await page.evaluate((id) => {
    const o = window.__oplot, at = o.screenOfSpot(id);
    const pts = [at];
    for (const u of o.state.units) if (u.side === 'enemy' && u.hp > 0 && u.effects.some((e) => e.kind === 'slow')) pts.push(o.screenOfCell(u.x, u.y));
    // A cell on the screen, measured: the room around is counted in cells.
    const a = o.screenOfCell(0, 0), b = o.screenOfCell(1, 1);
    return { pts, cw: Math.abs(b.x - a.x), ch: Math.abs(b.y - a.y), w: innerWidth, h: innerHeight };
  }, spot);
  const xs = box.pts.map((p) => p.x), ys = box.pts.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs) - box.cw * 2), y0 = Math.max(0, Math.min(...ys) - box.ch * 3.5);
  const x1 = Math.min(box.w, Math.max(...xs) + box.cw * 2), y1 = Math.min(box.h, Math.max(...ys) + box.ch * 2);
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
};

async function watch(browser, url, name, profile) {
  console.log(`\nthe tar tower at work, ${name}`);
  const finger = profile === PHONE;
  const context = await browser.newContext(profile);
  const page = await openPage(context, `tar-${name}`);
  const set = await stage(page, url, finger);
  check(set.ok, `a tar tower is built (${set.spot}) and the night begins`);
  if (!set.ok) { await context.close(); return; }

  // Nobody within reach yet: the cauldron idles, nothing is thrown.
  await stepUntil(page, () => true, 1);
  let t = await shown(page);
  check(t.towers.length === 1 && !t.towers[0].active && t.thrown === 0 && t.globs === 0, `with nobody within its reach the cauldron idles and throws nothing (${JSON.stringify(t.towers)})`);
  console.log(`  the pictures of the tar are ${t.art ? 'the art\'s' : 'drawn by the game (the art has none yet)'}`);

  // An enemy on the road, not yet in the tar: how fast its legs go.
  const walker = await page.evaluate(() => window.__oplot.state.units.find((u) => u.side === 'enemy' && u.hp > 0)?.id ?? null);
  const free = walker === null ? null : await walkRate(page, walker, 20);
  // The enemy comes within reach: the cauldron is at work before anything flies.
  let r = await stepUntil(page, (s) => s.towers[0]?.active === true, 2400);
  t = await shown(page);
  check(r.ok && t.towers[0].active, `an enemy within its reach puts the cauldron to work (after ${r.steps} steps)`);
  // Someone is in the tar: a glob flies at him.
  r = await stepUntil(page, (s) => s.globs > 0, 600);
  t = await shown(page);
  check(r.ok && t.globs >= 1 && t.thrown >= 1 && t.held >= 1 && t.held <= Math.max(t.slowed, t.alight) && t.towers[0].burning === t.alight,
    `when an enemy is in the tar a glob flies at him (${t.globs} in the air, ${t.thrown} thrown; ${t.held} in the tar, of ${t.slowed} slowed and ${t.alight} alight)`);

  // The same enemy in the tar: its walk moves on slower, as its feet do.
  const stuck = walker === null ? null : await walkRate(page, walker, 20);
  check(free && stuck && free.slowed === 0 && stuck.slowed === stuck.steps && free.walked >= 15 && stuck.walked >= 15 && stuck.rate < free.rate * 0.85 && stuck.rate > free.rate * 0.45,
    `one in the tar walks slower in its legs too: its walk moves on ${stuck?.rate.toFixed(3)} frames a step against ${free?.rate.toFixed(3)} before the tar `
    + `(the ground covered: ${stuck?.went.toFixed(3)} against ${free?.went.toFixed(3)} cells a step; slowed on ${stuck?.slowed} of ${stuck?.steps} steps, on ${free?.slowed} before)`);
  // They are kept there for the rest of the check: they stand in the tar and do not die of it; whoever comes after them stands at the gate; and their blows at the tower do it no harm.
  await page.evaluate(() => {
    const o = window.__oplot, units = o.game.battle.world.content.units;
    for (const d of Object.values(units)) if (d.side === 'enemy') { d.speed = 0.0001; if (d.attack) d.attack.damage = 0; }
    for (const u of o.state.units) if (u.side === 'enemy') { u.hp = u.maxHp = 1e7; u.damage = 0; }
  });
  await lookAt(page, set.spot);
  // The glob lands: a burst, and a puddle that burns.
  r = await stepUntil(page, (s) => s.splashes > 0 && s.puddles > 0, 120);
  await settle(page);
  t = await shown(page);
  check(r.ok && t.landed >= 1, `the glob lands in a burst and leaves a burning puddle (${t.splashes} bursts, ${t.puddles} puddles)`);
  check(t.dark >= 1 && t.dark <= t.held && t.flames === t.alight, `those in the tar are dark with it, those of them alight have a small flame at their feet (${t.dark} dark of ${t.held} in the tar; ${t.flames} flames for ${t.alight} alight)`);
  check(t.glows === 1, `the cauldron glows (${t.glows})`);
  // The burst at its widest, for the eye.
  await settle(page, 90);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/tar-${name}-01-burst.png` });
  await page.screenshot({ path: `${SHOTS}/tar-${name}-01-burst-close.png`, clip: await around(page, set.spot) });
  // The next glob in the air.
  r = await stepUntil(page, (s) => s.globs > 0, 80);
  await stepUntil(page, () => true, 5);
  await settle(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/tar-${name}-02-glob.png` });
  await page.screenshot({ path: `${SHOTS}/tar-${name}-02-glob-close.png`, clip: await around(page, set.spot) });

  // Half a minute of it: the throws keep their beat, the puddles never pass their cap, tar drips from the slowed.
  const before = (await shown(page)).thrown;
  r = await stepUntil(page, () => false, 900);
  t = await shown(page);
  const cap = await page.evaluate(() => window.__oplot.tarLimits());
  const beats = 900 / cap.everyTicks;
  check(Math.abs(t.thrown - before - beats) <= 1, `one tower throws on its beat: ${t.thrown - before} globs in thirty seconds, one every ${(cap.everyTicks / 30).toFixed(1)} s`);
  check(r.top >= 1 && r.top <= cap.puddles, `the puddles fade and never pass their cap: at most ${r.top} at once, of ${cap.puddles} allowed`);
  check(t.prints >= 1 && t.prints <= cap.drips, `those in the tar leave footprints of it, no more than ${cap.drips} at once: ${t.prints}`);

  // The lighter picture: the glob, its burst and the dark; nothing that lies, drips or burns at the feet.
  await page.evaluate(() => window.__oplot.setQuality('reduced'));
  r = await stepUntil(page, (s) => s.globs > 0, 80);
  const air = await shown(page);
  await stepUntil(page, () => false, 120);
  await settle(page);
  t = await shown(page);
  check(r.ok && air.globs >= 1 && t.dark >= 1 && t.puddles === 0 && t.prints === 0 && t.flames === 0 && t.glows === 0,
    `the lighter picture keeps the glob and the dark of the tarred, and nothing else (${air.globs} glob, ${t.dark} dark; ${t.puddles} puddles, ${t.prints} footprints, ${t.flames} flames, ${t.glows} glows)`);
  await page.evaluate(() => window.__oplot.setQuality('full'));

  if (finger) await frames(context, page);

  // The enemy gone: the cauldron idles again.
  await page.evaluate(() => { const o = window.__oplot; for (const u of o.state.units) if (u.side === 'enemy') u.hp = 0; o.state.units = o.state.units.filter((u) => u.side !== 'enemy'); });
  await stepUntil(page, () => false, 150);
  t = await shown(page);
  check(!t.towers[0]?.active && t.globs === 0 && t.flames === 0 && t.puddles === 0, `with the enemy gone the cauldron idles and the ground is clean again (${JSON.stringify(t.towers[0])}, ${t.puddles} puddles)`);
  await context.close();
}

/** The same standing night with the tar's picture and without it, turn about, on a slowed processor: the gaps between frames. */
async function frames(context, page) {
  const cdp = await context.newCDPSession(page);
  const run = (on) => page.evaluate(([tarOn, ms]) => new Promise((done) => {
    const o = window.__oplot, b = o.game.battle;
    b.scene.setTarShown(tarOn);
    o.stepShown(0, null);
    o.setSpeed(1);
    const gaps = [], work = [], tick0 = o.state.tick;
    let t0 = 0, last = 0, lead = 12;
    const frame = (now) => {
      // The first frames after the switch are not counted: the puddles are not there yet.
      if (lead > 0) { lead -= 1; last = now; t0 = now; requestAnimationFrame(frame); return; }
      gaps.push(now - last);
      work.push(o.timings().frameMs);
      last = now;
      if (now - t0 < ms) requestAnimationFrame(frame);
      else { b.speed = 0; done({ gaps, work, steps: o.state.tick - tick0, paused: b.store.state.paused, phase: o.state.phase, shown: { ...b.scene.tarShown } }); }
    };
    requestAnimationFrame(frame);
  }), [on, 3500]);
  const median = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const with_ = [], without = [], workWith = [], workWithout = [];
  let seen = null;
  for (let i = 0; i < 3; i += 1) {
    const b = await run(false);
    const a = await run(true);
    without.push(median(b.gaps)); workWithout.push(median(b.work));
    with_.push(median(a.gaps)); workWith.push(median(a.work));
    seen = a.shown;
    if (i === 0) console.log(`  a watch of ${a.gaps.length} frames and ${a.steps} steps with the tar, ${b.gaps.length} frames and ${b.steps} steps without`);

    check(b.shown.globs === 0 && b.shown.puddles === 0 && b.shown.towers.length === 0, 'without the tar\'s picture nothing of it is drawn');
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.evaluate(() => { window.__clock = performance.now(); });
  // What is compared is the game's own work in a frame — its steps and its picture, by the game's own clock: the
  // gaps between frames come in whole ticks of the display (33, 50 ms…), and one tick more or less of a busy machine
  // reads as half as long again. The gaps are printed, for the eye.
  const a = median(workWith), b = median(workWithout), gap = median(without), gapWith = median(with_);
  console.log(`  a frame every ${gapWith.toFixed(1)} ms with the tar, ${gap.toFixed(1)} ms without (medians of three watches each: ${with_.map((x) => x.toFixed(1)).join(', ')} / ${without.map((x) => x.toFixed(1)).join(', ')}); `
    + `the game's own work in a frame ${a.toFixed(2)} ms with, ${b.toFixed(2)} ms without (${workWith.map((x) => x.toFixed(2)).join(', ')} / ${workWithout.map((x) => x.toFixed(2)).join(', ')})`);
  check(seen && seen.thrown >= 1 && seen.puddles >= 1 && seen.towers[0]?.tarred >= 1 && seen.flames >= 1, `the measured frames had the tar at work (${seen?.thrown} thrown, ${seen?.puddles} puddles, ${seen?.towers[0]?.tarred} in the tar, ${seen?.flames} flames)`);
  check(a - b <= gap * (MAY_GROW - 1), `on a phone with the processor slowed four times the tar adds ${(a - b).toFixed(2)} ms of the game's work to a frame of ${gap.toFixed(1)} ms: ${(((a - b) / gap) * 100).toFixed(1)}% of it, no more than ${Math.round((MAY_GROW - 1) * 100)}%`);
}

export async function tar(browser, url) {
  await watch(browser, url, 'desk', DESK);
  await watch(browser, url, 'phone', PHONE);
}
