// The chain of the serpentine, by name (`sh e2e/docker.sh chain`): tar that covers and slows and burns
// nobody, a catapult whose stones from its second level set the tarred alight, the fire running through
// a tarred pack; and those that fly, on their straight lines past all of it. What each spot is good
// for, what the cards say of this land's own numbers, the line of the scouts and of the morning the day
// before the first flyers. Every place, number and night is read from the game's data.
import { SHOTS, check, load, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
/** Enemies of the staged pack, and the gap between them along the road: wider than a stone's splash end to end, closer than the fire's leap. */
const PACK = 6, GAP = 0.75;

/** What the check keeps in the page: the pack held in its place, the frames made by hand, what was seen on the way. */
const install = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const cellOf = (id) => {
    const a = o.screenOfCell(0, 0), b = o.screenOfCell(1, 1), s = o.screenOfSpot(id);
    return { x: (s.x - a.x) / (b.x - a.x), y: (s.y - a.y) / (b.y - a.y) };
  };
  /** Points of a road, a quarter of a cell apart. */
  const along = (pts) => {
    const out = [];
    for (let i = 0; i + 1 < pts.length; i += 1) {
      const p = pts[i], q = pts[i + 1], len = Math.hypot(q.x - p.x, q.y - p.y);
      for (let d = 0; d < len; d += 0.25) out.push({ x: p.x + (q.x - p.x) * d / len, y: p.y + (q.y - p.y) * d / len });
    }
    return out;
  };
  const c = {
    cellOf, along, pack: [], at: [], cat: null,
    /** The forms of the two towers on this land, from the content. */
    forms() {
      const vs = o.game.battle.world.content.buildings.tower.variants;
      const tar = vs.find((v) => v.id === 'tartower').aura, cat = vs.find((v) => v.id === 'catapult').attack;
      return { tar: { ...tar, ...(tar.march ?? {}) }, cat: { ...cat, ...(cat.march ?? {}) }, wide: { tar, cat } };
    },
    /** A stretch of the road for the pack: `PACK` places `gap` apart, the middle one given. */
    stretch(road, mid, n, gap) {
      const pts = along(road);
      let k = 0;
      for (let i = 1; i < pts.length; i += 1) if (Math.hypot(pts[i].x - mid.x, pts[i].y - mid.y) < Math.hypot(pts[k].x - mid.x, pts[k].y - mid.y)) k = i;
      const step = Math.round(gap / 0.25), first = k - Math.floor(n / 2) * step;
      const out = [];
      for (let i = 0; i < n; i += 1) { const p = pts[first + i * step]; if (p) out.push(p); }
      return out;
    },
    /** The first enemies alive that walk become the pack, set on the places given; whoever else comes falls at once. */
    hold(places) {
      const st = o.state, defs = o.game.battle.world.content.units;
      for (const d of Object.values(defs)) if (d.side === 'enemy' && d.attack) d.attack.damage = 0;
      if (c.pack.length === 0) c.pack = st.units.filter((u) => u.side === 'enemy' && u.hp > 0 && defs[u.kind]?.behaviour !== 'flyer').slice(0, places.length).map((u) => u.id);
      c.at = places;
      c.keep();
      return c.pack.length;
    },
    keep() {
      for (const u of o.state.units) {
        if (u.side !== 'enemy' || u.hp <= 0) continue;
        const i = c.pack.indexOf(u.id);
        if (i < 0) { u.hp = 0; continue; }
        u.hp = u.maxHp = 1e7; u.damage = 0; u.speed = 0.0001; u.x = c.at[i].x; u.y = c.at[i].y;
      }
    },
    /** Frames of the battle's own, a step each, on a clock the check holds, until `until` says so; what was seen on the way. */
    step(n, src) {
      const b = o.game.battle, v = b.scene, done = new Function('t', 's', 'seen', `return (${src})(t, s, seen)`);
      window.__clock ??= 7_000_000;
      const seen = { steps: 0, ok: false, stones: 0, fireStones: 0, flames: 0, runs: 0, fiery: 0, globs: 0, splashes: 0, puddles: 0, burnt: 0 };
      const flying = new Set(o.state.projectiles.filter((p) => p.source?.spotId === c.cat).map((p) => p.id));
      b.speed = 1;
      for (; seen.steps < n && !seen.ok; seen.steps += 1) {
        c.keep();
        window.__clock += 1000 / 30;
        o.stepShown(0, window.__clock);
        b.play(1000 / 30);
        const now = new Set(o.state.projectiles.filter((p) => p.source?.spotId === c.cat).map((p) => p.id));
        for (const id of flying) if (!now.has(id)) seen.stones += 1;
        flying.clear();
        for (const id of now) flying.add(id);
        const t = v.tarShown;
        seen.fireStones = Math.max(seen.fireStones, t.fireStones); seen.flames = Math.max(seen.flames, t.flames); seen.runs = Math.max(seen.runs, t.runs);
        seen.fiery = Math.max(seen.fiery, t.fiery); seen.globs = Math.max(seen.globs, t.globs); seen.splashes = Math.max(seen.splashes, t.splashes); seen.puddles = Math.max(seen.puddles, t.puddles);
        seen.burnt = Math.max(seen.burnt, o.state.units.filter((u) => u.side === 'enemy' && u.hp > 0 && u.effects.some((e) => e.kind === 'burn')).length);
        seen.ok = done(t, o.state, seen);
      }
      b.speed = 0;
      return seen;
    },
    /** The pack as the game has it: who is tarred, slowed, burning and by whom. */
    read() {
      const mine = o.state.units.filter((u) => c.pack.includes(u.id));
      const has = (u, k) => u.effects.some((e) => e.kind === k);
      return {
        n: mine.length, tarred: mine.filter((u) => has(u, 'tarred')).length, slowed: mine.filter((u) => has(u, 'slow')).length,
        burning: mine.filter((u) => has(u, 'burn')).length,
        byCat: mine.filter((u) => u.effects.some((e) => e.kind === 'burn' && e.source?.spotId === c.cat)).length,
        shown: o.game.battle.scene.tarShown,
      };
    },
    look(x, y) {
      const b = o.game.battle, cam = b.scene.camera;
      cam.free();
      for (let i = 0; i < 3; i += 1) { const p = o.screenOfCell(x, y); cam.pan(innerWidth / 2 - p.x, innerHeight * 0.55 - p.y); b.play(0); }
    },
  };
  window.__chain = c;
});

const step = (page, n, until = () => false) => page.evaluate(([k, src]) => window.__chain.step(k, src), [n, until.toString()]);
const read = (page) => page.evaluate(() => window.__chain.read());
/** The held clock moved on a little with no step made: the flash of a blow has passed, and the picture is drawn again. */
async function settle(page, ms = 80) {
  await page.evaluate((d) => { const o = window.__oplot; window.__clock += d; o.stepShown(0, window.__clock); o.game.battle.play(0); }, ms);
  await page.waitForTimeout(250);
}
/** The night ends with every enemy fallen, and the given day begins. */
const toMorning = (page, day) => page.evaluate((d) => {
  const o = window.__oplot;
  window.__chain.pack = [];
  o.runUntil((st) => { for (const u of st.units) if (u.side === 'enemy' && u.hp > 0) u.hp = 0; return st.phase === 'day' && st.day === d; }, 200_000);
  o.game.battle.speed = 1;
  o.game.battle.store.bump();
  return { day: o.state.day, phase: o.state.phase };
}, day);
/** A part of the screen around some cells of the land, for a still of that alone. */
const around = (page, cells, room = 3) => page.evaluate(([pts, k]) => {
  const o = window.__oplot, a = o.screenOfCell(0, 0), b = o.screenOfCell(1, 1), cw = Math.abs(b.x - a.x), ch = Math.abs(b.y - a.y);
  const on = pts.map((p) => o.screenOfCell(p.x, p.y)), xs = on.map((p) => p.x), ys = on.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs) - cw * k), y0 = Math.max(0, Math.min(...ys) - ch * (k + 1.5)), x1 = Math.min(innerWidth, Math.max(...xs) + cw * k), y1 = Math.min(innerHeight, Math.max(...ys) + ch * k);
  return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
}, [cells, room]);

async function one(browser, url, opts, tag) {
  console.log(`\nthe chain of the serpentine (${tag})`);
  const touch = opts.hasTouch === true;
  const context = await browser.newContext(opts);
  const page = await openPage(context, `chain-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await load(page, url);
  await press('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(600);
  await install(page);

  // The land by day: its tower spots, each with a word of what its place is good for.
  const land = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, w = b.world, c = window.__chain;
    o.giveGold(5000);
    o.setInvulnerable(true);
    const towers = w.land.spots.filter((s) => s.kind === 'tower').map((s) => ({ id: s.id, ...c.cellOf(s.id) }));
    return { towers, march: w.land.march === true, lanes: w.land.lanes.map((l) => ({ gateId: l.gateId, points: l.points, flight: l.flight ?? null })), forms: c.forms(), castle: w.land.castle };
  });
  check(land.march && land.towers.length > 0 && land.lanes.every((l) => l.flight), `the land is of the march: ${land.towers.length} tower spots, ${land.lanes.length} roads, each with a straight line for those that fly`);
  // The whole land, as the key for it shows it on a desk; a phone has it whole already.
  if (!touch) { await page.keyboard.down('Tab'); await page.waitForTimeout(900); }
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-01-day.png` });
  const onScreen = await page.evaluate((ids) => ids.filter((id) => { const p = window.__oplot.screenOfSpot(id); return p && p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight; }).length, land.towers.map((t) => t.id));
  console.log(`  ${onScreen} of ${land.towers.length} tower spots are on the first screen of the day`);
  if (!touch) { await page.keyboard.up('Tab'); await page.waitForTimeout(700); }
  const roles = {};
  let words = null;
  for (const t of land.towers) {
    await page.evaluate((id) => { window.__oplot.game.battle.openCard(id); }, t.id);
    await page.waitForSelector('.offers');
    await page.waitForTimeout(380);
    const r = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="place-role"]');
      const note = (id) => document.querySelector(`[data-testid="build-${id}"]`)?.closest('.offer')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
      const panel = document.querySelector('.card').getBoundingClientRect();
      const card = document.querySelector('.card');
      return { scrolls: card.scrollHeight > card.clientHeight + 1, role: el?.dataset.role ?? null, text: el?.textContent.trim() ?? '', size: el ? Number.parseFloat(getComputedStyle(el).fontSize) : 0, tar: note('tartower'), cat: note('catapult'), whole: panel.left >= -0.5 && panel.top >= -0.5 && panel.right <= innerWidth + 0.5 && panel.bottom <= innerHeight + 0.5 };
    });
    roles[t.id] = r.role;
    if (r.role === 'tar' && words === null) { words = r; await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/chain-${tag}-02-card.png` }); }
    check(r.role === null || (r.text.length > 10 && r.size >= 12 && r.whole), `${t.id}: ${r.role ? `«${r.text}» (${r.role}; ${r.size} points${r.whole ? '' : ', the card not whole on the screen'})` : 'no word of its place'}`);
    if (r.scrolls) console.log(`  (the build card of ${t.id} is longer than the screen and scrolls)`);
    await page.evaluate(() => window.__oplot.game.battle.closeCard());
  }
  const by = (role) => land.towers.filter((t) => roles[t.id] === role);
  check(by('tar').length > 0 && by('catapult').length > 0 && by('arrows').length > 0, `the spots name places for tar (${by('tar').map((t) => t.id).join(' ')}), for a catapult (${by('catapult').map((t) => t.id).join(' ')}), for arrows (${by('arrows').map((t) => t.id).join(' ')})`);

  // The cards speak of this land's numbers, not of the ones the towers have elsewhere.
  const f = land.forms, ru = (n) => String(n).replace('.', ',');
  if (words) {
    const slow = [].concat(f.tar.slowMul).map((m) => Math.round((1 - m) * 100));
    check(words.tar.includes(ru(f.tar.radius)) && slow.every((p) => words.tar.includes(String(p))) && !/гор|жж/i.test(words.tar.replace(/не жж[её]т|не горят/gi, '')),
      `the tar tower's offer has the land's reach and slowing by level and no word of burning: «${words.tar}»`);
    const from = f.cat.ignite.dps.findIndex((d) => d > 0) + 1;
    check(words.cat.includes(String(f.cat.damage)) && (f.wide.cat.damage === f.cat.damage || !new RegExp(`(^|\\D)${f.wide.cat.damage}(\\D|$)`).test(words.cat)) && from > 1 && words.cat.includes(`${from}-го`),
      `the catapult's offer has the land's stone and says its fire comes with level ${from}: «${words.cat}»`);
  } else check(false, 'no spot for tar was found to read the offers on');

  // A place for the tar and a catapult that sees the same stretch of the road — and a stretch the catapult sees that the tar does not reach.
  const plan = await page.evaluate(([towers, rolesOf, forms, n, gap]) => {
    const c = window.__chain, o = window.__oplot, lanes = o.game.battle.world.land.lanes;
    const spots = o.game.battle.world.land.spots, d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    // How far a point is from a tower's walls: its reach is counted from them.
    const off = (p, t) => { const sp = spots.find((x) => x.id === t.id), hw = t.x - sp.x, hh = t.y - sp.y; return Math.hypot(Math.max(0, Math.abs(p.x - t.x) - hw), Math.max(0, Math.abs(p.y - t.y) - hh)); };
    for (const tar of towers.filter((t) => rolesOf[t.id] === 'tar')) for (const cat of towers.filter((t) => rolesOf[t.id] === 'catapult')) {
      for (const wetLane of lanes) for (const dryLane of lanes) {
        const sees = (p) => d(p, cat) >= forms.cat.minRange + 0.6 && d(p, cat) <= forms.cat.range - 0.6;
        const wet = c.along(wetLane.points).filter((p) => sees(p) && off(p, tar) <= forms.tar.radius - 0.3).sort((p, q) => off(p, tar) - off(q, tar))[0];
        const dry = c.along(dryLane.points).filter((p) => sees(p) && off(p, tar) >= forms.tar.radius + 2.5).sort((p, q) => d(p, cat) - d(q, cat))[0];
        if (!wet || !dry) continue;
        const inTar = c.stretch(wetLane.points, wet, n, gap), out = c.stretch(dryLane.points, dry, n, gap);
        // The whole pack within the tar's reach; the dry one wholly out of it, and of what lingers of it.
        if (inTar.length < n || out.length < n || inTar.some((p) => off(p, tar) > forms.tar.radius - 0.1) || out.some((p) => off(p, tar) < forms.tar.radius + 1.2)) continue;
        return { tar: tar.id, cat: cat.id, inTar, out, at: { tar, cat } };
      }
    }
    return null;
  }, [land.towers, roles, f, PACK, GAP]);
  check(plan !== null, plan ? `tar at ${plan.tar}, a catapult at ${plan.cat}: it sees a stretch in the tar and a stretch out of it` : 'no pair of a tar place and a catapult place share a stretch of the road');
  if (!plan) { await context.close(); return; }

  // Day 1: both built, the catapult of the first level.
  const built = await page.evaluate((p) => {
    const o = window.__oplot, b = o.game.battle;
    const ok = b.session.dispatch({ type: 'build', spotId: p.tar, variantId: 'tartower' }).ok && b.session.dispatch({ type: 'build', spotId: p.cat, variantId: 'catapult' }).ok;
    window.__chain.cat = p.cat;
    b.store.bump();
    b.openCard(p.cat);
    return ok;
  }, plan);
  await page.waitForTimeout(300);
  const fireLater = await page.evaluate(() => document.querySelector('[data-testid="fire"]')?.textContent.trim() ?? '');
  check(built && fireLater.length > 0 && /\d/.test(fireLater), `both are built; the catapult's card says its stones are plain yet: «${fireLater}»`);
  await page.evaluate((p) => { window.__oplot.game.battle.openCard(p.tar); }, plan);
  await page.waitForTimeout(300);
  const aura = await page.evaluate(() => document.querySelector('[data-testid="aura"]')?.textContent.trim() ?? '');
  check(aura.includes(ru(f.tar.radius)) && !/гор/.test(aura), `the tar tower's card: «${aura}»`);
  await page.evaluate(() => window.__oplot.game.battle.closeCard());

  // Night 1: a pack in the tar under a catapult of the first level. Tar, cold; no fire.
  const night = (n) => page.evaluate((k) => {
    const o = window.__oplot;
    o.runUntil((st) => { for (const u of st.units) if (u.side === 'enemy' && u.hp > 0) { u.hp = u.maxHp = 1e7; u.damage = 0; } return st.phase === 'night' && st.units.filter((u) => u.side === 'enemy' && u.hp > 0).length >= k; }, 20_000);
    o.game.battle.speed = 0;
    o.game.battle.closeCard();
    return o.state.phase;
  }, n);
  await night(PACK);
  let held = await page.evaluate((p) => window.__chain.hold(p.inTar), plan);
  await page.evaluate((p) => window.__chain.look(p.inTar[3].x, p.inTar[3].y), plan);
  let r = await step(page, 400, (t, s, seen) => seen.stones >= 2 && seen.splashes > 0);
  await settle(page);
  let p = await read(page);
  check(held === PACK && p.tarred === PACK && p.slowed === PACK, `${held} enemies stand in the tar: ${p.tarred} tarred, ${p.slowed} slowed`);
  check(r.ok && r.stones >= 2 && r.burnt === 0 && p.burning === 0, `a catapult of the first level drops ${r.stones} stones on them and nobody burns (${r.burnt} alight at most)`);
  check(p.shown.cold && r.fiery === 0 && r.flames === 0 && r.fireStones === 0 && p.shown.fireTowers === 0 && p.shown.alight === 0 && p.shown.caught === 0,
    `the tar is the art's cold one and nothing of it is of fire: ${r.fiery} burning pictures, ${r.flames} flames, ${r.fireStones} stones of fire, ${p.shown.fireTowers} catapults alight`);
  check(p.shown.dark === PACK && r.globs > 0 && r.splashes > 0 && r.puddles > 0 && p.shown.towers.every((w) => !w.fire), `the tarred are dark; globs fly, burst and leave puddles (${r.globs}/${r.splashes}/${r.puddles} at most at once)`);
  r = await step(page, 80, (t) => t.splashes > 0);
  await settle(page, 60);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-03-cold.png` });
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-03-cold-close.png`, clip: await around(page, [...plan.inTar, plan.at.tar]) });

  // Day 2: the catapult raised to its second level.
  let m = await toMorning(page, 2);
  check(m.day === 2 && m.phase === 'day', 'the morning of day 2');
  if (await page.locator('[data-testid="morning"]').count() > 0) { await press('[data-testid="morning"]'); await page.waitForTimeout(250); }
  const up = await page.evaluate((pl) => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(5000);
    b.openCard(pl.cat);
    return true;
  }, plan);
  await page.waitForTimeout(300);
  const gain = await page.evaluate(() => document.querySelector('.card')?.textContent.replace(/\s+/g, ' ').trim() ?? '');
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-04-upgrade.png` });
  const raised = await page.evaluate((pl) => {
    const o = window.__oplot, b = o.game.battle;
    let res = b.session.dispatch({ type: 'upgrade', spotId: pl.cat });
    // A tower is not raised above the castle: the castle first, then.
    let castle = null;
    if (!res.ok) {
      const id = Object.keys(o.state.buildings).find((k) => o.state.buildings[k].kind === 'castle');
      for (const v of b.world.content.buildings.castle.variants) { castle = b.session.dispatch({ type: 'upgrade', spotId: id, variantId: v.id }); if (castle.ok) break; }
      res = b.session.dispatch({ type: 'upgrade', spotId: pl.cat });
    }
    b.store.bump();
    return { ok: res.ok, why: JSON.stringify(res), castle: JSON.stringify(castle), level: o.state.buildings[pl.cat]?.level };
  }, plan);
  await page.waitForTimeout(300);
  const fireNow = await page.evaluate(() => document.querySelector('[data-testid="fire"]')?.textContent.trim() ?? '');
  check(up && raised.ok && raised.level === 2 && fireNow !== fireLater && fireNow.includes(String(f.cat.ignite.dps[1])) && fireNow.includes(ru(f.cat.ignite.sec)),
    `raised to level ${raised.level}${raised.castle !== 'null' ? ' (the castle first)' : ''}, its card says: «${fireNow}»${raised.ok ? '' : ` — ${raised.why}; castle ${raised.castle}`}`);
  console.log(`  the card before the upgrade: «${gain.slice(0, 400)}»`);
  await page.evaluate(() => { window.__oplot.game.battle.closeCard(); window.__oplot.game.battle.play(0); });
  await page.waitForTimeout(300);
  let t = (await read(page)).shown;
  check(t.fireTowers === 1, `the catapult of the second level carries its fire by day (${t.fireTowers})`);
  await page.evaluate((pl) => window.__chain.look(pl.at.cat.x, pl.at.cat.y), plan);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-05-catapult.png`, clip: await around(page, [plan.at.cat], 2.5) });

  // Night 2, first out of the tar: stones of fire fall on the untarred and light nobody.
  await night(PACK);
  held = await page.evaluate((pl) => window.__chain.hold(pl.out), plan);
  await page.evaluate((pl) => window.__chain.look(pl.out[3].x, pl.out[3].y), plan);
  r = await step(page, 400, (tt, s, seen) => seen.stones >= 2);
  p = await read(page);
  check(held === PACK && r.ok && p.tarred === 0 && r.burnt === 0 && p.shown.alight === 0 && r.flames === 0, `out of the tar: ${r.stones} stones of fire fall on ${held} untarred enemies and nobody burns`);
  check(r.fireStones > 0, `the stones of the second level are of fire in the air (${r.fireStones} at once at most)`);

  // Then the same pack in the tar: a stone of fire lights those under it, and the fire runs on through the rest.
  await page.evaluate((pl) => { window.__chain.at = pl.inTar; window.__chain.keep(); window.__chain.look(pl.inTar[3].x, pl.inTar[3].y); }, plan);
  r = await step(page, 200, (tt, s) => s.units.filter((u) => window.__chain.pack.includes(u.id) && u.effects.some((e) => e.kind === 'tarred')).length >= window.__chain.pack.length);
  check(r.ok && r.burnt === 0, `the pack set in the tar is tarred, and not alight before a stone falls (${r.burnt})`);
  // A stone of fire in the air over the tarred, for the eye.
  r = await step(page, 200, (tt) => tt.fireStones > 0);
  await step(page, 6, (tt, s, seen) => seen.burnt > 0);
  await settle(page, 40);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-06-stone.png` });
  r = await step(page, 300, (tt, s, seen) => seen.burnt > 0);
  const first = await read(page);
  const lit = await step(page, 45, (tt, s, seen) => seen.burnt >= window.__chain.pack.length && seen.runs > 0);
  await settle(page, 40);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-07-fire.png` });
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-07-fire-close.png`, clip: await around(page, [...plan.inTar, plan.at.tar]) });
  p = await read(page);
  const span = Math.hypot(plan.inTar[0].x - plan.inTar[PACK - 1].x, plan.inTar[0].y - plan.inTar[PACK - 1].y);
  check(r.ok && first.burning >= 1, `a stone of fire falls on the tarred: ${first.burning} of ${PACK} alight at once`);
  check(Math.max(lit.burnt, p.burning) === PACK && p.byCat === p.burning && span > 2 * f.cat.splash,
    `the whole pack is alight, by the catapult's fire: ${Math.max(lit.burnt, p.burning)} of ${PACK}, over ${span.toFixed(1)} cells of the road — wider than a stone's burst (${(2 * f.cat.splash).toFixed(1)}), so the fire ran on`);
  check(p.shown.caught >= PACK && p.shown.ran > 0 && Math.max(lit.flames, p.shown.flames) >= 1 && p.shown.alight >= 1,
    `it is seen: ${p.shown.caught} caught fire, the fire ran ${p.shown.ran} times from one to the next, ${Math.max(lit.flames, p.shown.flames)} burn in the picture`);
  check(lit.fiery === 0 && p.shown.towers.every((w) => !w.fire), 'the tar itself stays cold: no burning puddle, no heat at the tower');
  // The fire goes out by itself; the tar stays.
  r = await step(page, 30 * (f.cat.ignite.sec + 4), (tt, s) => !s.units.some((u) => window.__chain.pack.includes(u.id) && u.effects.some((e) => e.kind === 'burn')) || false);
  console.log(`  ${r.ok ? `the fire went out of itself between two stones after ${r.steps} steps` : 'the stones keep the pack alight all the time'}`);

  // The check lets go of the clock and of the camera: the days after are looked at as they are.
  await page.evaluate(() => { const o = window.__oplot; o.stepShown(0, null); o.game.battle.scene.camera.follow(); });
  m = await toMorning(page, 3);
  if (await page.locator('[data-testid="morning"]').count() > 0) { await press('[data-testid="morning"]'); await page.waitForTimeout(250); }
  // The morning before the first night of those that fly: the plaque and the scouts say it, the lines lie on the land.
  const fly = await page.evaluate(() => {
    const o = window.__oplot, w = o.game.battle.world, defs = w.content.units;
    const i = w.land.nights.findIndex((nt) => nt.some((sw) => sw.units.some((x) => defs[x.enemy]?.behaviour === 'flyer')));
    return i < 0 ? null : { night: i + 1, gates: [...new Set(w.land.nights[i].filter((sw) => sw.units.some((x) => defs[x.enemy]?.behaviour === 'flyer')).map((sw) => sw.gateId))] };
  });
  check(fly !== null && fly.night > 1, fly ? `by the land's nights the first flyers come on night ${fly.night}, by ${fly.gates.join(', ')}` : 'no night of the land has flyers');
  if (!fly) { await context.close(); return; }
  if (fly.night - 1 > 3) await page.evaluate((d) => { window.__oplot.jumpToDay(d); window.__oplot.game.battle.store.bump(); }, fly.night - 1);
  await page.waitForTimeout(300);
  if (fly.night - 1 >= 2) check(await page.locator('[data-testid="scout-flight"]').count() === 0, `day ${fly.night - 1}: the scouts say nothing of flyers yet`);
  m = await toMorning(page, fly.night);
  await page.waitForTimeout(700);
  const plaque = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="morning-flight"]'), pl = document.querySelector('[data-testid="morning"]');
    if (!el || !pl) return { shown: !!pl, text: '' };
    const b = pl.getBoundingClientRect();
    return { shown: true, text: el.textContent.trim(), size: Number.parseFloat(getComputedStyle(el).fontSize), inside: b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= -0.5 && b.bottom <= innerHeight + 0.5 };
  });
  check(m.day === fly.night && plaque.text.length > 10 && plaque.size >= 13 && plaque.inside, plaque.text ? `the morning of day ${fly.night} says, whole on the screen: «${plaque.text}»` : `the morning of day ${fly.night} says nothing of flyers`);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-08-morning.png` });
  if (plaque.shown) { await press('[data-testid="morning"]'); await page.waitForTimeout(300); }
  if (await page.locator('[data-testid="scout"]').count() === 0) { await press('[data-testid="scout-toggle"]'); await page.waitForTimeout(300); }
  const scouts = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="scout-flight"]'), box = document.querySelector('[data-testid="scout"]')?.getBoundingClientRect();
    return { text: el?.textContent.trim() ?? '', gates: el?.dataset.gates?.split(' ') ?? [], size: el ? Number.parseFloat(getComputedStyle(el).fontSize) : 0, inside: !!box && box.left >= -0.5 && box.top >= -0.5 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5 };
  });
  check(scouts.text.length > 10 && fly.gates.every((g) => scouts.gates.includes(g)) && scouts.size >= 12 && scouts.inside, `the scouts' list, whole on the screen, says: «${scouts.text}»`);
  if (!touch) await page.keyboard.down('Tab');
  await page.waitForTimeout(1500);
  const lines = await page.evaluate(() => window.__oplot.game.battle.scene.flightsShown.map((l) => ({ gateId: l.gateId, from: l.from, to: l.to })));
  const straight = lines.every((l) => { const lane = land.lanes.find((x) => x.gateId === l.gateId); return lane && Math.hypot(l.from.x - lane.flight[0].x, l.from.y - lane.flight[0].y) < 0.6 && Math.hypot(l.to.x - lane.flight.at(-1).x, l.to.y - lane.flight.at(-1).y) < 2.5; });
  check(lines.length === fly.gates.length && fly.gates.every((g) => lines.some((l) => l.gateId === g)) && straight, `a dashed line lies on the land for each gate they come by, from the gate to the castle: ${lines.map((l) => `${l.gateId} (${l.from.x},${l.from.y})→(${l.to.x.toFixed(1)},${l.to.y.toFixed(1)})`).join('; ')}`);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-09-scouts.png` });
  if (!touch) { await page.keyboard.up('Tab'); await page.waitForTimeout(500); }
  if (touch) { await press('[data-testid="scout-toggle"]'); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/chain-${tag}-09b-lines.png` }); }

  // That night: they fly their line, and the tar does not take them — not even one set down in the middle of it.
  const flown = await page.evaluate(([lanes, tarAt, radius]) => {
    const o = window.__oplot, defs = o.game.battle.world.content.units, c = window.__chain;
    c.pack = [];
    const isBat = (u) => u.side === 'enemy' && defs[u.kind]?.behaviour === 'flyer';
    o.runUntil((st) => st.phase === 'night' && st.units.some((u) => isBat(u) && u.hp > 0), 60_000);
    const dist = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy))); return Math.hypot(p.x - a.x - vx * k, p.y - a.y - vy * k); };
    const bats = new Map();
    let off = 0, marked = 0, walkersTarred = 0, set = null, inTar = 0, steps = 0;
    const castle = o.game.battle.world.land.castle, mid = { x: castle.x + castle.w / 2, y: castle.y + castle.h / 2 };
    o.runUntil((state) => {
      if (state.phase !== 'night') return true;
      for (const u of state.units) {
        if (u.side !== 'enemy' || u.hp <= 0) continue;
        if (!isBat(u)) { u.hp = u.maxHp = 1e7; u.damage = 0; if (u.effects.some((e) => e.kind === 'tarred')) walkersTarred += 1; continue; }
        u.hp = u.maxHp = 1e7; u.damage = 0;
        if (!bats.has(u.id)) bats.set(u.id, { gate: u.gateId ?? null, far: 0 });
        // One of them is set down in the middle of the tar and flies on from there; it is not measured against its line after that.
        if (set === null && bats.size >= 2 && u.id !== [...bats.keys()][0]) { set = u.id; u.x = tarAt.x + 0.3; u.y = tarAt.y + 0.9; }
        if (u.id === set) { if (Math.hypot(u.x - tarAt.x, u.y - tarAt.y) <= radius) inTar += 1; }
        else if (Math.hypot(u.x - mid.x, u.y - mid.y) > 3) { const b = bats.get(u.id); b.far = Math.max(b.far, Math.min(...lanes.map((l) => dist(u, l.flight[0], l.flight.at(-1))))); }
        if (u.effects.some((e) => e.kind === 'tarred' || e.kind === 'slow' || e.kind === 'burn')) marked += 1;
      }
      steps += 1;
      return steps > 1500 || (steps > 300 && inTar > 20);
    }, 2000);
    off = Math.max(0, ...[...bats.values()].map((b) => b.far));
    o.game.battle.speed = 0;
    return { bats: bats.size, off, marked, walkersTarred, inTar, steps, dark: o.game.battle.scene.tarShown.dark };
  }, [land.lanes, plan.at.tar, f.tar.radius]);
  check(flown.bats >= 2 && flown.off < 1.2, `${flown.bats} flyers of night ${fly.night} keep to their straight lines: never more than ${flown.off.toFixed(2)} of a cell from one, away from the castle`);
  check(flown.inTar > 10 && flown.marked === 0 && flown.walkersTarred > 0, `one of them set down in the middle of the tar flies ${flown.inTar} steps within its reach and is never tarred, slowed or lit (${flown.marked}); those that walk are tarred there the same night (${flown.walkersTarred} unit-steps)`);
  await page.evaluate(() => { const o = window.__oplot; window.__clock += 1000; o.stepShown(0, window.__clock); o.game.battle.play(0); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/chain-${tag}-10-bats.png` });
  await context.close();
}

export async function chain(browser, url) {
  await one(browser, url, DESK, 'desk');
  await one(browser, url, PHONE, 'phone');
}
