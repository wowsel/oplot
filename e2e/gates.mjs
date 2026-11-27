// The gates as the player is told of them: on the scouts' list every row begins with the badge of
// its side in the gate's own colour and is grouped by surge; no gate is shown by its id; on the
// field each gate has its banner and its plate with the enemies' pictures — by day who comes
// tonight, by night the next surge with its countdown. The three lands, the desk and the phone.
import { SHOTS, check, count, load, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
/** The plates on the field in the last frame, and whether any two lie on each other. */
const plates = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const all = o.game.battle.scene.platesShown.map((p) => ({ x0: p.x0, y0: p.y0, w: p.w, h: p.h, young: p.young, tail: p.tail, faded: p.faded }));
  // A plate in full colour with the feet of a figure under it: there must be none.
  let covers = 0;
  for (const u of o.state.units) {
    if (u.hp <= 0) continue;
    const at = o.screenOfCell(u.x, u.y);
    for (const p of all) if (!p.faded && at.x > p.x0 && at.x < p.x0 + p.w && at.y > p.y0 && at.y < p.y0 + p.h) covers += 1;
  }
  let clash = 0;
  for (let i = 0; i < all.length; i += 1) for (let j = 0; j < i; j += 1) {
    const a = all[i], b = all[j];
    if (a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w && a.y0 < b.y0 + b.h && b.y0 < a.y0 + a.h) clash += 1;
  }
  const lanes = new Set(o.state.units.filter((u) => u.side === 'enemy' && u.hp > 0).map((u) => u.enemy.lane));
  return { n: all.length, clash, covers, faded: all.filter((p) => p.faded).length, young: all.filter((p) => p.young).length, counted: all.filter((p) => / с$/.test(p.tail)).length, bare: all.filter((p) => !p.young && !/ с$/.test(p.tail)).length, lanes: lanes.size, inScreen: all.every((p) => p.x0 >= 0 && p.y0 >= 0 && p.x0 + p.w <= innerWidth && p.y0 + p.h <= innerHeight) };
});
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));

async function look(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe gates: badges, banners and plates (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `gates-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/gates-${tag}-${name}.png` });
  await load(page, url);
  for (const land of ['greenford', 'stonepass', 'serpentine']) {
    const sel = `[data-testid="land-${land}"]`;
    await press(page, `${sel} [data-testid="${await page.locator(`${sel} [data-testid="play"]`).count() > 0 ? 'play' : 'new-battle'}"]`, touch);
    await page.waitForTimeout(700);
    // The first night: the list is a row and its title.
    if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
    await page.waitForTimeout(400);
    const one = await page.evaluate(() => ({ rows: document.querySelectorAll('[data-testid="scout"] [data-gate]').length, h: document.querySelector('[data-testid="scout"]').getBoundingClientRect().height, gates: new Set(window.__oplot.game.battle.surges.flatMap((s) => s.gates.map((g) => g.gateId))).size }));
    check(one.rows === one.gates && one.h <= 50 + one.rows * 40, `${land}, day 1: ${one.rows} row(s) for the ${one.gates} gate(s) of the night, the list ${Math.round(one.h)} points tall`);
    await shot(`${land}-0-day-1-scouts`);
    // The busiest night of the land's first six: the list is at its longest there.
    const day = await page.evaluate(() => {
      const o = window.__oplot;
      const nights = o.game.battle.world.land.nights;
      let best = 1;
      for (let n = 1; n <= 6; n += 1) if (new Set(nights[n - 1].map((w) => w.gateId)).size > new Set(nights[best - 1].map((w) => w.gateId)).size) best = n;
      if (best > 1) o.jumpToDay(best);
      return best;
    });
    await page.evaluate(() => window.__oplot.game.battle.scene.camera.overview());
    await page.waitForTimeout(1600);
    if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
    await page.waitForTimeout(300);
    const list = await page.evaluate(() => {
      const o = window.__oplot;
      const rows = [...document.querySelectorAll('[data-testid="scout"] [data-gate]')];
      return {
        ids: o.game.battle.world.land.gates.map((g) => g.id),
        gates: [...new Set(rows.map((r) => r.getAttribute('data-gate')))],
        text: document.querySelector('[data-testid="scout"]').innerText,
        badges: rows.map((r) => { const b = r.querySelector('[data-testid="gate-badge"]'); return b ? { side: b.getAttribute('data-side'), arrow: b.querySelector('i').textContent, color: getComputedStyle(b.querySelector('i')).backgroundColor, name: b.innerText.replace(/\s+/g, ' ').trim() } : null; }),
        rowGates: rows.map((r) => r.getAttribute('data-gate')),
        // What each row counts, kind by kind, against all who come through that gate in the night.
        sums: rows.map((r) => {
          const id = r.getAttribute('data-gate');
          const said = [...r.querySelectorAll('.scout-foe')].reduce((n, f) => n + (Number.parseInt(f.textContent, 10) || 0), 0);
          const come = o.game.battle.surges.reduce((n, s) => n + s.gates.filter((g) => g.gateId === id).reduce((k, g) => k + g.total, 0), 0);
          return said === come && come > 0;
        }),
        height: document.querySelector('[data-testid="scout"]').getBoundingClientRect().height,
        rowHeights: rows.map((r) => r.getBoundingClientRect().height),
        // A road that opens tonight has a line of its own under the rows.
        roadLines: [...document.querySelectorAll('[data-testid="scout"] [data-testid="scout-road"]')].reduce((h, p) => h + p.getBoundingClientRect().height + 4, 0),
        pictures: [...document.querySelectorAll('[data-testid="scout"] .scout-foe')].every((f) => f.querySelector('.scout-pic') !== null),
        fits: (() => { const r = document.querySelector('[data-testid="scout"]').getBoundingClientRect(); return r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5; })(),
        surges: o.game.battle.surges.length,
      };
    });
    check(!/[a-z]{3,}/i.test(list.text), `${land}, day ${day}: the scouts' list is in Russian, no gate is shown by its id (${list.gates.join(', ')})`);
    check(list.badges.length > 0 && list.badges.every((b) => b !== null && /[←→↑↓]/.test(b.arrow) && b.name.length > 2), `every row begins with the badge of its side: ${[...new Set(list.badges.map((b) => b && `${b.arrow} ${b.name.slice(2)}`))].join(', ')}`);
    const colorOf = new Map(list.badges.map((b, i) => [b?.name, b?.color]));
    check(new Set(colorOf.values()).size === colorOf.size, `each gate has a colour of its own (${colorOf.size} gates on the list)`);
    const inOrder = list.ids.filter((id) => list.rowGates.includes(id));
    check(list.rowGates.length === new Set(list.rowGates).size && list.rowGates.join() === inOrder.join() && list.sums.every(Boolean) && list.pictures,
      `the list sums the night up: one row for each gate, in the land's order (${list.rowGates.join(', ')}), every kind counted over all ${list.surges} waves, with its picture`);
    check(!/накат|волн|\d:\d\d/i.test(list.text) && list.height <= (touch ? 30 : 40) + list.rowHeights.reduce((a, b) => a + b, 0) + list.roadLines + 30,
      `no waves and no seconds on it, and it is as tall as its rows${list.roadLines > 0 ? ' and the line of the road that opens' : ''}: ${Math.round(list.height)} points for ${list.rowGates.length} rows (${list.rowHeights.map((h) => Math.round(h)).join(', ')})`);
    check(list.fits, 'the list fits the screen');
    await shot(`${land}-1-day-scouts`);
    // A row touched makes its gate beat on the field.
    const first = page.locator('[data-testid="scout"] [data-gate]').first();
    if (touch) await first.tap(); else await first.hover();
    const pulsed = await page.evaluate(() => window.__oplot.game.battle.scene.pulsed?.gateId ?? null);
    check(pulsed === list.gates[0], `a row of the list touched makes its gate beat on the field (${pulsed})`);
    await press(page, '[data-testid="scout-toggle"]', touch);
    await page.waitForTimeout(1600);
    const byDay = await plates(page);
    check(byDay.n === list.gates.length && byDay.clash === 0 && byDay.inScreen, `by day every gate of the night has its plate (${byDay.n}), none on another, all on the screen`);
    await shot(`${land}-2-day-plates`);

    // By night, close to the king: the plates of the next surge stand at the edge of the screen, with a countdown.
    await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));
    // The night is young: the plates of the first surge beat, and there is no other mark for it.
    await page.waitForFunction(() => window.__oplot.state.phase === 'night' && window.__oplot.state.tick >= 20);
    await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
    await page.waitForTimeout(900);
    const young = await plates(page);
    const firstGates = await page.evaluate(() => window.__oplot.game.battle.surges[0]?.gates.length ?? 0);
    const early = await page.evaluate(() => window.__oplot.state.tick);
    if (early < 150) {
      check(young.young >= 1 && young.young <= firstGates && young.bare === 0 && young.clash === 0 && young.inScreen, `as the night begins the plates of its first enemies beat (${young.young} of ${young.n}; the surge has ${firstGates} gates), none on another`);
      await shot(`${land}-3-night-opening`);
    } else console.log(`  (${land}: the night was ${early} steps old before it was looked at)`);
    await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });
    const mark = await page.evaluate(() => {
      const o = window.__oplot;
      // To three seconds before the second surge.
      const second = o.game.battle.surges[1];
      if (second) o.runUntil((st) => st.phase !== 'night' || st.tick >= second.atTick - 100, 6000);
      return { has: Boolean(second), marked: o.game.battle.scene.surge?.gates.map((g) => g.gateId) ?? [], tick: o.state.tick };
    });
    // Three seconds of the battle are left till it comes: the battle stands while it is looked at.
    await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
    await page.waitForTimeout(1500);
    mark.marked = await page.evaluate(() => window.__oplot.game.battle.scene.surge?.gates.map((g) => g.gateId) ?? []);
    const s = await stateOf(page);
    if (mark.has && s.phase === 'night') {
      check(mark.marked.length > 0 && await count(page, 'surge') === 1 && await count(page, 'surge-gates') === 1, `by night the next surge is marked at its gates (${mark.marked.join(', ')}) and counted down at the top`);
      const byNight = await plates(page);
      check(byNight.counted === mark.marked.length && byNight.clash === 0 && byNight.inScreen && byNight.covers === 0, `every gate of the surge has a plate with its countdown (${byNight.counted}), ${byNight.n - byNight.counted} more for enemies out of sight; none lies on another`);
      await shot(`${land}-4-night-plates`);
      await page.evaluate(() => window.__oplot.game.battle.overview());
      await page.waitForTimeout(1800);
      await shot(`${land}-5-night-whole-land`);
      // A fight by a gate with the whole land in sight: the gate's plate stands beside the road, and
      // one that a figure walks under goes faint.
      const fight = await page.evaluate(() => {
        const o = window.__oplot;
        o.setInvulnerable(true);
        o.game.battle.speed = 1;
        const gates = o.game.battle.world.land.gates;
        const by = (st) => st.units.filter((u) => u.side === 'enemy' && u.hp > 0 && gates.some((g) => Math.hypot(u.x - g.x, u.y - g.y) < 5)).length;
        o.runUntil((st) => st.phase !== 'night' || (by(st) >= 2 && o.game.battle.surges.some((sg) => sg.atTick > st.tick)), 6000);
        o.game.battle.speed = 0;
        return { by: by(o.state), phase: o.state.phase };
      });
      await page.waitForTimeout(1500);
      const atGate = await plates(page);
      if (fight.phase === 'night' && fight.by >= 2) {
        check(atGate.covers === 0 && atGate.clash === 0, `with ${fight.by} enemies by a gate no plate in full colour lies on a figure (${atGate.n} plates, ${atGate.faded} gone faint)`);
        await shot(`${land}-6-night-fight-at-gate`);
      } else console.log(`  (${land}: no moment with enemies by a gate and a wave to come was found)`);
    } else console.log(`  (${land}: the night was over before its second surge)`);
    await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });
    await press(page, '[data-testid="pause-button"]', touch);
    await page.waitForSelector('[data-testid="pause"]');
    await press(page, '[data-testid="pause-to-lands"]', touch);
    await page.waitForSelector('[data-testid="lands"]');
  }
  await context.close();
}

/**
 * The king is down: a small plate in a corner says so and counts the seconds. The middle of the
 * screen stays clear and takes every press — a squad is still sent where the player points — and the
 * whole land is still a key or a button away.
 */
async function kingDown(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe king is down: a plate in the corner, the field left free (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `king-down-${tag}`);
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(700);
  const size = touch ? PHONE.viewport : DESK.viewport;
  // A barracks to command, a castle that holds, and a king who walks into the enemy until he falls.
  const fell = await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    o.jumpToDay(4);
    o.giveGold(200);
    const spot = o.game.battle.world.land.spots.find((sp) => sp.kind === 'infantry');
    o.game.battle.act({ type: 'build', spotId: spot.id, variantId: 'spearmen' });
    o.game.battle.session.dispatch({ type: 'startNight' });
    o.game.battle.runWith((st) => {
      if (st.phase !== 'night') return null;
      const king = st.units.find((u) => u.id === 0);
      if (!king) return null;
      let foe = null, near = Infinity;
      for (const u of st.units) {
        if (u.side !== 'enemy' || u.hp <= 0) continue;
        const d = Math.hypot(u.x - king.x, u.y - king.y);
        if (d < near) { near = d; foe = u; }
      }
      if (!foe || near < 0.5) return [{ type: 'move', x: 0, y: 0 }];
      return [{ type: 'move', x: (foe.x - king.x) / near, y: (foe.y - king.y) / near }];
    }, 9000);
    const st = o.state;
    return { down: st.phase === 'night' && !st.units.some((u) => u.id === 0), wait: st.king.respawnTicks, squad: spot.id };
  });
  if (!fell.down) {
    check(false, `the king was to fall on night 4 and did not (${JSON.stringify(fell)})`);
    await context.close();
    return;
  }
  // The battle stands while the plate is looked at: the seconds would run out.
  await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(([w, h]) => {
    const el = document.querySelector('[data-testid="king-down"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const hits = (sel) => [...document.querySelectorAll(sel)].some((o) => { const q = o.getBoundingClientRect(); return q.width > 0 && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom; });
    // What a press would land on, at the middle of the screen and round it.
    const free = [[0.5, 0.5], [0.35, 0.45], [0.65, 0.45], [0.5, 0.3], [0.5, 0.65]].every(([fx, fy]) => document.elementFromPoint(w * fx, h * fy)?.tagName === 'CANVAS');
    return {
      box: { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) },
      text: el.innerText.replace(/\s+/g, ' ').trim(), count: document.querySelectorAll('[data-testid="king-countdown"]').length,
      events: getComputedStyle(el).pointerEvents, free,
      // Nothing else of the battle's panels under it: the numbers on top, the squads, the news, the buttons, the joystick.
      onOthers: hits('.topbar .chip') || hits('[data-testid="squads"] button') || hits('[data-testid="news"]') || hits('[data-testid="ability"]') || hits('[data-testid="whole-map"]') || hits('[data-testid="stick"]') || hits('[data-testid="pause-button"]'),
      veil: document.querySelectorAll('.king-veil').length,
    };
  }, [size.width, size.height]);
  check(seen !== null && seen.count === 1 && /\d+ с/.test(seen.text), `the fall is said with its countdown: «${seen?.text}»`);
  check(seen !== null && seen.box.right <= size.width * 0.3 && seen.box.bottom <= size.height * 0.4 && seen.box.left >= 0 && seen.box.top >= 0,
    `the plate is in the upper left corner: ${JSON.stringify(seen?.box)} of ${size.width}x${size.height}`);
  check(seen !== null && seen.free && seen.events === 'none' && seen.veil === 0 && !seen.onOthers, 'the middle of the screen is free and takes the press; the plate lies on no panel, takes no press and dims nothing');
  await page.screenshot({ path: `${SHOTS}/gates-${tag}-king-down.png` });
  // A squad is sent with the king down: chosen on the panel, pointed to in the middle of the field.
  await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });
  await press(page, `[data-testid="squad-${fell.squad}"]`, touch);
  await page.waitForTimeout(200);
  // Open ground in the middle part of the screen: a little off the castle.
  const aim = await page.evaluate(() => {
    const o = window.__oplot, c = o.game.battle.world.land.castle;
    const cell = { x: c.x + c.w / 2 + 3.5, y: c.y + c.h / 2 + 2.5 };
    return { cell, at: o.screenOfCell(cell.x, cell.y) };
  });
  if (touch) await page.touchscreen.tap(aim.at.x, aim.at.y); else await page.mouse.click(aim.at.x, aim.at.y);
  await page.waitForFunction(([id, c]) => { const q = window.__oplot.game.battle.session.state.squads?.[id]; return q && Math.hypot(q.post.x - c.x, q.post.y - c.y) < 1.5; }, [fell.squad, aim.cell], { timeout: 8000 }).catch(() => {});
  const after = await page.evaluate(([id, c]) => {
    const st = window.__oplot.state, q = st.squads?.[id];
    return { near: Boolean(q) && Math.hypot(q.post.x - c.x, q.post.y - c.y) < 1.5, down: !st.units.some((u) => u.id === 0), post: q ? `${q.post.x.toFixed(1)}, ${q.post.y.toFixed(1)}` : '?' };
  }, [fell.squad, aim.cell]);
  check(after.near && aim.at.x > size.width * 0.25 && aim.at.x < size.width * 0.75 && aim.at.y > size.height * 0.25 && aim.at.y < size.height * 0.8,
    `a squad is sent to the middle of the field while the king is down (post ${after.post}${after.down ? ', he is still away' : ''})`);
  // And the whole land is shown as ever.
  await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
  const cellW = () => page.evaluate(() => window.__oplot.screenOfCell(1, 0).x - window.__oplot.screenOfCell(0, 0).x);
  const close = await cellW();
  if (touch) await press(page, '[data-testid="whole-map"]', true); else await page.keyboard.press('Tab');
  let far = close;
  for (let i = 0; i < 80 && !(far < close * 0.8); i += 1) { await page.waitForTimeout(100); far = await cellW(); }
  const whole = size.width / (await page.evaluate(() => window.__oplot.game.battle.world.land.width));
  check(far < close * 0.8 || Math.abs(far - whole) < 0.5, `the whole land is shown while the king is down (a cell ${close.toFixed(1)} -> ${far.toFixed(1)} points, the whole land is ${whole.toFixed(1)})`);
  await context.close();
}

/**
 * The top row at night with squads: the wave, the enemies left, the squads' badges and the corner's
 * buttons never lie on each other, at any width; every badge says its squad whole — picture, count,
 * its key at a desk — and «Врагов осталось» is read to its end.
 */
async function topRow(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe top row at night, with squads (${tag})`);
  const context = await browser.newContext(touch ? PHONE : { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 });
  const page = await openPage(context, `top-row-${tag}`);
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(700);
  const spots = await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    o.jumpToDay(5);
    o.giveGold(3000);
    const want = { infantry: ['spearmen', 'shieldbearers'], archers: ['bowmen', 'crossbowmen'] };
    return o.game.battle.world.land.spots.filter((sp) => Object.hasOwn(want, sp.kind)).map((sp, i) => ({ id: sp.id, variant: want[sp.kind][i % 2] }));
  });
  const measure = () => page.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const parts = [];
    for (const id of ['gold', 'day', 'castle-hp', 'surge', 'enemies-left']) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el) parts.push({ name: id, ...box(el.closest('.chip') ?? el) });
    }
    const squads = [...document.querySelectorAll('[data-testid="squads"] button')];
    squads.forEach((el, i) => parts.push({ name: `squad ${i + 1}`, ...box(el) }));
    for (const el of document.querySelectorAll('.corner-buttons button')) parts.push({ name: 'corner', ...box(el) });
    const clash = [];
    for (let i = 0; i < parts.length; i += 1) for (let j = 0; j < i; j += 1) {
      const a = parts[i], b = parts[j];
      if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) clash.push(`${b.name} / ${a.name}`);
    }
    // Words cut short: anything in a chip or a badge wider than its box, or out of the window.
    const cut = [];
    for (const el of [...document.querySelectorAll('.topbar .chip'), ...squads]) {
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 0.5 || r.left < -0.5) cut.push(el.getAttribute('data-testid') ?? el.className);
      for (const k of el.querySelectorAll('b, small, span')) {
        if (getComputedStyle(k).display === 'none' || k.getClientRects().length === 0) continue;
        const q = k.getBoundingClientRect();
        if (q.width > 0 && !k.classList.contains('surge-bar') && !k.closest('.surge-bar') && !k.classList.contains('squad-key') && !k.classList.contains('squad-pic') && !k.closest('.squad-disc') && !k.closest('.meter') && (q.right > r.right + 1 || q.left < r.left - 1)) cut.push(`${el.getAttribute('data-testid') ?? el.className}: ${k.textContent}`);
      }
    }
    const left = document.querySelector('[data-testid="enemies-left"]');
    const said = left ? [...left.children].find((k) => getComputedStyle(k).display !== 'none')?.textContent ?? '' : '';
    return {
      clash, cut, said, squads: squads.length,
      badges: squads.filter((el) => el.getAttribute('data-testid') !== 'squad-all' && el.getAttribute('data-testid') !== 'squads-fold').map((el) => ({ pic: el.querySelector('.squad-pic') !== null, count: /\d+\/\d+/.test(el.querySelector('.squad-text b')?.textContent ?? ''), key: el.querySelector('.squad-key')?.textContent ?? null })),
      bottom: Math.max(...parts.map((p) => p.b)),
    };
  });
  const widths = touch ? [844] : [1024, 1180, 1330, 1440, 1920];
  for (const n of [4, spots.length]) {
    await page.evaluate((list) => { for (const sp of list) window.__oplot.game.battle.act({ type: 'build', spotId: sp.id, variantId: sp.variant }); }, spots.slice(0, n));
    if (n === 4) {
      await page.evaluate(() => {
        const o = window.__oplot;
        o.game.battle.session.dispatch({ type: 'startNight' });
        o.runUntil((st) => st.phase !== 'night' || st.tick >= 240, 400);
        o.game.battle.speed = 0;
      });
    } else {
      // The rest are raised on the next day, and the next night looked at.
      await page.evaluate(() => { const o = window.__oplot; o.game.battle.speed = 1; o.runUntil((st) => st.phase === 'day'); });
      await page.evaluate((list) => { for (const sp of list) window.__oplot.game.battle.act({ type: 'build', spotId: sp.id, variantId: sp.variant }); }, spots);
      await page.evaluate(() => {
        const o = window.__oplot;
        o.game.battle.session.dispatch({ type: 'startNight' });
        o.runUntil((st) => st.phase !== 'night' || st.tick >= 240, 400);
        o.game.battle.speed = 0;
      });
    }
    await page.waitForTimeout(2800);
    for (const w of widths) {
      if (!touch) {
        await page.setViewportSize({ width: w, height: 800 });
        await page.waitForTimeout(500);
      }
      const m = await measure();
      const keys = m.badges.every((b, i) => (touch ? b.key === null : b.key === String(i + 1)));
      check(m.squads >= n && m.clash.length === 0, `${w} wide, ${m.squads - 1} squads: nothing in the top row lies on anything${m.clash.length ? ` (${m.clash.join('; ')})` : ''}; the row ends ${Math.round(m.bottom)} points down`);
      check(m.cut.length === 0 && /\d/.test(m.said) && m.badges.every((b) => b.pic && b.count) && keys,
        `every badge shows its picture and its count${touch ? '' : ' and its key'}, no word is cut short${m.cut.length ? ` (${m.cut.join('; ')})` : ''}; «${m.said}»`);
      if (w === 1330 || touch) await page.screenshot({ path: `${SHOTS}/gates-${tag}-top-row-${m.squads - 1}-squads.png` });
    }
  }
  await context.close();
}

/**
 * Whether income pays back: the card of a farm says in how many nights, late in the battle that it
 * no longer does, and once — on the first day when nothing for income pays back — the player is told so.
 */
async function payback(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nwhether income pays back: the cards and the word of advice (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `payback-${tag}`);
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(700);
  const openCard = async (kind) => {
    await page.evaluate(() => window.__oplot.game.battle.scene.camera.overview());
    await page.waitForTimeout(1500);
    const at = await page.evaluate((k) => { const o = window.__oplot; return o.screenOfSpot(o.game.battle.world.land.spots.find((sp) => sp.kind === k && !o.state.buildings[sp.id]).id); }, kind);
    if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(300);
  };
  const notes = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="payback"]')].map((el) => ({ text: el.textContent, pays: el.getAttribute('data-pays'), fits: el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().bottom <= innerHeight })));
  // What the game's own numbers say of each variant of a mill: its price over its first income, for the plain ones.
  const facts = await page.evaluate(() => {
    const o = window.__oplot, c = o.game.battle.world.content;
    return { nights: c.economy.nights, cost: c.buildings.mill.costs[0], flat: c.buildings.mill.variants.filter((v) => !v.locked).filter((v) => v.income.type === 'flat').map((v) => v.income.perLevel[0]), variants: c.buildings.mill.variants.filter((v) => !v.locked).length };
  });
  await openCard('mill');
  let seen = await notes();
  const want = facts.flat.map((inc) => Math.ceil(facts.cost / inc));
  check(seen.length === facts.variants && seen.every((n) => n.pays === 'true' && /^Окупится за \d+ ноч(ь|и|ей)$/.test(n.text) && n.fits) && want.every((w) => seen.some((n) => n.text.includes(` ${w} `))),
    `on day 1 every way to build a mill says when it pays back: ${seen.map((n) => `«${n.text}»`).join(', ')} (the game's numbers: ${facts.cost} gold, ${want.join(', ')} nights)`);
  check(await count(page, 'advice') === 0, 'and there is no word of advice yet');
  await page.screenshot({ path: `${SHOTS}/gates-${tag}-payback-1-early.png` });
  await press(page, '[data-testid="card-close"]', touch);
  // A granary has prices of its own: the card of a built one asks what the game takes for each level, and says when that pays back.
  {
    const barn = await page.evaluate(() => {
      const o = window.__oplot, c = o.game.battle.world.content;
      const v = c.buildings.mill.variants.find((x) => x.id === 'granary');
      o.giveGold(200);
      return { spot: o.game.battle.world.land.spots.find((sp) => sp.kind === 'mill' && !o.state.buildings[sp.id]).id, costs: v.costs ?? c.buildings.mill.costs, plain: c.buildings.mill.costs };
    });
    await openCard('mill');
    const priceOn = async (id) => Number((await page.locator(`[data-testid="${id}"] .price`).innerText()).trim());
    const toBuild = await priceOn('build-granary');
    await press(page, '[data-testid="build-granary"]', touch);
    await page.waitForFunction((id) => window.__oplot.state.buildings[id]?.variantId === 'granary', barn.spot);
    const asked = [toBuild];
    const said = [];
    for (const level of [2, 3]) {
      // The card of the level before: the building is set to it, the castle is not touched (the price is shown all the same).
      await page.evaluate(([id, l]) => { window.__oplot.state.buildings[id].level = l - 1; window.__oplot.game.battle.closeCard(); }, [barn.spot, level]);
      await page.waitForTimeout(300);
      const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), barn.spot);
      if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await page.waitForSelector('[data-testid="upgrade"]');
      await page.waitForTimeout(300);
      asked.push(await priceOn('upgrade'));
      said.push(...(await notes()).map((n) => n.text));
      if (level === 3) await page.screenshot({ path: `${SHOTS}/gates-${tag}-payback-1b-granary.png` });
      await press(page, '[data-testid="card-close"]', touch);
    }
    check(asked.every((a, i) => a === barn.costs[i]), `a granary's card asks the granary's own prices: ${asked.join(', ')} (the game's: ${barn.costs.join(', ')}; a plain mill's: ${barn.plain.join(', ')})`);
    check(said.length === 2 && said.every((t) => /^(Окупится за \d+ ноч(ь|и|ей)|Не окупится)/.test(t)), `and says of each level whether it pays back: ${said.map((t) => `«${t}»`).join(', ')}`);
    await page.evaluate((id) => { window.__oplot.state.buildings[id].level = 1; }, barn.spot);
  }
  // The castle's card says what part of its price the income gives back.
  // The last day: nothing pays back; the cards say so, and the player is told once.
  await page.evaluate((d) => window.__oplot.jumpToDay(d), facts.nights);
  await page.waitForSelector('[data-testid="advice"]', { timeout: 8000 }).catch(() => {});
  const advice = await page.locator('[data-testid="advice"]').innerText({ timeout: 1000 }).catch(() => null);
  const box = advice === null ? null : await page.locator('[data-testid="advice"]').boundingBox();
  const size = touch ? PHONE.viewport : DESK.viewport;
  check(advice !== null && /не окупятся/.test(advice) && /1 ночь/.test(advice) && box.y > size.height * 0.6 && box.x >= 0 && box.x + box.width <= size.width,
    `on the first day nothing for income pays back the player is told, low on the screen: «${advice}»`);
  check(await page.evaluate(([w, h]) => document.elementFromPoint(w / 2, h / 2)?.tagName === 'CANVAS', [size.width, size.height]), 'and the middle of the screen stays free');
  await page.screenshot({ path: `${SHOTS}/gates-${tag}-payback-2-advice.png` });
  await openCard('mill');
  seen = await notes();
  check(seen.length === facts.variants && seen.every((n) => n.pays === 'false' && /^Не окупится/.test(n.text) && n.fits) && await page.locator('[data-testid^="build-"]').first().isEnabled(),
    `on the last day the card says it plainly, and the purchase stays allowed: «${seen[0]?.text}»`);
  await page.screenshot({ path: `${SHOTS}/gates-${tag}-payback-3-late.png` });
  await press(page, '[data-testid="card-close"]', touch);
  // Said once in a battle: not again after a reload of the saved day.
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('oplot.battle') ?? 'null')?.stats?.economyWarned === true, null, { timeout: 5000 }).catch(() => {});
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="continue"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(2500);
  const again = await page.evaluate(() => ({ day: window.__oplot.state.day, advice: document.querySelectorAll('[data-testid="advice"]').length }));
  check(again.day === facts.nights && again.advice === 0, `after a reload of that day (${again.day}) it is not said again`);
  await context.close();
}

/** The scouts' list of days 5 and 9 on the first land: it fits the screen, the phone's too, and sums the night as the game has it. */
async function lateLists(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe scouts' list of days 5 and 9 (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `scouts-${tag}`);
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(700);
  for (const day of [5, 9]) {
    await page.evaluate((d) => window.__oplot.jumpToDay(d), day);
    await page.waitForTimeout(500);
    if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
    await page.waitForTimeout(400);
    const list = await page.evaluate(() => {
      const o = window.__oplot;
      const el = document.querySelector('[data-testid="scout"]');
      const r = el.getBoundingClientRect();
      const rows = [...el.querySelectorAll('[data-gate]')];
      const said = rows.reduce((n, row) => n + [...row.querySelectorAll('.scout-foe')].reduce((k, f) => k + (Number.parseInt(f.textContent, 10) || 0), 0), 0);
      const come = o.game.battle.surges.reduce((n, s) => n + s.total, 0);
      const night = document.querySelector('[data-testid="start-night"]')?.getBoundingClientRect();
      return {
        rows: rows.length, said, come, h: Math.round(r.height), w: Math.round(r.width),
        fits: r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && el.scrollHeight <= el.clientHeight + 1,
        clear: !night || r.bottom <= night.top + 0.5 || r.right <= night.left + 0.5,
      };
    });
    check(list.rows > 0 && list.said === list.come && list.fits && list.clear,
      `day ${day}: ${list.rows} rows, ${list.said} enemies of the night's ${list.come}; the list is ${list.w}x${list.h} points, whole on the screen and clear of the night's button`);
    await page.screenshot({ path: `${SHOTS}/gates-${tag}-scouts-day-${day}.png` });
  }
  await context.close();
}

export async function gates(browser, url) {
  await lateLists(browser, url, false);
  await lateLists(browser, url, true);
  await payback(browser, url, false);
  await payback(browser, url, true);
  await topRow(browser, url, false);
  await topRow(browser, url, true);
  await kingDown(browser, url, false);
  await kingDown(browser, url, true);
  await look(browser, url, false);
  await look(browser, url, true);
}
