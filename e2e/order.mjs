// Plan 27: the perk «Орден». On a desk and on a phone: the screen of the perks says what the perk
// forbids and what it opens; under it an empty tower spot offers the two houses and no tower; a house
// is named by its variant on its card; eight squads have eight badges and eight keys; a tap on a
// squad's own house sends it home, as with any barracks. Then a night, a step of the battle at a time with the
// scene's clock held: a mage's bolt hurts several at once and bursts as wide as it reaches, an enemy
// becomes a sheep and comes back, a cleric mends a wounded soldier and makes his gesture on that step.
// On the land of the march the perk does nothing: the towers are offered there as without it.
import { SHOTS, check, count, load, openPage, spotOn, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
/** A night late enough that the men in front of the clerics are wounded, and long enough to watch. */
const NIGHT = 7;
const HOUSES = { T1: 'mages', T2: 'clerics', T3: 'mages', T4: 'clerics' };

/** The camera goes in on a cell of the field, for a still. */
const lookAt = (page, x, y, zoom) => page.evaluate(([cx, cy, z]) => {
  const cam = window.__oplot.game.battle.scene.camera;
  cam.free();
  cam.zoom(z, innerWidth / 2, innerHeight / 2);
  const p = cam.worldToScreen(cx, cy);
  cam.pan(innerWidth / 2 - p.x, innerHeight / 2 - p.y);
}, [x, y, zoom]);

/** Steps of the battle, shown, with the clock held, until `until` (a name of a thing awaited) has come or the steps run out. */
const advance = (page, until, max, extra = 0) => page.evaluate(async ([name, steps, more]) => {
  const o = window.__oplot, w = window.__order;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  let left = more;
  for (let i = 0; i < steps && o.state.phase === 'night'; i += 1) {
    w.clock += 1000 / 30;
    w.before = new Map(o.state.units.map((u) => [u.id, u.hp]));
    o.stepShown(1, w.clock);
    await frame();
    if (w.kept !== null) { const u = o.state.units.find((x) => x.id === w.kept); if (u) u.hp = u.maxHp; }
    // The clerics that mended on this step: what their figures show now (a frame more: the scene has drawn the step for certain).
    if (w.healedNow.length > 0) await frame();
    for (const by of w.healedNow) { const f = o.game.battle.scene.figureStatus(by); const hit = o.game.battle.scene.units.get(by)?.strike?.hit; if (f && hit !== undefined && hit !== null && w.gest.length < 12) w.gest.push({ ...f, hit }); }
    w.healedNow = [];
    if (w.seen[name]) { if (left <= 0) break; left -= 1; }
  }
  await frame();
  await frame();
  return { ...w.seen, phase: o.state.phase, tick: o.state.tick };
}, [until, max, extra]);

async function play(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe perk «Орден» (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `order-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/order-${tag}-${name}.png` });
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const tapAt = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  await load(page, url, 'full', '&loadout=1');

  // The screen of the perks: what the perk forbids and what it opens, all of it in sight.
  await press('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-fort"]'); await page.waitForTimeout(150); }
  await press('[data-testid="perk-order"]');
  await page.waitForTimeout(250);
  const lo = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="perk-order"]');
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
    const group = document.querySelector('[data-testid="group-fort"]');
    const cards = [...group.querySelectorAll('[data-testid^="perk-"]')].filter((e) => e.getAttribute('role') === 'radio');
    const icon = c.querySelector('img');
    const foot = document.querySelector('[data-testid="loadout-start"]').getBoundingClientRect();
    return {
      on: c.getAttribute('aria-checked'), locks: c.querySelector('[data-testid="locked-list"]')?.textContent ?? '', locked: c.querySelector('[data-testid="locked-list"]')?.getAttribute('data-locked') ?? '',
      opens: [...c.querySelectorAll('[data-testid="opened-list"] [data-variant]')].map((e) => `${e.getAttribute('data-variant')}: ${e.textContent}`),
      pics: [...c.querySelectorAll('[data-testid="opened-list"] img')].every((i) => i.complete && i.naturalWidth > 0),
      icon: icon ? icon.complete && icon.naturalWidth > 0 && /perk\.order/.test(icon.src) : false,
      cards: cards.length, whole: cards.every(inside), inGroup: c.closest('[data-testid="group-fort"]') !== null,
      overFoot: cards.some((e) => e.getBoundingClientRect().bottom > foot.top + 0.5 && e.getBoundingClientRect().left < foot.right && foot.left < e.getBoundingClientRect().right),
      cut: [...c.querySelectorAll('span, b')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').length,
      small: [...c.querySelectorAll('span, b')].filter((e) => e.getBoundingClientRect().height > 0 && Number.parseFloat(getComputedStyle(e).fontSize) < 13).length,
    };
  });
  check(lo.inGroup && lo.on === 'true' && lo.icon, `«Орден» stands among the perks of «Укрепления», with its own sign (${lo.cards} perks in the group)`);
  check(/башни/.test(lo.locks) && lo.locked === 'arrowtower catapult tartower', `its card says what it forbids — every tower there is (${lo.locked}): «${lo.locks}»`);
  check(lo.opens.length === 3 && lo.opens.some((o) => /^mages: Маги/.test(o)) && lo.opens.some((o) => /^clerics: Клирики/.test(o)) && lo.opens.some((o) => /^berserkers: /.test(o)) && lo.pics, `and what it opens, each with its picture: ${lo.opens.map((x) => `«${x}»`).join(' ')}`);
  check(lo.whole && !lo.overFoot && lo.cut === 0 && lo.small === 0, `every perk of the group is whole on the screen, clear of the buttons, no word cut or under 13 points (whole ${lo.whole}, over the buttons ${lo.overFoot}, cut ${lo.cut}, small ${lo.small})`);
  await shot('01-loadout');
  await press('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(900);
  let s = await stateOf(page);
  check(s.loadout.perks.includes('order'), `the battle begins with ${s.loadout.perks.join(', ')}`);
  await page.evaluate(() => { const t = document.querySelector('[data-testid="tutorial-skip"]'); if (t) t.click(); });

  // An empty tower spot: two houses, no tower.
  await page.evaluate(() => window.__oplot.giveGold(400));
  await tapAt(await spotOn(page, 'T1'));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(350);
  const offer = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="card"]');
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
    return {
      head: c.querySelector('h2').textContent, builds: [...c.querySelectorAll('button[data-testid^="build-"]')].map((b) => b.getAttribute('data-testid').slice(6)),
      text: c.innerText.replace(/\s+/g, ' '), tags: [...c.querySelectorAll('[data-testid="offer-perk"]')].map((e) => e.textContent.trim()),
      pics: [...c.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth > 0).map((i) => new URL(i.src).pathname.split('/').pop()),
      // The card is whole on the screen; with the longer word on the mages a phone's card scrolls, and every button of it comes into sight by that scroll.
      whole: inside(c) && [...c.querySelectorAll('button')].every((b) => { b.scrollIntoView({ block: 'nearest' }); return inside(b); }),
      outside: [inside(c) ? null : `the card ${JSON.stringify(c.getBoundingClientRect().toJSON())} in ${innerWidth}x${innerHeight}`, ...[...c.querySelectorAll('button')].map((b) => { b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return inside(b) ? null : `${b.dataset.testid}: ${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)}`; })].filter(Boolean),
      scrolls: [...c.querySelectorAll('*')].some((el) => el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)),
    };
  });
  await page.evaluate(() => { for (const el of document.querySelectorAll('[data-testid="card"] *')) if (el.scrollTop > 0) el.scrollTop = 0; });
  check(offer.builds.join() === 'mages,clerics', `the card of an empty tower spot offers the two houses and no tower: ${offer.builds.join(', ')}`);
  check(offer.head === 'Обитель' && !/Башня/.test(offer.head), `it is headed «${offer.head}», not «Башня»`);
  check(/Двое магов/.test(offer.text) && /Двое клириков/.test(offer.text) && offer.tags.length === 2 && offer.tags.every((t) => /Орден/.test(t)), `each is offered with its price, what its squad does and the perk that opened it (${offer.tags.join(', ')})`);
  check(offer.pics.some((p) => /building\.mages/.test(p)) && offer.pics.some((p) => /building\.clerics/.test(p)) && offer.whole, `with its own picture (${offer.pics.filter((p) => /building/.test(p)).join(', ')}); the card is whole on the screen${offer.scrolls ? ', and scrolls to its second house' : ''}${offer.outside.length ? ` — outside: ${offer.outside.join('; ')}` : ''}`);
  await shot('02-tower-spot');
  await press('[data-testid="build-mages"]');
  await page.waitForTimeout(500);
  s = await stateOf(page);
  const built = await page.evaluate((houses) => {
    const o = window.__oplot, b = o.game.battle, made = [];
    for (const [id, v] of Object.entries(houses)) if (!o.state.buildings[id] && b.session.dispatch({ type: 'build', spotId: id, variantId: v }).ok) made.push(`${id}=${v}`);
    for (const sp of b.world.land.spots) {
      if (sp.kind !== 'infantry' && sp.kind !== 'archers') continue;
      const v = sp.kind === 'infantry' ? 'shieldbearers' : b.world.content.buildings.archers.variants[0].id;
      if (b.session.dispatch({ type: 'build', spotId: sp.id, variantId: v }).ok) made.push(`${sp.id}=${v}`);
    }
    return { made, t1: o.state.buildings.T1?.variantId ?? null, towers: Object.values(o.state.buildings).filter((x) => x.kind === 'tower').map((x) => x.variantId), squads: Object.keys(o.state.squads).length };
  }, HOUSES);
  check(built.t1 === 'mages' && built.towers.length === 4 && built.towers.every((v) => v === 'mages' || v === 'clerics'), `a press builds the house; the four tower spots hold ${built.towers.join(', ')}; ${built.squads} squads in all`);
  await page.waitForTimeout(700);

  // The card of a house: named by its variant, raised like a barracks.
  await tapAt(await spotOn(page, 'T1'));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(350);
  const house = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="card"]');
    return { name: c.querySelector('h2').textContent, sub: c.querySelector('.card-title p').textContent, up: c.querySelectorAll('[data-testid="upgrade"]').length, text: c.innerText.replace(/\s+/g, ' ') };
  });
  check(house.name === 'Маги' && /^Обитель магов/.test(house.sub) && !/Башня/.test(house.text), `the card of the house: «${house.name}», «${house.sub}» — no «Башня» on it`);
  check(house.up === 1 && /Маг\. /.test(house.text), 'it tells of its squad and offers to raise the house, as a barracks does');
  await shot('03-house-card');
  await page.evaluate(() => window.__oplot.game.battle.closeCard());
  await page.waitForTimeout(300);

  // Eight squads: eight badges, each with the picture of its men, none on another; on a desk, a key for each.
  const badges = await page.evaluate((isTouch) => {
    const row = [...document.querySelectorAll('[data-testid^="squad-"]')].filter((e) => e.getAttribute('data-testid') !== 'squad-all');
    const all = [...document.querySelectorAll('[data-testid^="squad-"]')];
    const rects = all.map((e) => e.getBoundingClientRect());
    const inside = (r) => r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
    let clash = 0;
    for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i], b = rects[j];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) clash += 1;
    }
    // Nothing else of the screen lies on a badge: what is under its middle is the badge itself (the mark of the developer's page aside).
    const coveredBy = all.map((e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return (top && e.contains(top)) || top?.closest('[class*="dev"]') ? null : `${e.getAttribute('data-testid')} under ${top ? `${top.tagName.toLowerCase()}.${top.className}` : 'nothing'}`; }).filter(Boolean);
    const covered = coveredBy.length;
    const pic = (id) => { const i = document.querySelector(`[data-testid="squad-${id}"] img`); return i && i.complete && i.naturalWidth > 0 ? new URL(i.src).pathname.split('/').pop() : null; };
    return {
      ids: row.map((e) => e.getAttribute('data-testid').slice(6)), whole: rects.every(inside), clash, covered, coveredBy,
      rows: new Set(rects.map((r) => Math.round(r.top))).size, min: Math.min(...rects.map((r) => Math.min(r.width, r.height))),
      keys: row.map((e) => e.querySelector('.squad-key')?.textContent ?? '').join(''), mage: pic('T1'), cleric: pic('T2'),
      tints: [getComputedStyle(document.querySelector('[data-testid="squad-T1"]')).getPropertyValue('--tint'), getComputedStyle(document.querySelector('[data-testid="squad-T2"]')).getPropertyValue('--tint')],
      bottom: Math.max(...rects.map((r) => r.bottom)), isTouch,
    };
  }, touch);
  check(badges.ids.length === 8 && ['T1', 'T2', 'T3', 'T4'].every((id) => badges.ids.includes(id)), `eight squads have eight badges: ${badges.ids.join(' ')}`);
  check(/unit\.mage/.test(badges.mage ?? '') && /unit\.cleric/.test(badges.cleric ?? '') && badges.tints[0] !== badges.tints[1], `the houses' squads wear their own pictures and colours (${badges.mage}, ${badges.cleric}; ${badges.tints.join(' / ')})`);
  check(badges.whole && badges.clash === 0 && badges.covered === 0, `the row of badges is whole on the screen, none on another, nothing over them (${badges.rows} row${badges.rows > 1 ? 's' : ''}, down to ${Math.round(badges.bottom)} points; clashes ${badges.clash}, covered ${badges.covered}${badges.covered ? `: ${badges.coveredBy.join('; ')}` : ''})`);
  if (touch) check(badges.min >= 40, `on a phone the smallest badge is ${Math.round(badges.min)} points across: a finger's worth`);
  else {
    check(badges.keys === '12345678', `on a desk each badge shows its key: ${badges.keys}`);
    await page.keyboard.press('Digit8');
    await page.waitForTimeout(150);
    const eighth = await page.evaluate(() => window.__oplot.game.battle.store.state.selection.join());
    await page.keyboard.press('Digit5');
    await page.waitForTimeout(150);
    const fifth = await page.evaluate(() => window.__oplot.game.battle.store.state.selection.join());
    check(eighth === badges.ids[7] && fifth === badges.ids[4], `the key 8 chooses the eighth squad (${eighth}), the key 5 the fifth (${fifth})`);
    await page.keyboard.press('Digit5');
    await page.waitForTimeout(150);
  }
  await shot('04-eight-squads');

  // A squad's own house, tapped with the squad chosen: home, as with any barracks.
  await page.evaluate(() => { const b = window.__oplot.game.battle; window.__acts = []; const act = b.act.bind(b); b.act = (cmd) => { window.__acts.push(cmd.type); return act(cmd); }; });
  await (touch ? page.tap('[data-testid="squad-T1"]') : page.click('[data-testid="squad-T1"]'));
  await page.waitForTimeout(200);
  await tapAt(await spotOn(page, 'T1'));
  await page.waitForTimeout(400);
  const tap = await page.evaluate(() => ({ acts: window.__acts, toast: document.querySelector('[data-testid="toast"]')?.textContent ?? '', card: document.querySelectorAll('[data-testid="card"]').length, sel: window.__oplot.game.battle.store.state.selection.join() }));
  check(tap.acts.join() === 'squadHome' && /возвращается/.test(tap.toast), `a tap on the squad's own house sends it home, as a tap on any barracks does (commands: ${tap.acts.join(', ') || 'none'}; «${tap.toast}»)`);
  await page.evaluate(() => { const b = window.__oplot.game.battle; b.store.set({ selection: [] }); b.closeCard(); });

  // The night: marauders in packs and hounds, and enough of the rest to wound the men in front of the clerics.
  const start = await page.evaluate((day) => {
    const o = window.__oplot, b = o.game.battle;
    o.jumpToDay(day);
    o.setInvulnerable(true);
    b.speed = 0;
    const kinds = new Map();
    const kindOf = (id) => o.state.units.find((u) => u.id === id)?.kind ?? kinds.get(id);
    const seen = { chain: null, fireball: null, chains: 0, sheep: null, back: null, air: null, heal: null, healNow: null, healed: {}, landed: 0, bolts: 0, charged: 0, sheeped: 0, restored: 0, heals: 0, blessed: 0, gestures: 0, healSteps: 0 };
    const w = window.__order = { clock: 9_000_000, seen, bolts: new Set(), before: new Map(), kept: null, healedNow: [], gest: [] };
    b.session.onEvents((events) => {
      const st = o.state;
      for (const u of st.units) kinds.set(u.id, u.kind);
      for (const e of events) {
        if (e.type === 'unitShot' && kindOf(e.unitId) === 'mage') {
          w.bolts.add(e.projectileId);
          seen.bolts += 1;
          if (st.projectiles.find((p) => p.id === e.projectileId)?.sheep) { seen.charged += 1; if (w.wantAir && !seen.air) seen.air = { id: e.projectileId }; }
        }
        if (e.type === 'unitChained' && kindOf(e.unitId) === 'mage') {
          seen.chains += 1;
          // Those the one lightning hurt: their health is less than a step ago, or they are gone.
          const hurt = e.hitIds.filter((id) => { const u = st.units.find((x) => x.id === id); return w.before.has(id) && (!u || u.hp < w.before.get(id)); });
          const first = st.units.find((x) => x.id === e.hitIds[0]);
          if (hurt.length >= 2 && !seen.chain) seen.chain = { by: e.unitId, hit: e.hitIds.length, hurt: hurt.length, x: first?.x ?? 0, y: first?.y ?? 0, tick: st.tick };
        }
        if (e.type === 'projectileLanded' && w.bolts.has(e.projectileId)) {
          seen.landed += 1;
          // A fireball hurts the one it was thrown at and nobody beside.
          const hurt = e.hitIds.filter((id) => { const u = st.units.find((x) => x.id === id); return w.before.has(id) && (!u || u.hp < w.before.get(id)); });
          if (w.wantFireball && !seen.fireball && e.hitIds.length > 0) seen.fireball = { x: e.x, y: e.y, hurt: hurt.length, hit: e.hitIds.length, tick: st.tick };
        }
        if (e.type === 'unitSheeped') {
          seen.sheeped += 1;
          if (!seen.sheep && w.wantSheep) { const u = st.units.find((x) => x.id === e.unitId); if (u) { seen.sheep = { id: u.id, kind: u.kind, x: u.x, y: u.y, ticks: e.ticks, speed: u.speed, tick: st.tick }; w.kept = u.id; } }
        }
        if (e.type === 'unitRestored') {
          seen.restored += 1;
          if (seen.sheep && e.unitId === seen.sheep.id && !seen.back) { const u = st.units.find((x) => x.id === e.unitId); seen.back = { tick: st.tick, kind: u?.kind, x: u?.x, y: u?.y, hp: u?.hp }; w.kept = null; }
        }
        if (e.type === 'unitHealed') {
          seen.heals += 1;
          const by = e.source.unitId;
          w.healedNow.push(by);
          const u = st.units.find((x) => x.id === e.unitId);
          if (u) seen.healed[u.kind] = (seen.healed[u.kind] ?? 0) + 1;
          if (kindOf(by) === 'cleric' && u && u.kind !== 'cleric') {
            const h = { id: u.id, kind: u.kind, by, amount: e.amount, hp: u.hp, was: w.before.get(u.id), max: u.maxHp, x: u.x, y: u.y, tick: st.tick };
            if (!seen.heal) seen.heal = h;
            if (!seen.healNow) seen.healNow = h;
          }
        }
      }
    });
    b.session.dispatch({ type: 'startNight' });
    o.stepShown(0, w.clock);
    return { phase: o.state.phase, day: o.state.day };
  }, NIGHT);
  check(start.phase === 'night', `the night of day ${start.day} begins, the battle held to be stepped by hand`);

  // A chain lightning: with a crowd in reach, from the nearest on to the next and the next.
  let seen = await advance(page, 'chain', 2400, 0);
  check(seen.chain !== null, seen.chain ? `one lightning of a mage struck ${seen.chain.hit} enemies in a row and hurt ${seen.chain.hurt}; ${seen.chains} lightnings and ${seen.bolts} fireballs so far` : `no lightning hurt two at once (${seen.chains} lightnings, ${seen.bolts} fireballs)`);
  if (seen.chain) {
    const fx = await page.evaluate(() => {
      const v = window.__oplot.game.battle.scene, tex = v.scene.textures;
      const e = v.effects.filter((x) => x.type === 'chain').pop();
      const shown = v.stamps.filter((st) => st.visible && /^art\.fx\.(lightning|spark)/.test(st.texture.key));
      const streaks = shown.filter((st) => /lightning/.test(st.texture.key));
      return e ? { pts: e.pts.length, art: ['fx.lightning', 'fx.lightning.2', 'fx.lightning.3', 'fx.spark'].filter((k) => tex.exists(`art.${k}`)).length, streaks: streaks.length, sparks: shown.length - streaks.length, origin: streaks[0] ? [streaks[0].originX, streaks[0].originY] : null, long: streaks.map((st) => Math.round(st.displayWidth)) } : null;
    });
    check(fx !== null && fx.pts === seen.chain.hit + 1 && fx.art === 4 && fx.streaks >= seen.chain.hit && fx.sparks >= seen.chain.hit && fx.origin?.[0] === 0 && fx.origin?.[1] === 0.5,
      fx ? `it is drawn from the mage's hand through all ${fx.pts - 1} of them with the streaks of the art, each stretched from its left middle to the next (${fx.long.join(', ')} points long), and a spark on each struck (${fx.sparks})` : 'no lightning was drawn');
    await lookAt(page, seen.chain.x, seen.chain.y, touch ? 1.5 : 2.2);
    await page.evaluate(async () => { for (let i = 0; i < 3; i += 1) await new Promise((r) => requestAnimationFrame(() => r())); });
    await shot('05-chain-lightning');
  }
  // A fireball: thrown at one, and bursting on that one alone.
  await page.evaluate(() => { window.__order.wantFireball = true; });
  seen = await advance(page, 'fireball', 900, 0);
  check(seen.fireball !== null && seen.fireball.hit === 1, seen.fireball ? `a fireball lands on ${seen.fireball.hit} enemy and nobody beside it` : `no fireball landed on anyone (${seen.bolts} thrown)`);
  if (seen.fireball) {
    const fx = await page.evaluate(() => { const e = window.__oplot.game.battle.scene.effects.filter((x) => x.type === 'pic' && /fireburst/.test(x.key)).pop(); return e ? { key: e.key, w: e.w } : null; });
    check(fx !== null && fx.w <= 64 * 1.3, fx ? `it bursts with the picture of the art (${fx.key}), ${Math.round(fx.w)} points wide: no wider than a man` : 'no burst of the art was shown where it landed');
    await lookAt(page, seen.fireball.x, seen.fireball.y, touch ? 1.5 : 2.2);
    await page.evaluate(async () => { for (let i = 0; i < 3; i += 1) await new Promise((r) => requestAnimationFrame(() => r())); });
    await shot('05b-fireball-bursts');
  }
  // A charged bolt in the air, on the step it leaves the hand.
  await page.evaluate(() => { window.__order.wantAir = true; });
  seen = await advance(page, 'air', 2400, 0);
  const air = seen.air ? await page.evaluate((id) => {
    const o = window.__oplot, p = o.state.projectiles.find((x) => x.id === id);
    return p ? { x: p.x, y: p.y, charged: p.sheep !== undefined, key: o.game.battle.scene.scene.textures.exists('art.fx.fireball'), known: o.game.battle.scene.bolts.has(id) } : null;
  }, seen.air.id) : null;
  check(air !== null && air.key && air.charged && air.known, air ? 'a charged fireball is in the air, drawn with the picture of the art' : `no charged bolt was caught in the air (${seen.charged} loosed; noted: ${JSON.stringify(seen.air)}; in the air now: ${await page.evaluate(() => window.__oplot.state.projectiles.map((x) => `${x.id}${x.sheep ? '*' : ''}`).join(' '))})`);
  if (air) { await lookAt(page, air.x, air.y, touch ? 1.8 : 2.6); await page.waitForTimeout(500); await shot('06-charged-bolt'); }

  // An enemy becomes a sheep, and comes back.
  await page.evaluate(() => { window.__order.wantSheep = true; });
  seen = await advance(page, 'sheep', 2400, 3);
  check(seen.sheep !== null, seen.sheep ? `a ${seen.sheep.kind} is turned into a sheep for ${seen.sheep.ticks} steps` : `no enemy became a sheep (${seen.charged} charged bolts)`);
  if (seen.sheep) {
    const fig = await page.evaluate((id) => {
      const o = window.__oplot, f = o.game.battle.scene.units.get(id), u = o.state.units.find((x) => x.id === id);
      return f && u ? { worn: f.worn, still: f.still.key, walk: f.walk?.key ?? null, strike: f.strike !== null, kind: u.kind, side: u.side, eff: u.effects.map((e) => e.kind), x: u.x, y: u.y, attacking: u.attacking === true } : null;
    }, seen.sheep.id);
    check(fig !== null && fig.worn === 'sheep' && /unit\.sheep$/.test(fig.still) && /unit\.sheep\.walk/.test(fig.walk ?? '') && !fig.strike,
      fig ? `it is drawn as a sheep (${fig.still}, walking by ${fig.walk}) and has no blow to show; its kind is still ${fig.kind}, its side ${fig.side}` : 'the sheep has no figure');
    if (fig) { await lookAt(page, fig.x, fig.y, touch ? 2 : 3); await page.waitForTimeout(500); await shot('07-sheep'); }
    seen = await advance(page, 'back', 400, 0);
    check(seen.back !== null && seen.back.kind === seen.sheep.kind, seen.back ? `${seen.back.tick - seen.sheep.tick} steps later it is itself again (the check kept it alive meanwhile)` : 'it did not come back');
    if (seen.back) {
      const again = await page.evaluate((id) => { const f = window.__oplot.game.battle.scene.units.get(id); return f ? { worn: f.worn, still: f.still.key, puffs: window.__oplot.game.battle.scene.effects.filter((e) => e.type === 'puff').length } : null; }, seen.sheep.id);
      check(again !== null && again.worn === seen.sheep.kind && !/sheep/.test(again.still), again ? `and wears its own pictures (${again.still}); a clap of smoke marks the change (${again.puffs} on the field)` : 'it has no figure after coming back');
      await page.waitForTimeout(300);
      await shot('08-back-from-a-sheep');
    }
  }

  // A cleric mends a wounded soldier.
  // With the mages' two spells few of ours are hurt on this night: the check wounds the soldiers who stand by the clerics, as an enemy would have.
  const wounded = await page.evaluate(() => {
    const o = window.__oplot, st = o.state;
    window.__order.seen.healNow = null;
    const clerics = st.units.filter((u) => u.kind === 'cleric');
    const near = st.units.filter((u) => u.side === 'ally' && u.soldier && u.kind !== 'cleric' && clerics.some((c) => Math.hypot(c.x - u.x, c.y - u.y) < 3.5));
    for (const u of near) u.hp = Math.max(1, u.maxHp * 0.5);
    return near.length;
  });
  console.log(`  (${wounded} soldiers by the clerics wounded by the check)`);
  seen = await advance(page, 'healNow', 3000, 3);
  seen.heal = seen.healNow;
  check(seen.heal !== null, seen.heal ? `a cleric mends a wounded ${seen.heal.kind}: +${Math.round(seen.heal.amount * 10) / 10}, to ${Math.round(seen.heal.hp)} of ${seen.heal.max}` : `no cleric mended a soldier other than a cleric (${seen.heals} mendings in all: ${JSON.stringify(seen.healed)}; the night is ${seen.phase})`);
  if (seen.heal) {
    const fx = await page.evaluate(([id, by]) => {
      const o = window.__oplot, v = o.game.battle.scene;
      const f = v.units.get(id), c = v.units.get(by), u = o.state.units.find((x) => x.id === by);
      return {
        mark: f && f.healedAt > 0 ? Math.max(...v.effects.map((e) => e.t0), f.healedAt) - f.healedAt : null, light: v.effects.some((e) => e.type === 'pic' && /fx\.heal/.test(e.key)), gesture: c ? v.figureStatus(by) : null, hit: c?.strike?.hit ?? null,
        attacking: u?.attacking === true, clericStill: c?.still.key ?? null,
        blessed: o.state.units.filter((x) => x.side !== 'enemy' && x.effects.some((e) => e.kind === 'blessed')).length,
      };
    }, [seen.heal.id, seen.heal.by]);
    check(fx.light && fx.mark !== null && fx.mark < 650, `a light of the art rises over the one mended and the mark of it stands over his head (${Math.round(fx.mark ?? -1)} ms since)`);
    check(fx.gesture?.sheet === 'strike' && /unit\.cleric$/.test(fx.clericStill ?? ''), `the cleric makes his gesture from the sheet of the art (frame ${fx.gesture?.frame} of it now, the frame of the mending is ${fx.hit}) though the game never says he strikes (attacking: ${fx.attacking})`);
    check(fx.blessed > 0, `${fx.blessed} of ours stand under the clerics' blessing, each with its small gold sign`);
    await lookAt(page, seen.heal.x, seen.heal.y, touch ? 2 : 3);
    await page.waitForTimeout(500);
    await shot('09-cleric-mends');
  }
  // On the step of each mending: the cleric's sheet shows the frame of the mending, to within one.
  const gest = await page.evaluate(() => window.__order.gest);
  const onHit = gest.filter((g) => g.sheet === 'strike' && Math.abs(g.frame - g.hit) <= 1).length;
  check(gest.length > 0 && onHit >= gest.length - 1, `on the step of a mending the cleric shows that frame of his sheet, to within one: ${gest.map((g) => `${g.sheet} ${g.frame}`).join(', ') || 'none seen'} (the frame is ${gest[0]?.hit})`);

  // The whole land at night, with the houses lit.
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(400);
  await page.evaluate(async () => { const o = window.__oplot, w = window.__order; for (let i = 0; i < 50 && o.state.phase === 'night'; i += 1) { w.clock += 1000 / 30; o.stepShown(1, w.clock); await new Promise((r) => requestAnimationFrame(() => r())); } });
  await page.waitForTimeout(400);
  await shot('10-whole-night');
  const tally = await page.evaluate(() => { const o = window.__oplot; o.stepShown(0, null); return window.__order.seen; });
  console.log(`  (over the watched part of the night: ${tally.bolts} bolts, ${tally.charged} charged, ${tally.sheeped} sheep, ${tally.restored} came back, ${tally.heals} mendings)`);

  // «Как играть» tells of the order's men with the perks.
  await page.evaluate(() => window.__oplot.game.battle.openHelp?.());
  if (await count(page, 'help') === 0) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); if (await count(page, 'pause-help') > 0) await press('[data-testid="pause-help"]'); }
  await page.waitForTimeout(400);
  if (await count(page, 'help') > 0) {
    const help = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="help-order"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      return { lines: [...el.querySelectorAll('li p')].map((p) => p.textContent), pics: [...el.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth > 0).length, keys: document.querySelector('[data-testid="help"]').innerText.includes('1–9') };
    });
    check(help !== null && help.lines.length === 4 && /Маги/.test(help.lines[0]) && /молни/.test(help.lines[0]) && /огненным шаром/.test(help.lines[0]) && /Клирики/.test(help.lines[1]) && /Берсерки/.test(help.lines[2]) && /Овца/.test(help.lines[3]) && help.pics === 4, help ? `«Как играть» tells of the mages, the clerics and the sheep, each by its picture; the squads' keys are 1–9 there: ${help.keys}` : '«Как играть» has no lines of the order');
    await page.waitForTimeout(300);
    await shot('11-help');
  } else check(false, '«Как играть» could not be opened over the battle');
  await context.close();
}

/** The land of the march turns the perk off: the towers are offered there as without it, and the screen of the perks says so. */
async function onTheMarch(browser, url) {
  console.log('\n«Орден» on the land of the march (desk)');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'order-march');
  await load(page, url, 'full', '&loadout=1');
  await page.click('[data-testid="land-serpentine"] [data-testid="play"], [data-testid="land-serpentine"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  const idle = await page.evaluate(() => document.querySelector('[data-testid="perk-order"] [data-testid="off-here"]')?.textContent ?? '');
  check(/выключен/.test(idle), `on the screen of the perks before a battle there, «Орден» is marked as switched off: «${idle}»`);
  await page.click('[data-testid="perk-order"]');
  await page.waitForTimeout(200);
  const pressed = await page.evaluate(() => ({ on: document.querySelector('[data-testid="perk-order"]').classList.contains('is-on'), said: document.querySelector('[data-testid="off-refused"]')?.textContent ?? '' }));
  check(!pressed.on && /Орден/.test(pressed.said) && /выключен/.test(pressed.said), `a press does not take it, and a line says why: «${pressed.said}»`);
  await page.screenshot({ path: `${SHOTS}/order-desk-12-march-loadout.png` });
  await page.click('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    const spot = b.world.land.spots.find((x) => x.kind === 'tower');
    o.giveGold(100);
    const house = b.session.dispatch({ type: 'build', spotId: spot.id, variantId: 'mages' });
    const tower = b.session.dispatch({ type: 'build', spotId: spot.id, variantId: 'arrowtower' });
    return { perks: o.state.loadout.perks, house: house.ok, tower: tower.ok, spot: spot.id };
  });
  check(!r.perks.includes('order') && !r.house && r.tower, `the battle begins without it (${r.perks.join(', ') || 'no perks'}): a house is refused, a tower is built on ${r.spot}`);
  await context.close();
}

export async function order(browser, url) {
  await play(browser, url, false);
  await play(browser, url, true);
  await onTheMarch(browser, url);
}
