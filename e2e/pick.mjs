// A squad is chosen by a press on any of its soldiers, on a desk and on a phone: the same state as a
// press on its badge. A press on a man of another squad switches to it and gives no order; the ground
// is still an order; by day a building wins over a man standing before it unless the press is clearly
// on the man, by night the man wins; a pointer over a man outlines his squad (desk).
import { SEED, SHOTS, check, openPage } from './lib.mjs';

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

/** What the check reads of the battle. */
const seen = (page) => page.evaluate(() => {
  const o = window.__oplot, b = o.game.battle;
  return {
    selection: [...b.store.state.selection], card: b.store.state.card, phase: o.state.phase,
    posts: Object.fromEntries(Object.entries(o.state.squads).map(([id, s]) => [id, `${s.post.x.toFixed(2)},${s.post.y.toFixed(2)}`])),
    modes: Object.fromEntries(Object.entries(o.state.squads).map(([id, s]) => [id, s.mode])),
    badges: [...document.querySelectorAll('[data-testid^="squad-"].is-chosen')].map((e) => e.dataset.testid.slice(6)),
    hover: b.scene.hoverSquad ?? null,
  };
});

/** The middle of the body of a soldier of the squad on the page: the one farthest from the men of other squads and from the king. */
const manOf = (page, squad) => page.evaluate((id) => {
  const o = window.__oplot;
  const mine = o.state.units.filter((u) => u.soldier && u.soldier.squad === id && u.hp > 0);
  const others = o.state.units.filter((u) => u.side === 'ally' && u.hp > 0 && !(u.soldier && u.soldier.squad === id));
  let best = null, far = -1;
  for (const u of mine) {
    const d = Math.min(...others.map((x) => Math.hypot(x.x - u.x, x.y - u.y)), 99);
    if (d > far) { far = d; best = u; }
  }
  return best ? { ...o.screenOfCell(best.x, best.y - 0.4), cell: { x: best.x, y: best.y }, alone: far } : null;
}, squad);

async function play(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\na squad chosen by a press on its soldier (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `pick-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/pick-${tag}-${name}.png` });
  const tapAt = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await (touch ? page.tap('[data-testid="land-greenford"] [data-testid="play"]') : page.click('[data-testid="land-greenford"] [data-testid="play"]'));
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);
  // Two squads apart from each other, and a tower for a man to stand before.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(600);
    for (const [spotId, variantId] of [['BI1', 'spearmen'], ['BA1', 'bowmen'], ['T1', 'arrowtower']]) b.act({ type: 'build', spotId, variantId });
    b.closeCard();
  });
  const where = await page.evaluate(() => { const st = window.__oplot.state; const u = st.units.filter((x) => x.soldier); return { x: u.reduce((a, x) => a + x.x, 0) / u.length, y: u.reduce((a, x) => a + x.y, 0) / u.length, n: u.length }; });
  await lookAt(page, where.x, where.y, touch ? 1.5 : 1.25);
  await page.waitForTimeout(700);
  let s = await seen(page);
  check(s.phase === 'day' && s.selection.length === 0 && where.n > 0, `two squads stand by their houses (${where.n} men), none chosen`);

  // A press on a man: his squad, as by its badge.
  let man = await manOf(page, 'BI1');
  if (!touch) {
    await page.mouse.move(man.x, man.y);
    await page.waitForTimeout(250);
    s = await seen(page);
    const cursor = await page.evaluate(() => document.querySelector('canvas').parentElement.style.cursor || getComputedStyle(document.querySelector('canvas').parentElement).cursor);
    check(s.hover === 'BI1' && cursor === 'pointer', `the pointer over a soldier outlines his squad and shows a hand (${s.hover}, ${cursor})`);
    await shot('01-hover');
  }
  await tapAt(man);
  await page.waitForTimeout(250);
  s = await seen(page);
  check(s.selection.join() === 'BI1' && s.badges.join() === 'BI1' && s.card === null, `a press on a spearman chooses his squad, and its badge is lit (${s.selection.join()}; badge ${s.badges.join()})`);
  await shot('02-chosen');
  const before = s.posts;

  // A press on a man of another squad switches; nobody is sent anywhere.
  man = await manOf(page, 'BA1');
  await tapAt(man);
  await page.waitForTimeout(250);
  s = await seen(page);
  check(s.selection.join() === 'BA1' && s.badges.join() === 'BA1', `a press on a bowman switches to his squad (${s.selection.join()})`);
  check(s.posts.BI1 === before.BI1 && s.posts.BA1 === before.BA1, 'and it is no order: both squads keep their posts');
  await shot('03-switched');

  // The ground is an order as before, and the choice stays.
  const ground = await page.evaluate(() => { const o = window.__oplot; const p = o.state.squads.BA1.post; return { ...o.screenOfCell(p.x + 2.5, p.y + 1.5), cell: { x: p.x + 2.5, y: p.y + 1.5 } }; });
  await tapAt(ground);
  await page.waitForTimeout(250);
  s = await seen(page);
  check(s.posts.BA1 !== before.BA1 && s.posts.BI1 === before.BI1 && s.selection.join() === 'BA1', `a press on the ground still sends the chosen squad there (${before.BA1} → ${s.posts.BA1})`);
  // A man of the squad chosen is a place like any other: the order goes, the choice stays.
  // The day goes on a little: the men walk to their new post.
  await page.evaluate(() => { const o = window.__oplot; o.stepShown(120, null); });
  await page.waitForTimeout(300);
  man = await manOf(page, 'BA1');
  const was = s.posts.BA1;
  await tapAt(man);
  await page.waitForTimeout(250);
  s = await seen(page);
  check(s.selection.join() === 'BA1' && s.posts.BA1 !== was, 'a press on a man of the squad chosen is an order to stand there, not a change of choice');
  // The badge takes the choice off, as ever.
  await (touch ? page.tap('[data-testid="squad-BA1"]') : page.click('[data-testid="squad-BA1"]'));
  await page.waitForTimeout(200);
  s = await seen(page);
  check(s.selection.length === 0, 'the badge lets the squad go');

  // A man before a building, by day: the building's card unless the press is clearly on the man.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    const r = b.world.land.spots.find((x) => x.id === 'T1');
    b.session.dispatch({ type: 'squadHold', squads: ['BI1'], x: r.x + 0.5, y: r.y + 1.0 });
    o.stepShown(400, null);
  });
  const tower = await page.evaluate(() => { const r = window.__oplot.game.battle.world.land.spots.find((x) => x.id === 'T1'); return { x: r.x + 0.5, y: r.y + 0.5 }; });
  await lookAt(page, tower.x, tower.y, touch ? 1.6 : 1.3);
  await page.waitForTimeout(600);
  // The point of the tower's body farthest from every man, and a man who stands on the tower's own area.
  const spots = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, cam = b.scene.camera;
    const r = b.world.land.spots.find((x) => x.id === 'T1');
    const size = cam.cellSize();
    const men = o.state.units.filter((u) => u.soldier && u.hp > 0);
    const bodyD = (u, x, y) => Math.hypot((u.x - x) * size.w, (u.y - 0.4 - y) * size.h);
    let free = null, far = -1;
    for (let y = r.y - 0.6; y <= r.y + 0.95; y += 0.05) for (let x = r.x + 0.05; x <= r.x + 0.95; x += 0.05) {
      const d = Math.min(...men.map((u) => bodyD(u, x, y)));
      if (d > far) { far = d; free = { x, y }; }
    }
    const reach = { minW: 48 / size.w, minH: 48 / size.h };
    const on = men.filter((u) => u.soldier.squad === 'BI1').map((u) => ({ u, x: u.x, y: u.y - 0.4 }))
      .filter((m) => Math.abs(m.x - (r.x + 0.5)) <= Math.max(1, reach.minW) / 2 && m.y >= r.y + 0.5 - Math.max(1, reach.minH) / 2 - 0.7 && m.y <= r.y + 0.5 + Math.max(1, reach.minH) / 2)
      // Not over the plot itself: a press there is the building's whoever stands on it.
      .filter((m) => !(m.x >= r.x && m.x <= r.x + 1 && m.y >= r.y && m.y <= r.y + 1))[0] ?? null;
    const plot = men.map((u) => ({ x: u.x, y: u.y - 0.4 })).filter((m) => m.x >= r.x + 0.05 && m.x <= r.x + 0.95 && m.y >= r.y + 0.05 && m.y <= r.y + 0.95)[0] ?? null;
    return { free: free ? { ...o.screenOfCell(free.x, free.y), far } : null, man: on ? o.screenOfCell(on.x, on.y) : null, plot: plot ? o.screenOfCell(plot.x, plot.y) : null, cell: size.w };
  });
  check(spots.man !== null && spots.free !== null, `a spearman stands on the tower's own area (a cell is ${Math.round(spots.cell)} points wide; the freest point of the tower is ${Math.round(spots.free?.far ?? 0)} points from any man)`);
  if (spots.man && spots.free) {
    await tapAt(spots.free);
    await page.waitForTimeout(350);
    s = await seen(page);
    check(s.phase === 'day' && s.card === 'T1' && s.selection.length === 0, `by day a press on the tower beside the man opens the tower's card (card ${s.card}, chosen ${s.selection.join() || 'none'})`);
    await shot('04-day-building-wins');
    await page.evaluate(() => window.__oplot.game.battle.closeCard());
    await page.waitForTimeout(200);
    await tapAt(spots.man);
    await page.waitForTimeout(350);
    s = await seen(page);
    check(s.selection.join() === 'BI1' && s.card === null, `a press clearly on the man chooses his squad and opens no card (chosen ${s.selection.join() || 'none'}, card ${s.card})`);
    await shot('05-day-man-wins');
    await page.evaluate(() => window.__oplot.game.battle.pickSquad('BI1'));
    await page.waitForTimeout(150);
    if (spots.plot) {
      await tapAt(spots.plot);
      await page.waitForTimeout(350);
      s = await seen(page);
      check(s.card === 'T1' && s.selection.length === 0, `a press on a man whose body is over the plot itself is the building's by day (card ${s.card})`);
      await page.evaluate(() => window.__oplot.game.battle.closeCard());
    } else console.log('  (no man stands over the plot itself: that rule is left to the unit test)');
  }

  // By night: the man wins over the building, beside him as well.
  await page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1500);
  const night = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, size = b.scene.camera.cellSize();
    const u = o.state.units.filter((x) => x.soldier && x.soldier.squad === 'BI1' && x.hp > 0)[0];
    return u ? { ...o.screenOfCell(u.x, u.y - 0.4), cell: size.w, phase: o.state.phase } : null;
  });
  if (night) {
    await tapAt(night);
    await page.waitForTimeout(300);
    s = await seen(page);
    check(night.phase === 'night' && s.selection.join() === 'BI1' && s.card === null, `by night, with the whole land in sight (a cell ${Math.round(night.cell)} points), a press on a spearman by the tower chooses his squad (${s.selection.join() || 'none'})`);
    await shot('06-night');
  } else check(false, 'no spearman is left to press by night');
  await context.close();
}

export async function pick(browser, url) {
  for (const touch of [false, true]) await play(browser, url, touch);
}
