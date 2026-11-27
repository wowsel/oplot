// A measurement, not a check: how a fight looks in motion. A pack of marauders comes to a squad of
// spearmen standing before the west wall, and the king joins in. The fight is looked at a tenth of a
// second of the battle at a time (three steps), with the scene's clock held to match, and the
// pictures are laid side by side in contact sheets; then a few seconds of it are recorded as it is
// played, as a clip. Asked for by name only: `sh e2e/docker.sh battle`.
import { copyFile, rm } from 'node:fs/promises';
import { SHOTS, check, load, openPage, stateOf } from './lib.mjs';

const VIEW = { width: 1440, height: 900 };
/** Steps of the battle to a picture: 3 steps are 100 ms. */
const STEPS = 3;
const FRAME_MS = 100;
const FRAMES = 20;
const CLIP = { w: 330, h: 250 };

/** Lays pictures in rows into one image. */
async function sheet(browser, name, title, frames, file, width = CLIP.w) {
  const cols = 5;
  const page = await browser.newPage({ viewport: { width: cols * (width + 6) + 12, height: 400 } });
  const cells = frames.map((f) => `<figure><img width="${width}" src="data:image/png;base64,${f.png}"><figcaption>${f.label}</figcaption></figure>`).join('');
  await page.setContent(`<html><body style="margin:0;background:#1c1c1c;color:#eee;font:13px sans-serif">
    <div style="padding:6px 10px"><b>${name}</b> — ${title}</div>
    <div style="display:grid;grid-template-columns:repeat(${cols},auto);gap:6px;padding:0 6px 6px;justify-content:start">${cells}</div>
    <style>figure{margin:0}img{display:block}figcaption{text-align:center;padding:1px;color:#bbb}</style></body></html>`);
  await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
  await page.close();
}

/** Sets the fight up: a wall, spearmen before it, the king on his way, the night begun and the pack near. */
async function setUp(page) {
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  const made = await page.evaluate(() => {
    const o = window.__oplot;
    const battle = o.game.battle;
    o.giveGold(900);
    const land = battle.world.land;
    // The lane of the fifth night's first pack: its wall, and the infantry spot nearest to that wall.
    const gateId = land.nights[4][0].gateId;
    const lane = land.lanes.find((l) => l.gateId === gateId);
    const wall = land.spots.find((s) => s.id === lane.wallSpotId);
    const mid = { x: wall.x + (wall.w ?? 1) / 2, y: wall.y + (wall.h ?? 1) / 2 };
    const infantry = land.spots.filter((s) => s.kind === 'infantry')
      .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
    const d = (cmd) => battle.session.dispatch(cmd).ok;
    const archers = land.spots.filter((s) => s.kind === 'archers')
      .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
    const built = [
      d({ type: 'build', spotId: wall.id, variantId: 'wall' }), d({ type: 'build', spotId: infantry.id, variantId: 'spearmen' }),
      d({ type: 'build', spotId: archers.id, variantId: 'bowmen' }),
    ];
    o.jumpToDay(5);
    // The squad stands before the wall, on the enemy's side of it, on the road.
    const to = { x: lane.points[0].x - mid.x, y: lane.points[0].y - mid.y };
    const len = Math.hypot(to.x, to.y);
    const post = { x: mid.x + (to.x / len) * 1.8, y: mid.y + (to.y / len) * 1.8 };
    const posted = d({ type: 'squadHold', squads: [infantry.id], x: post.x, y: post.y }) && d({ type: 'squadHold', squads: [archers.id], x: post.x + 1.3, y: post.y - 1.1 });
    return { built, posted, post, gateId, wall: wall.id, infantry: infantry.id };
  });
  console.log(`  (set up: ${JSON.stringify(made)})`);
  // The squad walks to its post by day, and the king to the wall; then the night.
  await page.evaluate((post) => {
    const o = window.__oplot;
    const battle = o.game.battle;
    let n = 0;
    battle.runWith((st) => {
      n += 1;
      const king = st.units.find((u) => u.id === 0);
      const dx = post.x + 0.9 - king.x, dy = post.y + 1.2 - king.y;
      const far = Math.hypot(dx, dy);
      if (far < 0.4 || n > 900) return null;
      return [{ type: 'move', x: dx / far, y: dy / far }];
    }, 1200);
    battle.session.dispatch({ type: 'move', x: 0, y: 0 });
  }, made.post);
  return made;
}

/** The king is led at the nearest enemy; «Натиск» when it is ready and there is someone to hit. */
const leadKing = (rush = true) => {
  const o = window.__oplot;
  const st = o.state;
  const king = st.units.find((u) => u.id === 0);
  if (!king) return;
  let best = null, bestD = Infinity;
  for (const u of st.units) {
    if (u.side !== 'enemy' || u.hp <= 0) continue;
    const dd = Math.hypot(u.x - king.x, u.y - king.y);
    if (dd < bestD) { bestD = dd; best = u; }
  }
  const send = (cmd) => o.game.battle.session.dispatch(cmd);
  if (!best) { send({ type: 'move', x: 0, y: 0 }); return; }
  if (bestD > 1.1) send({ type: 'move', x: (best.x - king.x) / bestD, y: (best.y - king.y) / bestD });
  else send({ type: 'move', x: 0, y: 0 });
  if (rush && bestD < 2.5 && st.king.abilityCooldown === 0) send({ type: 'ability' });
};

export async function battle(browser, url) {
  console.log('\na fight in motion: a pack, a squad at the wall, the king');
  await rm(`${SHOTS}/battle-clip.webm`, { force: true });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, recordVideo: { dir: `${SHOTS}/.video`, size: VIEW } });
  const page = await openPage(context, 'battle');
  await load(page, url);
  const made = await setUp(page);

  // 0. By day, nothing to do: the men stand, breathe and look about. As played, a picture about every half second.
  await page.waitForTimeout(1500);
  const idle = [];
  const postAt = await page.evaluate((post) => window.__oplot.screenOfCell(post.x + 0.4, post.y - 0.4), made.post);
  const idleClip = { x: Math.max(0, Math.round(postAt.x - CLIP.w / 2)), y: Math.max(0, Math.round(postAt.y - CLIP.h / 2)), width: CLIP.w, height: CLIP.h };
  const t0 = Date.now();
  for (let i = 0; i < 10; i += 1) {
    idle.push({ png: (await page.screenshot({ clip: idleClip })).toString('base64'), label: `${((Date.now() - t0) / 1000).toFixed(1)} s` });
    await page.waitForTimeout(350);
  }
  await sheet(browser, 'by day', 'the squads stand at their posts: breathing, a look round now and then (as played)', idle, 'battle-0-idle');
  await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));

  // The pack is let come up to the squad, without drawing; then the battle stands, and is stepped by hand.
  await page.evaluate((post) => {
    const o = window.__oplot;
    o.runUntil((st) => st.units.some((u) => u.side === 'enemy' && Math.hypot(u.x - post.x, u.y - post.y) < 2.6), 3000);
    o.game.battle.speed = 0;
  }, made.post);
  // The night's dusk and the camera settle while the battle stands; then the scene's clock is held too.
  await page.waitForTimeout(2500);

  let onKing = false;
  const clipAt = async () => {
    const p = await page.evaluate(([post, king]) => (king ? window.__oplot.screenOfKing() : null) ?? window.__oplot.screenOfCell(post.x - 0.6, post.y), [made.post, onKing]);
    return {
      x: Math.max(0, Math.min(VIEW.width - CLIP.w, Math.round(p.x - CLIP.w / 2))),
      y: Math.max(0, Math.min(VIEW.height - CLIP.h, Math.round(p.y - CLIP.h / 2))),
      width: CLIP.w, height: CLIP.h,
    };
  };
  let clock = Math.ceil(await page.evaluate(() => performance.now()));
  const capture = async (label) => {
    // Two frames of the page: one shows the steps, the next what they caused.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const png = (await page.screenshot({ clip: await clipAt() })).toString('base64');
    return { png, label };
  };
  const run = async (lead) => {
    const frames = [];
    for (let i = 0; i < FRAMES; i += 1) {
      clock += FRAME_MS;
      await page.evaluate(([steps, ms, withKing, fn]) => {
        // eslint-disable-next-line no-new-func
        if (withKing) new Function(`(${fn})(false)`)();
        window.__oplot.stepShown(steps, ms);
      }, [STEPS, clock, lead, leadKing.toString()]);
      frames.push(await capture(`${((i + 1) * FRAME_MS / 1000).toFixed(1)} s`));
    }
    return frames;
  };
  const tell = async () => {
    const s = await stateOf(page);
    return `${s.enemies} enemies, ${s.soldiers} soldiers, king ${s.king ? Math.round(s.king.hp) : 'down'}`;
  };

  // 1. The pack reaches the squad: the first two seconds of the clash.
  const before = await tell();
  const clash = await run(false);
  await sheet(browser, 'the clash', `a pack reaches the spearmen before the wall; every 100 ms of the battle, 2 s (${before} → ${await tell()})`, clash, 'battle-1-clash');

  // 2. The king joins in: he is led at the nearest enemy and strikes.
  for (let i = 0; i < 80; i += 1) {
    clock += FRAME_MS;
    const near = await page.evaluate(([steps, ms, fn]) => {
      new Function(`(${fn})(false)`)();
      window.__oplot.stepShown(steps, ms);
      const st = window.__oplot.state;
      const k = st.units.find((u) => u.id === 0);
      return k ? Math.min(...st.units.filter((u) => u.side === 'enemy').map((u) => Math.hypot(u.x - k.x, u.y - k.y)), 99) : 0;
    }, [STEPS, clock, leadKing.toString()]);
    if (near < 2) break;
  }
  onKing = true;
  const mid = await tell();
  const king = await run(true);
  await sheet(browser, 'the king joins in', `the king among the pack: blows, recoil, the fallen; every 100 ms, 2 s (${mid} → ${await tell()})`, king, 'battle-2-king');

  // One moment of it whole, as the player sees it.
  await page.screenshot({ path: `${SHOTS}/battle-4-moment.png` });

  // 3. The same fight a little later, the whole screen, every 200 ms: the line at the wall and the fallen lying.
  const wide = [];
  for (let i = 0; i < 10; i += 1) {
    for (let k = 0; k < 2; k += 1) {
      clock += FRAME_MS;
      await page.evaluate(([steps, ms, fn]) => { new Function(`(${fn})(false)`)(); window.__oplot.stepShown(steps, ms); }, [STEPS, clock, leadKing.toString()]);
    }
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const k = (await page.evaluate(() => window.__oplot.screenOfKing())) ?? { x: 460, y: 450 };
    const at = { x: Math.max(0, Math.min(VIEW.width - 720, Math.round(k.x - 360))), y: Math.max(0, Math.min(VIEW.height - 520, Math.round(k.y - 260))), width: 720, height: 520 };
    wide.push({ png: (await page.screenshot({ clip: at })).toString('base64'), label: `${((i + 1) * 0.2).toFixed(1)} s` });
  }
  await sheet(browser, 'the fight, wider', `every 200 ms, 2 s (${await tell()})`, wide, 'battle-3-wide', 360);

  // 4. The king walks away east: the fight he left is out of sight, and is marked at the edge; and
  // what happens there without him is said in a line.
  let away = false, news = null;
  // The spearmen are sent out to the gate alone: without the king and the bowmen they will not hold.
  await page.evaluate((m) => window.__oplot.game.battle.session.dispatch({ type: 'squadHold', squads: [m.infantry], x: m.post.x - 3.4, y: m.post.y }), made);
  for (let i = 0; i < 90 && !(away && news); i += 1) {
    clock += 500;
    const seen = await page.evaluate(([ms, post]) => {
      const o = window.__oplot;
      const st = o.state;
      const k = st.units.find((u) => u.id === 0);
      const send = (cmd) => o.game.battle.session.dispatch(cmd);
      // Round the castle by the south, then east.
      if (k) send(k.x >= 17 ? { type: 'move', x: 0, y: 0 } : k.x > 10 && k.x < 15.5 && k.y < 10.6 ? { type: 'move', x: 0.5, y: 0.87 } : { type: 'move', x: 1, y: 0 });
      o.stepShown(15, ms);
      const foes = st.units.filter((u) => u.side === 'enemy');
      const atPost = foes.some((u) => Math.hypot(u.x - post.x, u.y - post.y) < 4.5);
      const p = o.screenOfCell(post.x, post.y);
      return { kingX: k ? k.x : -1, out: atPost && (p.x < -40 || p.x > innerWidth), phase: st.phase, foes: foes.length };
    }, [clock, made.post]);
    if (seen.phase !== 'night') break;
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    if (!away && seen.out) {
      // A few shown steps more, so that blows have fallen out there.
      for (let k = 0; k < 4; k += 1) { clock += 200; await page.evaluate((ms) => window.__oplot.stepShown(6, ms), clock); }
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await page.screenshot({ path: `${SHOTS}/battle-5-away.png` });
      away = true;
    }
    if (!news && (await page.locator('[data-testid="news"]').count()) > 0) {
      news = await page.locator('[data-testid="news"]').textContent();
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/battle-6-news.png` });
    }
  }
  console.log(`  (away from the fight: ${away ? 'battle-5-away.png' : 'not reached'}; news: ${news ? `«${news}» battle-6-news.png` : 'none came'}; ${await tell()})`);

  // 5. As it is played: the clock runs again, the king is led every frame, and the page is recorded.
  await page.evaluate((fn) => {
    const o = window.__oplot;
    o.stepShown(0, null);
    o.game.battle.speed = 1;
    const lead = new Function(`return (${fn})`)();
    const t0 = performance.now();
    const go = () => { if (performance.now() - t0 < 9000) { lead(); requestAnimationFrame(go); } };
    requestAnimationFrame(go);
  }, leadKing.toString());
  await page.waitForTimeout(9000);
  console.log(`  (after the clip: ${await tell()})`);
  const video = page.video();
  await context.close();
  if (video) {
    await copyFile(await video.path(), `${SHOTS}/battle-clip.webm`);
    await rm(`${SHOTS}/.video`, { recursive: true, force: true });
    console.log(`  the clip: ${SHOTS}/battle-clip.webm (the whole run of the page; the fight as played is its last 9 s)`);
  }
  console.log(`  contact sheets: ${SHOTS}/battle-1-clash.png, battle-2-king.png, battle-3-wide.png; one moment whole: battle-4-moment.png`);
  await extras(browser, url);
}

/* ---------- more looks: the first night, the king alone, who looks where ---------- */

const twoFrames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** A battle on the first land on a page of its own, on day `day`, with `gold` more gold. */
async function fresh(browser, url, day, gold) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
  const page = await openPage(context, `battle day ${day}`);
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  await page.evaluate(([d, g]) => {
    const o = window.__oplot;
    if (g > 0) o.giveGold(g);
    if (d > 1) o.jumpToDay(d);
  }, [day, gold]);
  return { context, page };
}

/** The battle stands and the scene's clock is held; returns a stepper that makes `steps` shown steps and moves the clock with them. */
async function hold(page) {
  let clock = Math.ceil(await page.evaluate(() => { window.__oplot.game.battle.speed = 0; return performance.now(); }));
  return async (steps, before) => {
    clock += Math.round(steps * 1000 / 30);
    await page.evaluate(([n, ms, fn]) => {
      if (fn) new Function(`(${fn})(false)`)();
      window.__oplot.stepShown(n, ms);
    }, [steps, clock, before ? before.toString() : null]);
    await twoFrames(page);
  };
}

const clipRound = (p, w = CLIP.w, h = CLIP.h) => ({
  x: Math.max(0, Math.min(VIEW.width - w, Math.round(p.x - w / 2))), y: Math.max(0, Math.min(VIEW.height - h, Math.round(p.y - h / 2))), width: w, height: h,
});

async function extras(browser, url) {
  // 5. The first night from its first second, as a new player meets it: nothing built, the king where he stands. A picture a second.
  {
    const { context, page } = await fresh(browser, url, 1, 0);
    await page.waitForTimeout(800);
    const step = await hold(page);
    await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));
    const frames = [];
    for (let i = 0; i < 15; i += 1) {
      await step(i === 0 ? 3 : 30);
      const s = await stateOf(page);
      frames.push({ png: (await page.screenshot()).toString('base64'), label: `${i === 0 ? '0.1' : i} s · ${s.enemies} on the field` });
    }
    await sheet(browser, 'night 1 from its first second', 'nothing built, the king at the castle; the whole screen, a picture a second', frames, 'battle-7-night-1', 480);
    await context.close();
  }

  // 6. The king alone in a pack on night 2: no squad, no tower. Every 100 ms from the moment he reaches them.
  {
    const { context, page } = await fresh(browser, url, 2, 0);
    await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));
    await page.evaluate((fn) => {
      const o = window.__oplot;
      const lead = new Function(`return (${fn})`)();
      o.game.battle.runWith((st) => {
        const k = st.units.find((u) => u.id === 0);
        if (!k || st.phase !== 'night') return null;
        const near = Math.min(99, ...st.units.filter((u) => u.side === 'enemy').map((u) => Math.hypot(u.x - k.x, u.y - k.y)));
        if (near < 2.2) return null;
        lead(false);
        return [];
      }, 4000);
    }, leadKing.toString());
    await page.waitForTimeout(2500);
    const step = await hold(page);
    const before = await stateOf(page);
    const frames = [];
    for (let i = 0; i < 30; i += 1) {
      await step(STEPS, leadKing);
      const at = (await page.evaluate(() => window.__oplot.screenOfKing())) ?? { x: 720, y: 450 };
      frames.push({ png: (await page.screenshot({ clip: clipRound(at) })).toString('base64'), label: `${((i + 1) / 10).toFixed(1)} s` });
    }
    const after = await stateOf(page);
    await sheet(browser, 'the king alone in a pack, night 2', `no squad, no tower, no rush: every 100 ms, 3 s (${before.enemies} enemies, king ${before.king ? Math.round(before.king.hp) : 'down'} → ${after.enemies} enemies, king ${after.king ? Math.round(after.king.hp) : 'down'})`, frames, 'battle-8-king-alone');
    await context.close();
  }

  // 7. Who looks where: bowmen behind each wall shoot outwards, to the left in the west and to the right in the east;
  // the enemies strike the west wall from its left and the east wall from its right.
  {
    const { context, page } = await fresh(browser, url, 4, 900);
    const made = await page.evaluate(() => {
      const o = window.__oplot;
      const d = (cmd) => o.game.battle.session.dispatch(cmd).ok;
      const land = o.game.battle.world.land;
      const out = {};
      for (const gateId of ['west', 'east']) {
        const lane = land.lanes.find((l) => l.gateId === gateId);
        const wall = land.spots.find((s) => s.id === lane.wallSpotId);
        const mid = { x: wall.x + (wall.w ?? 1) / 2, y: wall.y + (wall.h ?? 1) / 2 };
        const archers = land.spots.filter((s) => s.kind === 'archers').sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
        const inward = Math.sign(land.castle.x + land.castle.w / 2 - mid.x);
        out[gateId] = {
          ok: [d({ type: 'build', spotId: wall.id, variantId: 'wall' }), d({ type: 'build', spotId: archers.id, variantId: 'bowmen' }),
            d({ type: 'squadHold', squads: [archers.id], x: mid.x + inward * 1.6, y: mid.y - 1.2 })],
          wall: wall.id, mid, archers: archers.id,
        };
      }
      o.setInvulnerable(true);
      return out;
    });
    console.log(`  (who looks where: ${JSON.stringify(made)})`);
    await page.evaluate(() => {
      const o = window.__oplot;
      let n = 0;
      o.game.battle.runWith(() => ((n += 1) <= 240 ? [] : null), 300);
      o.game.battle.session.dispatch({ type: 'startNight' });
    });
    for (const gateId of ['east', 'west']) {
      const side = made[gateId];
      const reached = await page.evaluate((wall) => window.__oplot.runUntil((st) => st.phase !== 'night'
        || st.units.some((u) => u.side === 'enemy' && u.attacking && u.enemy?.targetSpot === wall), 3000), side.wall);
      // The camera is brought to the wall: by night it keeps to the king, so the picture is taken with the whole land in sight.
      await page.evaluate(() => window.__oplot.game.battle.scene.camera.overview());
      await page.waitForTimeout(2500);
      const step = await hold(page);
      const frames = [];
      for (let i = 0; i < 15; i += 1) {
        await step(6);
        const at = await page.evaluate((m) => window.__oplot.screenOfCell(m.x, m.y), side.mid);
        frames.push({ png: (await page.screenshot({ clip: clipRound(at, 420, 300) })).toString('base64'), label: `${((i + 1) * 0.2).toFixed(1)} s` });
      }
      const facing = await page.evaluate((m) => {
        const o = window.__oplot;
        const scene = o.game.battle.scene;
        const rows = [];
        for (const u of o.state.units) {
          if (Math.hypot(u.x - m.x, u.y - m.y) > 5 || !u.attacking) continue;
          const fig = scene.units?.get(u.id);
          if (fig) rows.push(`${u.kind}@${u.x.toFixed(1)}:${fig.left ? 'left' : 'right'}`);
        }
        return rows;
      }, side.mid);
      console.log(`  (${gateId}: after ${reached} steps; attacking and looking: ${facing.join(', ') || 'nobody'})`);
      await sheet(browser, `who looks where, the ${gateId} wall`, `bowmen behind the wall shoot out at the enemy, the enemy strikes the wall from outside; every 200 ms, 3 s (whole land in sight, enlarged)`, frames, `battle-9-facing-${gateId}`, 420);
      await page.evaluate(() => { window.__oplot.stepShown(0, null); window.__oplot.game.battle.speed = 1; });
    }
    await context.close();
  }
  // 8. A mixed group — two squads of blades, two of shooters — ordered together to the east road, meeting a
  // wave there: the rows (blades in front, shooters behind), the flags of the posts, and whether anybody stands idle.
  {
    const { context, page } = await fresh(browser, url, 5, 900);
    const made = await page.evaluate(() => {
      const o = window.__oplot;
      const b = o.game.battle;
      const land = b.world.land;
      const d = (cmd) => b.session.dispatch(cmd).ok;
      const want = { infantry: ['spearmen', 'shieldbearers'], archers: ['bowmen', 'crossbowmen'] };
      const built = [];
      for (const [kind, variants] of Object.entries(want)) {
        land.spots.filter((sp) => sp.kind === kind).slice(0, 2).forEach((sp, i) => { if (d({ type: 'build', spotId: sp.id, variantId: variants[i] })) built.push(sp.id); });
      }
      // A point of the east road, between the castle and the gate.
      const lane = land.lanes.find((l) => l.gateId === 'east');
      const gate = land.gates.find((g) => g.id === 'east');
      const cx = land.castle.x + land.castle.w;
      const pts = lane.points ?? b.world.lanes.get('east').def.points;
      const at = { x: cx + (gate.x - cx) * 0.55, y: pts[0].y };
      const ok = d({ type: 'squadHold', squads: built, x: at.x, y: at.y });
      b.setSelection(built);
      return { built, at, ok, posts: built.map((id) => ({ id, x: +o.state.squads[id].post.x.toFixed(1), y: +o.state.squads[id].post.y.toFixed(1) })) };
    });
    console.log(`  (the group: ${JSON.stringify(made)})`);
    // They walk there by day; then the night, up to the moment the wave of the east road is near them.
    await page.evaluate((at) => {
      const o = window.__oplot;
      o.game.battle.runWith((st) => (st.tick > 0 && st.units.filter((u) => u.soldier).every((u) => Math.hypot(u.x - at.x, u.y - at.y) < 4.5) ? null : []), 1500);
      o.game.battle.session.dispatch({ type: 'startNight' });
      o.game.battle.runWith((st) => (st.phase !== 'night' || st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - at.x, u.y - at.y) < 4) ? null : []), 6000);
    }, made.at);
    await page.evaluate((ids) => window.__oplot.game.battle.setSelection(ids), made.built);
    await page.evaluate((at) => {
      const cam = window.__oplot.game.battle.scene.camera;
      const p = cam.worldToScreen(at.x + 1, at.y);
      cam.pan(720 - p.x, 450 - p.y);
    }, made.at);
    await page.waitForTimeout(2500);
    const step = await hold(page);
    const frames = [];
    const idle = [];
    // Four seconds of the fight, a picture every 200 ms; then every 2 s more, until they are back at their posts.
    for (let i = 0; i < 25; i += 1) {
      await step(i < 20 ? 6 : 60);
      const at = await page.evaluate((p) => window.__oplot.screenOfCell(p.x + 1, p.y), made.at);
      frames.push({ png: (await page.screenshot({ clip: clipRound(at, 620, 420) })).toString('base64'), label: `${(i < 20 ? (i + 1) / 5 : 4 + (i - 19) * 2).toFixed(1)} s` });
      // Who has an enemy within three cells and does nothing: neither strikes (or shoots) nor has moved since the last picture.
      idle.push(await page.evaluate(() => {
        const o = window.__oplot, st = o.state;
        const was = window.__was ?? new Map();
        const foes = st.units.filter((u) => u.side === 'enemy' && u.hp > 0);
        const n = st.units.filter((u) => u.soldier && u.hp > 0 && !u.attacking && foes.some((f) => Math.hypot(f.x - u.x, f.y - u.y) < 3)
          && was.has(u.id) && Math.hypot(was.get(u.id).x - u.x, was.get(u.id).y - u.y) < 0.01).length;
        window.__was = new Map(st.units.map((u) => [u.id, { x: u.x, y: u.y }]));
        return n;
      }));
    }
    // Where each squad stands at the end, against its post: the middle of its men.
    const ends = await page.evaluate((ids) => ids.map((id) => {
      const st = window.__oplot.state;
      const men = st.units.filter((u) => u.soldier && u.soldier.squad === id && u.hp > 0);
      const post = st.squads[id].post;
      const mid = men.length ? { x: men.reduce((n, u) => n + u.x, 0) / men.length, y: men.reduce((n, u) => n + u.y, 0) / men.length } : null;
      return `${id} post ${post.x.toFixed(1)},${post.y.toFixed(1)} men ${men.length}${mid ? ` at ${mid.x.toFixed(1)},${mid.y.toFixed(1)}` : ''}`;
    }), made.built);
    console.log(`  (at the end: ${ends.join('; ')})`);
    const s = await stateOf(page);
    console.log(`  (soldiers standing idle with an enemy within 3 cells, by moment: ${idle.join(' ')}; ${s.enemies} enemies, ${s.soldiers} soldiers at the end)`);
    await sheet(browser, 'a mixed group on the east road meets a wave', `two squads of blades and two of shooters ordered together to one point: rows, flags at the posts; every 200 ms for 4 s, then every 2 s as they go back to their posts (idle by moment: ${idle.join(' ')})`, frames, 'battle-10-rows', 620);
    await page.evaluate(() => { window.__oplot.stepShown(0, null); window.__oplot.game.battle.speed = 1; });
    await context.close();
  }
  console.log(`  more sheets: ${SHOTS}/battle-7-night-1.png, battle-8-king-alone.png, battle-9-facing-east.png, battle-9-facing-west.png, battle-10-rows.png`);
}

/**
 * The roles of the squads, asked for by name (`sh e2e/docker.sh roles`): spearmen by the west mine
 * meet the hounds of night 4 — the dash, the stun and the slowing, as contact sheets.
 */
export async function roles(browser, url) {
  console.log('\nthe spearmen meet the hounds by the west mine');
  const { context, page } = await fresh(browser, url, 4, 300);
  const made = await page.evaluate(() => {
    const o = window.__oplot;
    const b = o.game.battle;
    const land = b.world.land;
    const spot = land.spots.find((sp) => sp.kind === 'infantry');
    const mine = land.spots.find((sp) => sp.kind === 'mine' && sp.x < land.width / 2);
    const lane = b.world.lanes.get('west').def.points;
    const at = { x: mine.x + 2.5, y: lane[0].y };
    const built = b.session.dispatch({ type: 'build', spotId: spot.id, variantId: 'spearmen' }).ok;
    const held = b.session.dispatch({ type: 'squadHold', squads: [spot.id], x: at.x, y: at.y }).ok;
    return { built, held, at, spot: spot.id };
  });
  check(made.built && made.held, `spearmen are built and sent to the west road by the mine (${JSON.stringify(made.at)})`);
  await page.evaluate((at) => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    o.game.battle.runWith((st) => (st.tick > 0 && st.units.filter((u) => u.soldier).every((u) => Math.hypot(u.x - at.x, u.y - at.y) < 3) ? null : []), 1500);
    o.game.battle.session.dispatch({ type: 'startNight' });
    // Up to the moment a hound is near enough for a dash to begin soon.
    o.game.battle.runWith((st) => (st.phase !== 'night' || st.units.some((u) => u.kind === 'hound' && u.hp > 0 && Math.hypot(u.x - at.x, u.y - at.y) < 6.5) ? null : []), 6000);
    const cam = o.game.battle.scene.camera;
    const p = cam.worldToScreen(at.x, at.y);
    cam.pan(720 - p.x, 450 - p.y);
  }, made.at);
  await page.waitForTimeout(2500);
  const step = await hold(page);
  const read = () => page.evaluate(() => {
    const st = window.__oplot.state;
    const of = (kind) => st.units.filter((u) => u.hp > 0).reduce((n, u) => n + (u.effects.some((e) => e.kind === kind) ? 1 : 0), 0);
    return { charge: of('charge'), stun: of('stun'), slow: of('slow'), men: st.units.filter((u) => u.soldier && u.hp > 0).map((u) => ({ id: u.id, x: u.x, y: u.y })) };
  });
  const frames = [];
  let seen = { charge: 0, stun: 0, slow: 0 };
  let was = (await read()).men;
  let farthest = 0;
  // Four seconds, a picture every two steps (67 ms): the dash is a third of a second long at most.
  for (let i = 0; i < 60; i += 1) {
    await step(2);
    const now = await read();
    for (const k of ['charge', 'stun', 'slow']) seen[k] = Math.max(seen[k], now[k]);
    for (const m of now.men) {
      const b = was.find((w) => w.id === m.id);
      if (b) farthest = Math.max(farthest, Math.hypot(m.x - b.x, m.y - b.y));
    }
    was = now.men;
    // The sheet holds the moments something of the roles is on the field, up to twenty of them.
    if ((now.charge > 0 || now.stun > 0 || now.slow > 0) && frames.length < 20) {
      const at = await page.evaluate((p) => window.__oplot.screenOfCell(p.x - 1, p.y), made.at);
      frames.push({ png: (await page.screenshot({ clip: clipRound(at, 520, 340) })).toString('base64'), label: `${((i + 1) / 15).toFixed(2)} s · dash ${now.charge} stun ${now.stun} slow ${now.slow}` });
    }
  }
  check(seen.charge > 0 && seen.stun > 0 && seen.slow > 0, `the spearmen dash, stun and slow (at most at once: ${seen.charge} dashing, ${seen.stun} stunned, ${seen.slow} slowed)`);
  // Two steps of a dash at five cells a second are a third of a cell; nobody jumps.
  check(farthest < 0.6, `nobody moves more than ${farthest.toFixed(2)} cells in two steps: the dash is a run, not a jump (×2 shows the same steps twice as fast: ${(farthest * 64 / 2).toFixed(0)} points a frame at most)`);
  await sheet(browser, 'spearmen and hounds by the west mine', 'night 4: the dash (pale streaks), the stunned (stars), the slowed (blue chevrons); every 67 ms while any of it is on the field', frames, 'battle-11-roles', 520);
  await page.evaluate(() => { window.__oplot.stepShown(0, null); window.__oplot.game.battle.speed = 1; });
  await context.close();
  console.log(`  the sheet: ${SHOTS}/battle-11-roles.png`);
}
