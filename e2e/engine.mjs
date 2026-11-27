// The catapult at its shot, by name (`sh e2e/docker.sh engine`): on a shot the building plays the sheet
// of its throw in its place and stands again; the stone is seen from the frame the arm lets it go, and
// lands on the battle's own step all the same. On the serpentine at the first level and at the second,
// alight; on a land with walls at the first. Places and numbers are read from the game's data.
import { SHOTS, check, load, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

/** A catapult is built where it sees a road, and the place on the road it sees is found. */
const build = (page) => page.evaluate(() => {
  const o = window.__oplot, b = o.game.battle, w = b.world;
  o.giveGold(5000);
  o.setInvulnerable(true);
  const v = w.content.buildings.tower.variants.find((x) => x.id === 'catapult').attack;
  const shot = { ...v, ...(w.land.march ? v.march ?? {} : {}) };
  const cellOf = (id) => { const a = o.screenOfCell(0, 0), c = o.screenOfCell(1, 1), s = o.screenOfSpot(id); return { x: (s.x - a.x) / (c.x - a.x), y: (s.y - a.y) / (c.y - a.y) }; };
  const first = w.land.nights[0][0].gateId;
  const road = (w.land.lanes ?? []).find((l) => l.gateId === first)?.points ?? null;
  // Not a spot at the land's upper edge: the top bar of the screen would lie over the engine.
  for (const sp of w.land.spots.filter((x) => x.kind === 'tower' && !o.state.buildings[x.id] && x.y >= 4)) {
    const c = cellOf(sp.id);
    let at = null;
    if (road) {
      for (let i = 0; i + 1 < road.length && !at; i += 1) {
        const p = road[i], q = road[i + 1], len = Math.hypot(q.x - p.x, q.y - p.y);
        for (let d = 0; d < len && !at; d += 0.25) { const pt = { x: p.x + (q.x - p.x) * d / len, y: p.y + (q.y - p.y) * d / len }, far = Math.hypot(pt.x - c.x, pt.y - c.y); if (far > shot.minRange + 1.5 && far < shot.range - 1) at = pt; }
      }
    } else at = { x: c.x - (shot.minRange + shot.range) / 2, y: c.y };
    if (!at) continue;
    if (!b.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'catapult' }).ok) continue;
    b.store.bump();
    return { spot: sp.id, at, tower: c, everyTicks: Math.round(shot.intervalSec * 30), land: w.land.id };
  }
  return null;
});

/** The night begins, the first enemies are set on the place and kept there, whole; whoever else comes falls. */
const stage = (page, set) => page.evaluate((s) => {
  const o = window.__oplot, b = o.game.battle;
  for (const d of Object.values(b.world.content.units)) if (d.side === 'enemy' && d.attack) d.attack.damage = 0;
  o.runUntil((st) => st.phase === 'night' && st.units.filter((u) => u.side === 'enemy' && u.hp > 0).length >= 3, 20_000);
  const pack = o.state.units.filter((u) => u.side === 'enemy' && u.hp > 0).slice(0, 3).map((u) => u.id);
  window.__keep = () => { for (const u of o.state.units) { if (u.side !== 'enemy' || u.hp <= 0) continue; const i = pack.indexOf(u.id); if (i < 0) { u.hp = 0; continue; } u.hp = u.maxHp = 1e7; u.damage = 0; u.speed = 0.0001; u.x = s.at.x + (i - 1) * 0.35; u.y = s.at.y; } };
  window.__keep();
  b.speed = 0;
  b.closeCard();
  const cam = b.scene.camera;
  cam.free();
  for (let i = 0; i < 3; i += 1) { const p = o.screenOfCell((s.tower.x + s.at.x) / 2, s.tower.y); cam.pan(innerWidth / 2 - p.x, innerHeight * 0.66 - p.y); b.play(0); }
  window.__clock ??= 7_000_000;
  return pack.length;
}, set);

/** Frames of the battle's own, a step each, on a held clock: what the engine and its stone show on each, through `shots` shots; it stops on the release frame of the last, for the still. */
const watch = (page, set, shots) => page.evaluate(([s, n]) => {
  const o = window.__oplot, b = o.game.battle, v = b.scene;
  const mine = () => o.state.projectiles.filter((p) => p.source?.spotId === s.spot).map((p) => p.id);
  const key = () => v.buildings.get(s.spot)?.imgs[0]?.texture.key ?? '';
  const rows = [];
  let seen = new Set(mine()), count = 0, cur = null, stopped = false;
  b.speed = 1;
  for (let i = 0; i < 1200 && !stopped; i += 1) {
    window.__keep();
    window.__clock += 1000 / 30;
    o.stepShown(0, window.__clock);
    b.play(1000 / 30);
    const now = mine(), e = v.engineShown, eng = e.engines.find((x) => x.spotId === s.spot) ?? null;
    const fresh = now.find((id) => !seen.has(id));
    if (fresh !== undefined) {
      if (cur) rows.push(cur);
      count += 1;
      // The picture the building wore on the frame before this shot: it must have been the standing one.
      cur = { tick: o.state.tick, before: rows.length === 0 && count === 1 ? null : cur?.lastKey ?? null, frames: [], firstSeenAt: null, hiddenFrames: [], release: eng?.release ?? null, of: eng?.frames ?? 0, landed: null, back: null, lastKey: key() };
      seen = new Set(now);
    }
    for (const id of now) seen.add(id);
    if (!cur) continue;
    cur.lastKey = key();
    if (eng) { cur.release ??= eng.release; cur.of ||= eng.frames; if (cur.frames.at(-1) !== eng.frame) cur.frames.push(eng.frame); }
    else if (cur.back === null && cur.frames.length > 0) cur.back = { after: o.state.tick - cur.tick, key: key() };
    const flying = now.length > 0;
    if (flying && e.waiting > 0 && eng) cur.hiddenFrames.push(eng.frame);
    if (flying && e.waiting === 0 && cur.firstSeenAt === null) cur.firstSeenAt = eng ? eng.frame : -1;
    if (!flying && cur.landed === null && cur.firstSeenAt !== null) cur.landed = o.state.tick - cur.tick;
    // The still: the stone just let go, the arm on its frame of the release or the one after.
    if (count === n && cur.firstSeenAt !== null) stopped = true;
  }
  if (cur) rows.push(cur);
  b.speed = 0;
  return { rows, stopped, key: key(), fire: v.tarShown.fireTowers };
}, [set, shots]);

const around = (page, set) => page.evaluate((s) => {
  const o = window.__oplot, a = o.screenOfCell(0, 0), c = o.screenOfCell(1, 1), cw = Math.abs(c.x - a.x), ch = Math.abs(c.y - a.y);
  const p = o.screenOfCell(s.tower.x, s.tower.y), q = o.screenOfCell(s.at.x, s.at.y);
  const x0 = Math.max(0, Math.min(p.x, q.x) - cw * 2), y0 = Math.max(0, Math.min(p.y, q.y) - ch * 4.5), x1 = Math.min(innerWidth, Math.max(p.x, q.x) + cw * 2), y1 = Math.min(innerHeight, Math.max(p.y, q.y) + ch * 2);
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
}, set);

async function judge(page, set, tag, what, alight) {
  const w = await watch(page, set, 4);
  const full = w.rows.slice(0, 3);
  const listed = await page.evaluate(async (lvl) => (await (await fetch('./assets/manifest.json')).json()).sprites[`building.catapult${lvl > 1 ? `.${lvl}` : ''}.shot`] ?? null, alight ? 2 : 1);
  check(listed !== null && full.length === 3 && full.every((r) => r.of === listed.frames && r.release === listed.releaseFrame), `${what}: the sheet of its shot is the art's (${listed?.frames} frames, the arm lets go on frame ${listed?.releaseFrame})`);
  check(full.every((r) => r.frames.length >= 5 && r.frames.every((f, i) => i === 0 || f > r.frames[i - 1]) && r.frames.at(-1) === r.of - 1),
    `on a shot the building goes through the frames of its sheet in turn, to the last: ${full.map((r) => r.frames.join(' ')).join(' | ')}`);
  check(full.every((r) => r.firstSeenAt !== null && r.firstSeenAt >= r.release && r.firstSeenAt <= r.release + 1 && r.hiddenFrames.every((f) => f <= r.release)),
    `the stone is unseen while the arm winds (frames ${full.map((r) => [...new Set(r.hiddenFrames)].join(' ') || 'none').join(' | ')}) and is first seen on frame ${full.map((r) => r.firstSeenAt).join(', ')}`);
  check(full.every((r) => r.landed !== null && r.landed > 0), `it lands when the battle says, ${full.map((r) => r.landed).join(', ')} steps after the shot`);
  check(full.every((r) => r.back !== null && r.back.after < set.everyTicks && !/\.shot$/.test(r.back.key)) && w.rows.slice(1).every((r) => r.before !== null && !/\.shot$/.test(r.before)),
    `the building stands in its own picture again ${full.map((r) => r.back?.after).join(', ')} steps after a shot, well before the next (${set.everyTicks} steps apart): ${full[0]?.back?.key}`);
  check(alight ? w.fire === 1 : w.fire === 0, alight ? 'its fire is laid over it while it throws' : 'no fire is laid over it');
  check(w.stopped, 'the fourth shot is held on the frame its stone is first seen');
  await page.evaluate(() => { const o = window.__oplot; window.__clock += 5; o.stepShown(0, window.__clock); o.game.battle.play(0); });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/engine-${tag}.png`, clip: await around(page, set) });
}

async function one(browser, url, opts, tag, landId) {
  console.log(`\nthe catapult at its shot: ${landId} (${tag})`);
  const touch = opts.hasTouch === true;
  const context = await browser.newContext(opts);
  const page = await openPage(context, `engine-${tag}-${landId}`);
  await load(page, url);
  const sel = `[data-testid="land-${landId}"] [data-testid="play"], [data-testid="land-${landId}"] [data-testid="new-battle"]`;
  await (touch ? page.tap(sel) : page.click(sel));
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(500);
  const set = await build(page);
  check(set !== null, set ? `a catapult is built at ${set.spot}; the enemies will stand at (${set.at.x.toFixed(1)}, ${set.at.y.toFixed(1)})` : 'no tower spot sees a road');
  if (!set) { await context.close(); return; }
  check(await stage(page, set) === 3, 'three enemies are kept within its reach');
  await judge(page, set, `${tag}-${landId}-1`, 'the catapult of the first level', false);
  if (landId !== 'serpentine') { await context.close(); return; }

  // The second level, alight: the next day, the castle raised first.
  const up = await page.evaluate((s) => {
    const o = window.__oplot, b = o.game.battle;
    window.__keep = () => {};
    o.runUntil((st) => { for (const u of st.units) if (u.side === 'enemy' && u.hp > 0) u.hp = 0; return st.phase === 'day' && st.day === 2; }, 200_000);
    o.stepShown(0, null);
    o.giveGold(5000);
    for (const v of b.world.content.buildings.castle.variants) if (b.session.dispatch({ type: 'upgrade', spotId: 'castle', variantId: v.id }).ok) break;
    const ok = b.session.dispatch({ type: 'upgrade', spotId: s.spot }).ok;
    b.store.bump();
    return { ok, level: o.state.buildings[s.spot]?.level };
  }, set);
  check(up.ok && up.level === 2, `it is raised to level ${up.level}`);
  if (await page.locator('[data-testid="morning"]').count() > 0) { await (touch ? page.tap('[data-testid="morning"]') : page.click('[data-testid="morning"]')); await page.waitForTimeout(250); }
  check(await stage(page, set) === 3, 'three enemies are kept within its reach again');
  await judge(page, set, `${tag}-${landId}-2`, 'the catapult of the second level', true);
  await context.close();
}

export async function engine(browser, url) {
  await one(browser, url, DESK, 'desk', 'serpentine');
  await one(browser, url, PHONE, 'phone', 'serpentine');
  await one(browser, url, DESK, 'desk', 'greenford');
}
