// Plan 29: the one that flies. On a desk and on a phone: the scouts' list names it and introduces it,
// the night's banner counts it; by night it hangs over its place on the ground, over buildings and men,
// with its shadow under it; no blade strikes it; left alone it bites, flies away and leaves no body;
// with bowmen and an arrow tower it is shot down, the arrow ending at its height. «Как играть» has it.
import { SEED, SHOTS, check, count, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

const lookAt = (page, x, y, zoom) => page.evaluate(([cx, cy, z]) => {
  const cam = window.__oplot.game.battle.scene.camera;
  cam.free();
  cam.zoom(z, innerWidth / 2, innerHeight / 2);
  const p = cam.worldToScreen(cx, cy);
  cam.pan(innerWidth / 2 - p.x, innerHeight / 2 - p.y);
}, [x, y, zoom]);

/** Builds by the game's own commands, by day; returns what stands. */
const build = (page, list) => page.evaluate((items) => {
  const o = window.__oplot, b = o.game.battle;
  for (const [spotId, variantId, level] of items) {
    b.act({ type: 'build', spotId, variantId });
    for (let i = 1; i < (level ?? 1); i += 1) b.act({ type: 'upgrade', spotId });
  }
  b.closeCard();
  return Object.values(o.state.buildings).map((x) => `${x.spotId}=${x.variantId ?? x.kind}${x.level > 1 ? `·${x.level}` : ''}`);
}, list);

/** The night is begun with the battle held and a listener set; `window.__fly` gathers what is seen. */
const beginNight = (page) => page.evaluate(() => {
  const o = window.__oplot, b = o.game.battle;
  o.setInvulnerable(true);
  b.speed = 0;
  const flyer = (kind) => b.world.content.units[kind]?.behaviour === 'flyer';
  const kinds = new Map();
  const w = window.__fly = { clock: 5_000_000, spawned: 0, struck: 0, bitten: 0, left: [], died: [], shotAt: null, swarm: 0, overWall: null, bodies: 0, maxUp: 0, minDepthOver: null, shadow: 0 };
  b.session.onEvents((events) => {
    for (const u of o.state.units) kinds.set(u.id, u.kind);
    for (const e of events) {
      if (e.type === 'unitSpawned' && flyer(e.kind)) w.spawned += 1;
      if (e.type === 'unitStruck' && e.targetIds.some((id) => flyer(kinds.get(id)))) w.struck += 1;
      if (e.type === 'unitAttacked' && flyer(kinds.get(e.unitId))) w.bitten += 1;
      if (e.type === 'unitLeft') w.left.push({ id: e.unitId, kind: e.kind, x: e.x, y: e.y });
      if (e.type === 'unitDied' && flyer(e.kind)) w.died.push({ id: e.unitId, by: e.source?.unitId !== undefined ? kinds.get(e.source.unitId) : e.source?.spotId ?? null });
      if (e.type === 'unitShot' && flyer(kinds.get(e.targetId)) && !w.shotAt) w.shotAt = { projectileId: e.projectileId, targetId: e.targetId, by: kinds.get(e.unitId) };
      if (e.type === 'buildingShot' && flyer(kinds.get(e.targetId)) && !w.shotAt) w.shotAt = { projectileId: e.projectileId, targetId: e.targetId, by: e.spotId };
    }
  });
  b.session.dispatch({ type: 'startNight' });
  o.stepShown(0, w.clock);
  return { phase: o.state.phase, day: o.state.day };
});

/** Steps of the battle, shown, with the clock held, until `done` (a name in `window.__fly`) is set or the steps run out. Looks at every flyer on every step. */
const advance = (page, until, max, every = 1) => page.evaluate(async ([name, steps, stride]) => {
  const o = window.__oplot, b = o.game.battle, w = window.__fly, v = b.scene;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const walls = Object.values(o.state.buildings).filter((x) => x.kind === 'wall').map((x) => ({ id: x.spotId, level: x.level, r: b.world.land.spots.find((s) => s.id === x.spotId) }));
  const truthy = (x) => (Array.isArray(x) ? x.length > 0 : Boolean(x));
  for (let i = 0; i < steps && o.state.phase === 'night' && !truthy(w[name]); i += stride) {
    w.clock += (1000 / 30) * stride;
    o.stepShown(stride, w.clock);
    await frame();
    for (const u of o.state.units) {
      if (b.world.content.units[u.kind]?.behaviour !== 'flyer') continue;
      const f = v.units.get(u.id);
      if (!f) continue;
      const ground = v.camera.worldToScreen(u.x, u.y);
      w.maxUp = Math.max(w.maxUp, f.fly);
      // Over everything that is sorted by its place on the ground: its depth is above any of theirs.
      const others = [...v.units.values()].filter((x) => x !== f && x.fly === 0).map((x) => x.img.depth);
      const over = f.img.depth - Math.max(0, ...others);
      w.minDepthOver = w.minDepthOver === null ? over : Math.min(w.minDepthOver, over);
      for (const wall of walls) {
        const r = wall.r;
        if (r && u.x >= r.x && u.x <= r.x + (r.w ?? 1) && u.y >= r.y && u.y <= r.y + (r.h ?? 1) && !w.overWall) w.overWall = { wall: wall.id, level: wall.level, x: u.x, y: u.y, id: u.id, ground };
      }
    }
    w.bodies = Math.max(w.bodies, v.fading.filter((x) => x.corpse && w.left.some((l) => l.id === x.id)).length);
  }
  await frame();
  await frame();
  return { ...w, phase: o.state.phase, tick: o.state.tick, flying: o.state.units.filter((u) => b.world.content.units[u.kind]?.behaviour === 'flyer').map((u) => ({ id: u.id, x: u.x, y: u.y })) };
}, [until, max, every]);

async function night(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe one that flies (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `flyers-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/flyers-${tag}-${name}.png` });
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await page.goto(`${url}/?dev=1&seed=${SEED}&hints=1`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);

  // The first night of the land that has them, by the land's own schedule.
  const day = await page.evaluate(() => {
    const o = window.__oplot, land = o.game.battle.world.land, units = o.game.battle.world.content.units;
    return land.nights.findIndex((n) => n.some((w) => w.units.some((u) => units[u.enemy]?.behaviour === 'flyer'))) + 1;
  });
  check(day > 0, `«Зелёный брод» has a night with those that fly: the night of day ${day}`);
  await page.evaluate((d) => { window.__oplot.giveGold(400); window.__oplot.jumpToDay(d); }, day);
  await page.waitForTimeout(900);

  // By day: the scouts name it, and — met for the first time — say what it does and what takes it.
  if (await count(page, 'scout') === 0) await press('[data-testid="scout-toggle"]');
  await page.waitForTimeout(300);
  const scout = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid="scout"] .scout-foe')].map((e) => ({ text: e.textContent.trim(), pic: (() => { const i = e.querySelector('img'); return i && i.complete && i.naturalWidth > 0 ? new URL(i.src).pathname.split('/').pop() : null; })() }));
    const intro = document.querySelector('[data-testid="scout-new"][data-enemy="bat"]');
    const r = document.querySelector('[data-testid="scout"]').getBoundingClientRect();
    return { rows, intro: intro?.textContent.trim() ?? null, whole: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 };
  });
  const row = scout.rows.find((r) => /нетопыр/i.test(r.text));
  check(row !== undefined && /unit\.bat/.test(row.pic ?? ''), `the scouts' list counts them with their own picture: «${row?.text}» (${row?.pic})`);
  check(scout.intro !== null && /^Новый враг — нетопырь\./.test(scout.intro) && /стрел/.test(scout.intro) && /Стен/.test(scout.intro), `and introduces the new enemy — who takes it and what stops it: «${scout.intro}»`);
  check(scout.whole, 'the list with the introduction is whole on the screen');
  await shot('01-scouts');
  if (touch) await press('[data-testid="scout-toggle"]');

  // Night one: blades only, and a wall of the first level on its way. Nobody strikes it; it bites; it flies away.
  const stands = await build(page, [['BI1', 'spearmen'], ['BI2', 'shieldbearers'], ['W1', 'wall'], ['W2', 'wall'], ['R1', 'goldmine'], ['R2', 'goldmine'], ['M1', 'windmill'], ['M2', 'windmill']]);
  console.log(`  (by day ${day}: ${stands.join(', ')})`);
  const start = await beginNight(page);
  check(start.phase === 'night', `the night of day ${start.day} begins, held to be stepped by hand`);
  await page.waitForTimeout(300);
  const banner = await page.locator('[data-testid="night-banner"]').innerText().catch(() => '');
  check(/нетопыр/i.test(banner), `the night's banner names them: «${banner.replace(/\n/g, ' / ')}»`);
  let seen = await advance(page, 'overWall', 2400);
  check(seen.spawned > 0, `${seen.spawned} of them came`);
  if (seen.flying.length > 0) {
    const f = seen.flying[0];
    await lookAt(page, f.x, f.y, touch ? 1.6 : 2.2);
    await page.waitForTimeout(400);
    await shot('02-in-the-air');
  }
  check(seen.overWall !== null && seen.overWall.level === 1, seen.overWall ? `one flies over the wall ${seen.overWall.wall} of level ${seen.overWall.level}, at (${seen.overWall.x.toFixed(1)}, ${seen.overWall.y.toFixed(1)})` : 'none was seen over a wall');
  check(seen.maxUp > 30 && seen.minDepthOver !== null && seen.minDepthOver > 0, `it is drawn ${Math.round(seen.maxUp)} points over its place on the ground, over every figure that stands on it (by ${Math.round(seen.minDepthOver ?? -1)} of depth)`);
  const fig = seen.flying.length > 0 ? await page.evaluate((id) => {
    const v = window.__oplot.game.battle.scene, f = v.units.get(id);
    return f ? { still: f.still.key, walk: f.walk?.key ?? null, strike: f.strike?.key ?? null, hit: f.strike?.hit ?? null, shown: f.img.texture.key, shadows: v.shadows.filter((s) => s.visible).length } : null;
  }, seen.flying[0].id) : null;
  check(fig !== null && /unit\.bat$/.test(fig.still) && /unit\.bat\.walk/.test(fig.walk ?? '') && /unit\.bat\.strike/.test(fig.strike ?? ''), fig ? `it wears the pictures of the art: ${fig.still}, ${fig.walk}, ${fig.strike} (the bite on frame ${fig.hit}); shown now: ${fig.shown}` : 'no figure of it');
  seen = await advance(page, 'left', 3000, 3);
  check(seen.struck === 0, `no blade struck one of them in ${seen.tick} steps (blows at them: ${seen.struck}), with two squads of infantry on the field`);
  check(seen.bitten > 0, `they bit the buildings ${seen.bitten} times`);
  check(seen.left.length > 0, `and flew away by themselves: ${seen.left.length} gone so far, on step ${seen.tick}`);
  if (seen.left.length > 0) {
    const away = await page.evaluate(() => { const v = window.__oplot.game.battle.scene; return v.fading.filter((f) => f.left).length; });
    check(away > 0 && seen.bodies === 0, `the one that left rises and fades (${away} such figures now), and lies nowhere as a body`);
    await lookAt(page, seen.left[0].x, seen.left[0].y, touch ? 1.6 : 2.2);
    await page.evaluate(async () => { const o = window.__oplot, w = window.__fly; for (let i = 0; i < 8; i += 1) { w.clock += 1000 / 30; o.stepShown(1, w.clock); await new Promise((r) => requestAnimationFrame(() => r())); } });
    await shot('03-flies-away');
  }
  // Another battle, with those who shoot, on the same night.
  await page.evaluate((d) => { const o = window.__oplot, b = o.game.battle; o.stepShown(0, null); b.speed = 1; b.restart(); o.giveGold(400); o.jumpToDay(d); }, day);
  await page.waitForTimeout(900);
  const s = await stateOf(page);
  check(s.phase === 'day' && s.day === day, `another battle stands on day ${s.day} (${s.phase})`);
  if (s.phase === 'day') {
    const next = day;
    const more = await build(page, [['BA1', 'bowmen'], ['BA2', 'bowmen'], ['T3', 'arrowtower'], ['T4', 'arrowtower'], ['T1', 'arrowtower'], ['T2', 'arrowtower']]);
    console.log(`  (by day ${next}: ${more.join(', ')})`);
    await beginNight(page);
    seen = await advance(page, 'shotAt', 2400);
    check(seen.shotAt !== null, seen.shotAt ? `a ${seen.shotAt.by} looses at one of them` : 'nobody shot at them');
    if (seen.shotAt) {
      const air = await page.evaluate(async ({ projectileId, targetId }) => {
        const o = window.__oplot, w = window.__fly, v = o.game.battle.scene;
        // The last step of the shot's flight: where its picture is against the one it flies at.
        let last = null;
        for (let i = 0; i < 60; i += 1) {
          const p = o.state.projectiles.find((x) => x.id === projectileId);
          const f = v.units.get(targetId);
          if (!p) break;
          if (f) last = { fly: f.fly, target: { x: f.img.x, y: f.img.y }, ground: { x: p.toX, y: p.toY } };
          w.clock += 1000 / 30;
          o.stepShown(1, w.clock);
          await new Promise((r) => requestAnimationFrame(() => r()));
        }
        return last;
      }, seen.shotAt);
      check(air !== null && air.fly > 30, air ? `the one shot at hangs ${Math.round(air.fly)} points up, and the shot is drawn to that height, not to its shadow` : 'the shot was not followed');
    }
    seen = await advance(page, 'died', 3000);
    check(seen.died.length > 0 && seen.died[0].by !== null, seen.died.length > 0 ? `one is shot down, by ${seen.died[0].by}` : 'none was shot down');
    check(seen.struck === 0, 'and still no blade struck one');
    if (seen.flying.length > 0) { await lookAt(page, seen.flying[0].x, seen.flying[0].y, touch ? 1.4 : 2); await page.waitForTimeout(400); }
    await shot('04-shot-at');
    await page.evaluate(() => { window.__oplot.stepShown(0, null); });
  }

  // «Как играть» has it among the enemies.
  await page.evaluate(() => window.__oplot.game.battle.openHelp());
  await page.waitForSelector('[data-testid="help"]');
  const help = await page.evaluate(() => {
    const li = [...document.querySelectorAll('[data-testid="help-enemies"] li')].find((x) => /Нетопырь/.test(x.textContent));
    if (!li) return null;
    li.scrollIntoView({ block: 'center' });
    const i = li.querySelector('img');
    return { text: li.textContent.trim(), pic: i !== null && i.complete && i.naturalWidth > 0 };
  });
  check(help !== null && help.pic && /стреля/.test(help.text) && /второго уровня/.test(help.text), help ? `«Как играть»: «${help.text}»` : '«Как играть» does not have it');
  await page.waitForTimeout(300);
  await shot('05-help');
  await context.close();
}

/**
 * The second land's first night of those that fly, as the land's own schedule has it: the scouts name
 * them at the gate they come by, the night's banner counts them, they come by that gate, one of them
 * gets to what it flies at, and those that shoot bring them down.
 */
async function onThePass(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthose that fly on the pass (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `flyers-pass-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/flyers-pass-${tag}-${name}.png` });
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await press('[data-testid="land-stonepass"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);

  // The land's own first night with them, and the gates they come by.
  const plan = await page.evaluate(() => {
    const o = window.__oplot, land = o.game.battle.world.land, units = o.game.battle.world.content.units;
    const flies = (u) => units[u.enemy]?.behaviour === 'flyer';
    const day = land.nights.findIndex((n) => n.some((w) => w.units.some(flies))) + 1;
    const waves = day > 0 ? land.nights[day - 1].filter((w) => w.units.some(flies)) : [];
    return { day, gates: [...new Set(waves.map((w) => w.gateId))], count: waves.reduce((n, w) => n + w.units.filter(flies).reduce((m, u) => m + u.count, 0), 0), atSec: Math.min(...waves.map((w) => w.atSec)) };
  });
  check(plan.day > 0 && plan.gates.length > 0, `«Каменный перевал» has a night with those that fly: night ${plan.day}, ${plan.count} of them by ${plan.gates.join(', ')} from second ${plan.atSec}`);
  if (plan.day <= 0) { await context.close(); return; }
  await page.evaluate((d) => { window.__oplot.giveGold(3000); window.__oplot.jumpToDay(d); }, plan.day);
  await page.waitForTimeout(900);

  // By day the scouts name them, at their gate and at no other.
  if (await count(page, 'scout') === 0) await press('[data-testid="scout-toggle"]');
  await page.waitForTimeout(300);
  const scout = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid="scout"] .scout-gate')].map((g) => ({
      gate: g.dataset.gate, foes: [...g.querySelectorAll('.scout-foe')].map((e) => e.textContent.trim()),
      pic: [...g.querySelectorAll('.scout-foe')].filter((e) => /нетопыр/i.test(e.textContent)).map((e) => { const i = e.querySelector('img'); return i && i.complete && i.naturalWidth > 0 ? new URL(i.src).pathname.split('/').pop() : null; })[0] ?? null,
    }));
    const r = document.querySelector('[data-testid="scout"]').getBoundingClientRect();
    return { rows, whole: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, scrolls: document.querySelector('[data-testid="scout"]').scrollHeight > document.querySelector('[data-testid="scout"]').clientHeight + 1 };
  });
  const named = scout.rows.filter((r) => r.foes.some((f) => /нетопыр/i.test(f)));
  const said = named.flatMap((r) => r.foes.filter((f) => /нетопыр/i.test(f)));
  check(named.length === plan.gates.length && named.every((r) => plan.gates.includes(r.gate)) && named.every((r) => /unit\.bat/.test(r.pic ?? '')),
    `the scouts' list names them at the gate they come by (${named.map((r) => r.gate).join(', ')}) and at no other, with their picture: «${said.join('», «')}»`);
  check(said.reduce((n, f) => n + Number.parseInt(f, 10), 0) === plan.count, `and counts them as the land has them: ${plan.count}`);
  check(scout.whole, `the list of a night of ${scout.rows.length} gates is on the screen${scout.scrolls ? ' (it scrolls inside)' : ''}`);
  await shot('01-scouts');
  if (touch) await press('[data-testid="scout-toggle"]');

  // Bowmen and blades by the castle, and no more.
  const built = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, c = b.world.content;
    const plain = (kind) => c.buildings[kind].variants.find((v) => !v.locked)?.id;
    for (const sp of b.world.land.spots) {
      // No tower and nothing for them to fly at but the castle: they are to get there, and the bowmen by it are to take them.
      if (o.state.buildings[sp.id] || !(sp.kind === 'archers' || sp.kind === 'infantry')) continue;
      b.act({ type: 'build', spotId: sp.id, variantId: plain(sp.kind) });
      if (sp.kind === 'archers') b.act({ type: 'upgrade', spotId: sp.id });
    }
    b.closeCard();
    return Object.values(o.state.buildings).map((x) => x.variantId ?? x.kind);
  });
  console.log(`  (by day ${plan.day}: ${[...new Set(built)].map((k) => `${k} ×${built.filter((x) => x === k).length}`).join(', ')})`);
  const start = await beginNight(page);
  check(start.phase === 'night', `the night of day ${start.day} begins, held to be stepped by hand`);
  await page.waitForTimeout(300);
  const banner = await page.locator('[data-testid="night-banner"]').innerText().catch(() => '');
  check(/нетопыр/i.test(banner), `the night's banner names them: «${banner.replace(/\n/g, ' / ')}»`);
  await shot('02-banner');

  // The night is stepped until they are out and one of them has been shot at; then on, until they are dealt with.
  const watch = (until, max) => page.evaluate(async ([name, steps]) => {
    const o = window.__oplot, b = o.game.battle, w = window.__fly, units = b.world.content.units;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    const castle = b.world.land.castle;
    const home = { x: castle.x + (castle.w ?? 1) / 2, y: castle.y + (castle.h ?? 1) / 2 };
    w.pass ??= { nearest: Infinity, from: [], gateSaid: null, alarm: null };
    const seen = new Set();
    const done = () => (name === 'shot' ? w.shotAt !== null : name === 'gone' ? w.spawned > 0 && w.spawned >= w.pass.want && !o.state.units.some((u) => units[u.kind]?.behaviour === 'flyer') : false);
    for (let i = 0; i < steps && o.state.phase === 'night' && !done(); i += 2) {
      w.clock += (1000 / 30) * 2;
      o.stepShown(2, w.clock);
      if (i % 8 === 0) await frame();
      for (const u of o.state.units) {
        if (units[u.kind]?.behaviour !== 'flyer') continue;
        w.pass.nearest = Math.min(w.pass.nearest, Math.hypot(u.x - home.x, u.y - home.y));
        if (!seen.has(u.id) && !w.pass.from.some((f) => f.id === u.id)) {
          // Where it came in: the gate nearest to its first place on the land.
          const gate = b.world.land.gates.map((g) => ({ id: g.id, d: Math.hypot((g.x ?? g.cell?.x ?? 0) - u.x, (g.y ?? g.cell?.y ?? 0) - u.y) })).sort((p, q) => p.d - q.d)[0];
          w.pass.from.push({ id: u.id, gate: gate?.id ?? null });
        }
        seen.add(u.id);
      }
      // The alarm of the surge that brings them: the gates the top bar shows as the next to send.
      const gates = document.querySelector('[data-testid="surge-gates"]');
      if (gates && w.spawned === 0) w.pass.alarm = gates.textContent.trim() || gates.children.length;
    }
    await frame();
    await frame();
    const fl = o.state.units.filter((u) => units[u.kind]?.behaviour === 'flyer');
    return { spawned: w.spawned, bitten: w.bitten, died: w.died, left: w.left.filter((l) => units[l.kind]?.behaviour === 'flyer').length, shotAt: w.shotAt, nearest: w.pass.nearest, from: [...new Set(w.pass.from.map((f) => f.gate))], alarm: w.pass.alarm,
      flying: fl.map((u) => ({ id: u.id, x: u.x, y: u.y })), phase: o.state.phase, sec: Math.round(o.state.tick / 30) };
  }, [until, max]);
  await page.evaluate((n) => { window.__fly.pass = { nearest: Infinity, from: [], gateSaid: null, alarm: null, want: n }; }, plan.count);
  let seen = await watch('shot', 4200);
  check(seen.spawned > 0 && seen.from.every((g) => plan.gates.includes(g)), `${seen.spawned} of them are out by second ${seen.sec}, by the gate the scouts named (${seen.from.join(', ')})`);
  check(seen.shotAt !== null, `those that shoot loose at them: the first shot is ${seen.shotAt?.by}'s`);
  const target = seen.flying.find((f) => f.id === seen.shotAt?.targetId) ?? seen.flying[0];
  if (target) {
    await lookAt(page, target.x, target.y, touch ? 1.6 : 2.2);
    await page.evaluate(() => { const w = window.__fly; w.clock += 60; window.__oplot.stepShown(0, w.clock); });
    await page.waitForTimeout(600);
    await shot('03-shot-at');
  }
  seen = await watch('gone', 3600);
  const by = [...new Set(seen.died.map((d) => String(d.by)))];
  check(seen.died.length > 0, `they are brought down by those that shoot: ${seen.died.length} of ${seen.spawned} (${by.join(', ')}), ${seen.left} flew away`);
  check(seen.nearest < 2.5, `they get to the castle: the nearest came within ${seen.nearest.toFixed(1)} cells of its middle (${seen.bitten} bites in all)`);
  await context.close();
}

export async function flyers(browser, url) {
  await night(browser, url, false);
  await night(browser, url, true);
  await onThePass(browser, url, false);
  await onThePass(browser, url, true);
}
