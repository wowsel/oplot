// Plan 32 on the app's side, by name: no land of the game switches the holding on or has a spot of
// two kinds yet, so this check switches them on in the page — the land's flag, the hands of the
// blades, a second kind for one barracks spot — and lets the game's own rules do the rest. It looks
// at what the app shows of it: the build card of a spot of two kinds, the rings, tethers and hands on
// the field, the count on the note and the card, the help of the land.
import { SHOTS, check, load, openPage } from './lib.mjs';

async function desk(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await openPage(context, 'holding');
  await load(page, url);
  await page.click('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(500);

  // The switches, as the core will set them in the land's data.
  const set = await page.evaluate(() => {
    const o = window.__oplot;
    const world = o.game.battle.world;
    const barracks = world.land.spots.filter((s) => s.kind === 'infantry' || s.kind === 'archers');
    // The archers' spot takes infantry too; the infantry's own spot is left for the spearmen of the night.
    const spot = barracks.find((s) => s.kind === 'archers');
    if (!spot) return null;
    // What the land's data already has is left as it is; what it has not is switched on here.
    if (!spot.also) spot.also = ['infantry'];
    world.land.pinning = true;
    const blades = [];
    for (const v of world.content.buildings.infantry.variants) if (v.squad && !blades.includes(v.squad.unit)) blades.push(v.squad.unit);
    blades.forEach((id, i) => { world.content.units[id].pins ??= i + 1; });
    o.giveGold(900);
    return { spot: spot.id, blades, at: o.screenOfSpot(spot.id) };
  });
  check(set !== null, `the land is given a barracks spot of two kinds (${set?.spot}) and the holding (${set?.blades.join(', ')})`);
  if (!set) { await context.close(); return; }

  // The build card of the spot of two kinds.
  await page.mouse.click(set.at.x, set.at.y);
  await page.waitForSelector('.offers');
  await page.waitForTimeout(300);
  const card = await page.evaluate(() => {
    const o = window.__oplot;
    const offers = [...document.querySelectorAll('.offers .offer')];
    const kindOf = (id) => Object.entries(o.game.battle.world.content.buildings).find(([, b]) => b.variants.some((v) => v.id === id))?.[0];
    const panel = document.querySelector('.card');
    const r = panel.getBoundingClientRect();
    return {
      title: document.querySelector('.card-title h2')?.textContent ?? '',
      kinds: offers.map((el) => kindOf(el.querySelector('[data-testid^="build-"]')?.dataset.testid.slice(6))),
      turns: offers.map((el) => el.classList.contains('is-turn')),
      whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && panel.scrollHeight <= panel.clientHeight + 1,
      cols: new Set(offers.map((el) => Math.round(el.getBoundingClientRect().left))).size,
      cut: offers.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    };
  });
  const firstBow = card.kinds.indexOf('infantry');
  check(card.title === 'Казарма', `the card of the spot is named for both: «${card.title}»`);
  check(firstBow > 0 && card.kinds.slice(0, firstBow).every((k) => k === 'archers') && card.kinds.slice(firstBow).every((k) => k === 'infantry'),
    `it offers both kinds, the spot's own first: ${card.kinds.join(', ')}`);
  check(card.turns.filter(Boolean).length === 1 && card.turns[firstBow] === true && card.cols === 2, `the two kinds stand apart, side by side (${card.cols} columns)`);
  check(card.whole && card.cut === 0, 'the card is whole on the screen without a scroll, no offer cut');
  await page.screenshot({ path: `${SHOTS}/holding-desk-01-card.png` });
  // A house of infantry on the archers' spot.
  const bow = await page.evaluate(() => [...document.querySelectorAll('.offers [data-testid^="build-"]')].map((b) => b.dataset.testid)[document.querySelectorAll('.offers .offer').length - 1]);
  await page.click(`[data-testid="${bow}"]`);
  await page.waitForTimeout(300);
  const built = await page.evaluate((id) => window.__oplot.state.buildings[id]?.kind ?? null, set.spot);
  check(built === 'infantry', `the other kind is built there: ${built}`);

  // The night, with spearmen at the road: the game's own rule pins those that reach them.
  const night = await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    const land = o.game.battle.world.land;
    const variant = o.game.battle.world.content.buildings.infantry.variants.find((v) => v.squad && (o.game.battle.world.content.units[v.squad.unit].pins ?? 0) > 0 && v.squad.mode !== 'follow' && !v.locked)?.id;
    const built = [];
    for (const sp of land.spots) if (sp.kind === 'infantry' && !o.state.buildings[sp.id]) { o.game.battle.session.dispatch({ type: 'build', spotId: sp.id, variantId: variant }); built.push(sp.id); }
    // Their posts on the road itself, where the enemy passes within arm's reach.
    const held = (st) => st.units.filter((e) => e.enemy && e.hp > 0 && (e.enemy.pinnedBy?.length ?? 0) > 0);
    o.runUntil((st) => st.phase === 'night' && held(st).length >= 2, 40_000);
    o.game.battle.speed = 0;
    return { built, held: held(o.state).map((e) => ({ id: e.id, by: e.enemy.pinnedBy })), phase: o.state.phase, day: o.state.day };
  });
  check(night.held.length >= 2, `by night the game pins enemies on the blades at their posts: ${night.held.length} held (day ${night.day}, ${night.phase})`);
  if (night.held.length === 0) { await page.screenshot({ path: `${SHOTS}/holding-desk-02-none.png` }); await context.close(); return; }
  const squad = await page.evaluate((by) => window.__oplot.state.units.find((u) => u.id === by)?.soldier?.squad ?? null, night.held[0].by[0]);
  // The fight stands from here on: the battle at speed nought and the scene's clock held, as the crowd's check holds it.
  await page.evaluate(() => { const o = window.__oplot; window.__clock = 7_000_000; o.game.battle.speed = 0; o.stepShown(0, window.__clock); });
  await page.waitForTimeout(600);
  let seen = await page.evaluate(() => { const v = window.__oplot.game.battle.scene; return { holds: [...v.holdsShown], hands: [...v.handsShown] }; });
  check(seen.holds.length === night.held.length && seen.holds.every((h) => h.hands > 0), `every held enemy has its ring and tethers: ${seen.holds.length} of ${night.held.length}`);
  check(seen.holds.every((h) => !h.strong) && seen.hands.length === 0, 'with no squad chosen the tethers are faint and no hands are shown');
  await page.screenshot({ path: `${SHOTS}/holding-desk-02-faint.png` });

  // The squad chosen: its tethers at full strength, its hands over its men.
  const picked = await page.evaluate((() => { const o = window.__oplot; const e = o.state.units.find((u) => u.hp > 0 && u.enemy?.pinnedBy?.length); const id = e ? o.state.units.find((u) => u.id === e.enemy.pinnedBy[0])?.soldier?.squad ?? null : null; if (id && !o.game.battle.store.state.selection.includes(id)) o.game.battle.pickSquad(id); return { id, chosen: [...o.game.battle.store.state.selection], playing: o.game.battle.playing }; }));
  check(picked.id !== null && picked.chosen.includes(picked.id), `the squad of the blade that holds is chosen (${picked.id}; chosen: ${picked.chosen.join(', ') || 'none'}; the battle ${picked.playing ? 'plays' : 'does not play'})`);
  await page.waitForTimeout(500);
  seen = await page.evaluate(() => { const v = window.__oplot.game.battle.scene; return { holds: [...v.holdsShown], hands: [...v.handsShown] }; });
  check(seen.holds.some((h) => h.strong), `with the squad chosen its tethers are strong (${seen.holds.filter((h) => h.strong).length} of ${seen.holds.length})`);
  check(seen.hands.length > 0 && seen.hands.some((h) => h.used > 0) && seen.hands.every((h) => h.used <= h.hands), `its men show their hands: ${seen.hands.map((h) => `${h.used}/${h.hands}`).join(', ')}`);
  await page.evaluate((id) => {
    const o = window.__oplot, cam = o.game.battle.scene.camera;
    const e = o.state.units.find((u) => u.id === id);
    cam.free();
    const p = cam.worldToScreen(e.x, e.y);
    cam.pan(720 - p.x, 450 - p.y);
    cam.zoom(2.2, 720, 450);
  }, night.held[0].id);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/holding-desk-03-chosen.png` });

  // The notes over the field say how many each house holds; the hands of all are shown with them.
  await page.keyboard.down('Alt');
  await page.waitForTimeout(500);
  const notes = await page.evaluate((id) => {
    const pill = document.querySelector(`[data-testid="pill"][data-spot="${id}"]`);
    return { text: pill?.textContent.replace(/\s+/g, ' ').trim() ?? '', hands: window.__oplot.game.battle.scene.handsShown.length, men: window.__oplot.state.units.filter((u) => u.soldier && u.hp > 0 && (window.__oplot.game.battle.world.content.units[u.kind].pins ?? 0) > 0).length };
  }, squad);
  check(/держит \d/.test(notes.text), `the note of the house says how many it holds: «${notes.text}»`);
  check(notes.hands === notes.men, `with the notes on every blade shows its hands (${notes.hands} of ${notes.men})`);
  await page.screenshot({ path: `${SHOTS}/holding-desk-04-notes.png` });
  await page.keyboard.up('Alt');

  // The help of the land: the holding in the game's numbers.
  await page.click('[data-testid="pause-button"]');
  await page.click('[data-testid="pause-help"]');
  await page.waitForSelector('[data-testid="help-march-here"]');
  const help = await page.evaluate(() => document.querySelector('[data-testid="help-march-here"]').textContent);
  const numbers = await page.evaluate(() => Object.values(window.__oplot.game.battle.world.content.units).filter((u) => (u.pins ?? 0) > 0).map((u) => u.pins));
  check(/перехватывает/.test(help) && numbers.every((n) => help.includes(`— ${n}`)), `the help of the land tells of the holding with the game's numbers (${numbers.join(', ')}): «${help.slice(0, 220)}…»`);
  await page.screenshot({ path: `${SHOTS}/holding-desk-05-help.png` });
  await context.close();
}

const PHONE = {
  deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

/** The same on a phone: the card of four offers, the marks at the scale of a phone, the line of the card. */
async function phone(browser, url, w, h) {
  const tag = `${w}x${h}`;
  console.log(`\nthe holding on a phone of ${tag}`);
  const context = await browser.newContext({ ...PHONE, viewport: { width: w, height: h } });
  const page = await openPage(context, `holding-phone-${tag}`);
  await load(page, url);
  await page.tap('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const set = await page.evaluate(() => {
    const o = window.__oplot;
    const world = o.game.battle.world;
    const spot = world.land.spots.find((s) => s.kind === 'archers');
    if (!spot) return null;
    if (!spot.also) spot.also = ['infantry'];
    world.land.pinning = true;
    let i = 0;
    for (const v of world.content.buildings.infantry.variants) if (v.squad) { world.content.units[v.squad.unit].pins ??= (i += 1); }
    o.giveGold(900);
    return { spot: spot.id, at: o.screenOfSpot(spot.id) };
  });
  if (!set) { check(false, 'the land has an archers\' spot to stage on'); await context.close(); return; }
  await page.touchscreen.tap(set.at.x, set.at.y);
  await page.waitForSelector('.offers');
  await page.waitForTimeout(350);
  const card = await page.evaluate(() => {
    const panel = document.querySelector('.card');
    const r = panel.getBoundingClientRect();
    const offers = [...panel.querySelectorAll('.offer')];
    const buttons = offers.map((el) => el.querySelector('[data-testid^="build-"]').getBoundingClientRect());
    return {
      n: offers.length, title: panel.querySelector('.card-title h2')?.textContent ?? '',
      inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      scrolls: panel.scrollHeight > panel.clientHeight + 1, canScroll: /auto|scroll/.test(getComputedStyle(panel).overflowY),
      tap: Math.min(...buttons.map((b) => Math.min(b.width, b.height))),
      cut: offers.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > r.right + 0.5).length,
      small: Math.min(...[...panel.querySelectorAll('.offer *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => Number.parseFloat(getComputedStyle(e).fontSize))),
    };
  });
  check(card.n >= 4 && card.title === 'Казарма', `the card «${card.title}» offers ${card.n}`);
  check(card.inside && (!card.scrolls || card.canScroll) && card.cut === 0, `the card is on the screen, ${card.scrolls ? 'its offers scroll inside it' : 'all its offers in sight'}, none cut`);
  check(card.tap >= 44, `every «Построить» is ${Math.round(card.tap)} points or more`);
  await page.screenshot({ path: `${SHOTS}/holding-phone-${tag}-01-card.png` });
  // The last offer is reached by a scroll of the card and built by a tap.
  const last = await page.evaluate(() => { const all = [...document.querySelectorAll('.card [data-testid^="build-"]')]; const el = all[all.length - 1]; el.scrollIntoView({ block: 'center' }); return el.dataset.testid; });
  await page.waitForTimeout(250);
  await page.tap(`[data-testid="${last}"]`);
  await page.waitForTimeout(300);
  const built = await page.evaluate((id) => window.__oplot.state.buildings[id]?.kind ?? null, set.spot);
  check(built === 'infantry', `the last offer, of the other kind, is built by a tap: ${built}`);

  const night = await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    const held = (st) => st.units.filter((e) => e.enemy && e.hp > 0 && (e.enemy.pinnedBy?.length ?? 0) > 0);
    o.runUntil((st) => st.phase === 'night' && held(st).length >= 2, 40_000);
    o.game.battle.speed = 0;
    o.game.battle.closeCard();
    return held(o.state).map((e) => ({ id: e.id, by: e.enemy.pinnedBy }));
  });
  check(night.length >= 2, `by night enemies are held: ${night.length}`);
  if (night.length === 0) { await context.close(); return; }
  await page.evaluate(() => { const o = window.__oplot; window.__clock = 7_000_000; o.game.battle.speed = 0; o.stepShown(0, window.__clock); });
  await page.waitForTimeout(700);
  const marks = await page.evaluate(() => {
    const o = window.__oplot, v = o.game.battle.scene;
    const cell = v.camera.cellSize();
    const lines = v.holdsShown.reduce((n, hd) => n + hd.hands, 0);
    return { holds: v.holdsShown.length, lines, ring: cell.w * 0.84, hands: v.handsShown.length };
  });
  check(marks.holds === night.length && marks.ring >= 18, `every held enemy has its ring, ${Math.round(marks.ring)} points wide on this screen`);
  check(marks.lines <= night.reduce((n, e) => n + e.by.length, 0) && marks.hands === 0, `no more tethers than hands that hold (${marks.lines}), and no pips until a squad is chosen`);
  // Cards open by day only, so the card's own count of the held is never in sight by night; what a phone shows of it
  // is the squad chosen: its tethers strong and its hands over its men.
  const squad = await page.evaluate((by) => window.__oplot.state.units.find((u) => u.id === by)?.soldier?.squad ?? null, night[0].by[0]);
  await page.evaluate((id) => {
    const o = window.__oplot, cam = o.game.battle.scene.camera;
    if (!o.game.battle.store.state.selection.includes(id)) o.game.battle.pickSquad(id);
    const e = o.state.units.find((u) => u.enemy?.pinnedBy?.length);
    cam.free();
    const p = cam.worldToScreen(e.x, e.y);
    cam.pan(innerWidth / 2 - p.x, innerHeight / 2 - p.y);
  }, squad);
  await page.waitForTimeout(700);
  const chosen = await page.evaluate(() => { const v = window.__oplot.game.battle.scene; return { strong: v.holdsShown.filter((x) => x.strong).length, hands: v.handsShown.map((x) => `${x.used}/${x.hands}`) }; });
  check(chosen.strong > 0 && chosen.hands.length > 0, `with the squad chosen its tethers are strong (${chosen.strong}) and its men show their hands: ${chosen.hands.join(', ')}`);
  await page.screenshot({ path: `${SHOTS}/holding-phone-${tag}-02-marks.png` });
  await context.close();
}

/**
 * The hound and the tether, on the land as the game has it: shieldbearers at the road and no spearmen.
 * A hound runs past them with no ring on it — only spearmen hold hounds — while the others are held;
 * a ring is on an enemy exactly while the game holds it, and its tether is never longer than the reach
 * the game pins from, shortening as the enemy steps up to its blade.
 */
async function hounds(browser, url) {
  console.log('\nthe hound that nobody but a spearman holds');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await openPage(context, 'holding-hounds');
  await load(page, url);
  await page.click('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const set = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, c = b.world.content;
    o.giveGold(900);
    o.setInvulnerable(true);
    // Whom only some hold, and a house of blades that are not among those: both from the game's data.
    const shy = Object.entries(c.units).filter(([, u]) => u.side === 'enemy' && u.pinOnlyBy !== undefined).map(([id, u]) => ({ id, by: u.pinOnlyBy }));
    const house = c.buildings.infantry.variants.find((v) => v.squad && (c.units[v.squad.unit].pins ?? 0) > 0 && v.squad.mode !== 'follow' && !v.locked && shy.every((s) => !s.by.includes(v.squad.unit)));
    const built = [];
    for (const sp of b.world.land.spots) {
      if (o.state.buildings[sp.id] || !(sp.kind === 'infantry' || (sp.also ?? []).includes('infantry'))) continue;
      if (house && b.session.dispatch({ type: 'build', spotId: sp.id, variantId: house.id }).ok) built.push(sp.id);
    }
    return { shy, house: house?.id ?? null, unit: house?.squad.unit ?? null, built, land: b.world.land.pinning === true, leash: c.combat.holdLeash ?? null };
  });
  check(set.land && set.shy.length > 0 && set.house !== null && set.built.length > 0,
    `the land holds; ${set.shy.map((s) => `${s.id} is held only by ${s.by.join(', ')}`).join('; ')}; houses of ${set.house} are built at ${set.built.join(', ')}`);
  if (!set.land || set.shy.length === 0 || set.house === null) { await context.close(); return; }

  // The nights are run until one of those comes within arm's reach of a blade at its post.
  const met = await page.evaluate(([shy, unit]) => {
    const o = window.__oplot;
    const near = (st) => st.units.some((e) => e.side === 'enemy' && e.hp > 0 && shy.includes(e.kind)
      && st.units.some((p) => p.kind === unit && p.hp > 0 && p.soldier && Math.hypot(p.x - e.x, p.y - e.y) < 2.2));
    // With a castle that cannot fall a night ends only when its enemies do: those that have come to the castle fall there.
    const k = o.game.battle.world.land.castle, mid = { x: k.x + k.w / 2, y: k.y + k.h / 2 };
    o.runUntil((st) => { for (const e of st.units) if (e.side === 'enemy' && e.hp > 0 && Math.hypot(e.x - mid.x, e.y - mid.y) < 3) e.hp = 0; return st.phase === 'night' && near(st); }, 300_000);
    o.game.battle.speed = 0;
    return { ok: near(o.state), day: o.state.day, phase: o.state.phase };
  }, [set.shy.map((s) => s.id), set.unit]);
  check(met.ok, `one of them comes by the blades at their post (night ${met.day}, ${met.phase})`);
  if (!met.ok) { await context.close(); return; }
  await page.evaluate(([shy, unit]) => {
    const o = window.__oplot, cam = o.game.battle.scene.camera;
    const e = o.state.units.find((u) => u.side === 'enemy' && u.hp > 0 && shy.includes(u.kind) && o.state.units.some((p) => p.kind === unit && p.hp > 0 && Math.hypot(p.x - u.x, p.y - u.y) < 2.2));
    cam.free();
    const p = cam.worldToScreen(e.x, e.y);
    cam.pan(innerWidth / 2 - p.x, innerHeight / 2 - p.y);
    window.__clock = 7_000_000;
    o.stepShown(0, window.__clock);
  }, [set.shy.map((s) => s.id), set.unit]);

  // Twenty seconds of that night, frame by frame, on a held clock: what the game holds against what the picture rings.
  const watch = (steps) => page.evaluate(([shy, unit, n]) => {
    const o = window.__oplot, b = o.game.battle, v = b.scene, units = b.world.content.units;
    const seen = window.__held ??= { shyNear: 0, shyHeld: 0, shyRinged: 0, othersHeld: 0, wrong: 0, longest: 0, first: {}, least: {}, freed: 0, ringAfter: 0, was: [] };
    b.speed = 1;
    for (let i = 0; i < n && o.state.phase === 'night'; i += 1) {
      window.__clock += 1000 / 30;
      o.stepShown(0, window.__clock);
      b.play(1000 / 30);
      const st = o.state;
      const held = new Set(st.units.filter((e) => e.hp > 0 && (e.enemy?.pinnedBy?.length ?? 0) > 0).map((e) => e.id));
      const rings = v.holdsShown;
      // A ring on every enemy the game holds, and on nobody else.
      if (rings.length !== held.size || rings.some((r) => !held.has(r.enemy))) seen.wrong += 1;
      for (const id of seen.was) if (!held.has(id)) { seen.freed += 1; if (rings.some((r) => r.enemy === id)) seen.ringAfter += 1; }
      seen.was = [...held];
      for (const r of rings) {
        seen.longest = Math.max(seen.longest, r.reach);
        seen.first[r.enemy] ??= r.reach;
        seen.least[r.enemy] = Math.min(seen.least[r.enemy] ?? Infinity, r.reach);
      }
      for (const e of st.units) {
        if (e.side !== 'enemy' || e.hp <= 0) continue;
        const isShy = shy.includes(e.kind);
        if (isShy && st.units.some((p) => p.kind === unit && p.hp > 0 && p.soldier && Math.hypot(p.x - e.x, p.y - e.y) < 1)) seen.shyNear += 1;
        if (isShy && held.has(e.id)) seen.shyHeld += 1;
        if (isShy && rings.some((r) => r.enemy === e.id)) seen.shyRinged += 1;
        if (!isShy && held.has(e.id)) seen.othersHeld += 1;
      }
    }
    b.speed = 0;
    // How far the game pins from, at the most: the longest reach or `pinReach` of an enemy, and the bodies of the two.
    const far = Math.max(...Object.values(units).filter((u) => u.side === 'enemy').map((u) => Math.max(u.attack?.range ?? 0, u.pinReach ?? 0) + u.radius)) + units[unit].radius;
    const ids = Object.keys(seen.first);
    return { ...seen, far, holds: ids.length, shortened: ids.filter((id) => seen.least[id] < seen.first[id] - 0.1).length, fromAfar: ids.filter((id) => seen.first[id] > 1).length, phase: o.state.phase };
  }, [set.shy.map((s) => s.id), set.unit, steps]);
  // The still is of the moment one of them is beside a blade: no ring on it.
  let w = await watch(1), left = 599, shot = false;
  while (left > 0 && w.phase === 'night') {
    const n = shot ? left : Math.min(left, 3);
    w = await watch(n);
    left -= n;
    if (shot || w.shyNear === 0) continue;
    shot = true;
    await page.evaluate(([shy, unit]) => {
      const o = window.__oplot, cam = o.game.battle.scene.camera;
      const e = o.state.units.find((u) => u.side === 'enemy' && u.hp > 0 && shy.includes(u.kind) && o.state.units.some((p) => p.kind === unit && p.hp > 0 && p.soldier && Math.hypot(p.x - u.x, p.y - u.y) < 1.3));
      if (!e) return;
      const at = cam.worldToScreen(e.x, e.y);
      cam.pan(innerWidth / 2 - at.x, innerHeight / 2 - at.y);
      window.__clock += 100;
      o.stepShown(0, window.__clock);
      o.game.battle.play(0);
    }, [set.shy.map((x) => x.id), set.unit]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/holding-desk-06-hound.png` });
  }
  check(w.shyNear > 0 && w.shyHeld === 0 && w.shyRinged === 0, `it passes within a cell of them and is never held, and never wears a ring (${w.shyNear} step-sightings by a blade; held on ${w.shyHeld}, ringed on ${w.shyRinged})`);
  check(w.othersHeld > 0 && w.holds > 0, `while the others are held by the same blades (${w.holds} holds seen)`);
  check(w.wrong === 0, `on every frame the rings are exactly on those the game holds (${w.wrong} frames otherwise)`);
  check(w.freed > 0 && w.ringAfter === 0, `one that breaks free or falls loses its ring on the same frame (${w.freed} let go, ${w.ringAfter} still ringed)`);
  check(w.longest <= w.far + 0.6, `no tether is longer than the game pins from: the longest ${w.longest.toFixed(2)} cells, the game's reach with the two bodies ${w.far.toFixed(2)}`);
  check(w.fromAfar === 0 || w.shortened > 0, `an enemy pinned from afar steps up to its blade and its tether shortens: of ${w.holds} holds ${w.fromAfar} began from more than a cell away, and the tether of ${w.shortened} grew shorter by a tenth of a cell or more`);
  await context.close();
}

export async function holding(browser, url) {
  await desk(browser, url);
  await hounds(browser, url);
  await phone(browser, url, 844, 390);
  await phone(browser, url, 667, 375);
}
