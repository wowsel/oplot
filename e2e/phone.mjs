// The phone on its side: 844x390 points, three device pixels per point, fingers only.
import { SHOTS, buildWhatCan, cellOn, check, count, kingOn, load, morningOf, openPage, spotOn, stateOf, stored, toDay, toTheEnd, watchMornings } from './lib.mjs';

export async function phone(browser, url) {
  console.log('\n844x390, touch, three pixels per point');
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  const page = await openPage(context, 'phone');
  const cdp = await context.newCDPSession(page);
  /** Fingers on the glass: every call names all the fingers that are down after it. */
  const fingers = (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 })),
  });
  const shot = (name) => page.screenshot({ path: `${SHOTS}/phone-${name}.png` });
  const state = () => stateOf(page);
  const tapAt = (p) => page.touchscreen.tap(p.x, p.y);
  let s;

  await load(page, url);
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.getElementById('app').classList.contains('is-touch')), 'the game knows it is on a touch screen');
  await shot('01-lands');
  await page.tap('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(700);
  s = await state();
  check(s.screen === 'battle' && s.phase === 'day' && s.day === 1, `«В бой» starts a battle: day ${s.day}, ${s.gold} gold`);
  const canvas = await page.evaluate(() => { const c = document.querySelector('#stage canvas'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }; });
  check(canvas.cw === 844 && canvas.ch === 390 && canvas.w === 1688 && canvas.h === 780,
    `the canvas fills the screen at no more than two pixels per point: ${canvas.w}x${canvas.h} shown as ${canvas.cw}x${canvas.ch}`);
  const cell = await page.evaluate(() => { const a = window.__oplot.screenOfCell(0, 0); const b = window.__oplot.screenOfCell(1, 1); return { w: b.x - a.x, h: b.y - a.y }; });
  // A day on a phone opens with the whole land in sight: every plot and all three passes can be reached at once.
  const across = await page.evaluate(() => window.__oplot.game.battle.world.land.width);
  check(Math.abs(844 / cell.w - across) < 0.01, `the day opens on the whole land, ${across} cells across: a cell is ${cell.w.toFixed(1)} by ${cell.h.toFixed(1)} points`);
  const plots = await page.evaluate(() => {
    const o = window.__oplot;
    return [...o.game.battle.world.land.spots.map((x) => x.id), 'castle'].map((id) => ({ id, ...o.screenOfSpot(id) }));
  });
  const out = plots.filter((p) => p.x < 12 || p.x > 832 || p.y < 56 || p.y > 380);
  check(plots.length === 16 && out.length === 0, `all ${plots.length} plots and the castle are on the screen, clear of the top row${out.length ? `; not: ${out.map((p) => p.id).join(', ')}` : ''}`);
  check(await count(page, 'to-king') === 1, 'and a button brings the camera back to the king');
  check(await count(page, 'scout') === 0 && await count(page, 'scout-toggle') === 1, 'the scouts\' report is folded behind its button');
  await shot('02-day');

  // A tap where the camera says a spot is opens the card of exactly that spot.
  for (const id of ['T1', 'M2', 'T2', 'W1', 'W2', 'castle']) {
    const at = await spotOn(page, id);
    await tapAt(at);
    const got = await page.locator('[data-testid="card"]').getAttribute('data-spot').catch(() => null);
    check(got === id, `a tap at ${id} (${Math.round(at.x)}, ${Math.round(at.y)}) opens the card of ${got}`);
    // The card lies over a part of the field: it is put away before the next tap.
    await page.tap('[data-testid="card-close"]');
  }

  // Building through the card. The infantry barracks lies in the joystick's corner: a short tap there is still a tap.
  const barracks = await spotOn(page, 'BI1');
  check(barracks.x < 844 * 0.42 && barracks.y > 390 * 0.3, `the barracks spot is in the joystick's corner (${Math.round(barracks.x)}, ${Math.round(barracks.y)})`);
  let before = await state();
  await tapAt(barracks);
  await page.waitForSelector('[data-testid="card"][data-spot="BI1"]');
  await page.waitForTimeout(250);
  await shot('03-card');
  const card = await page.locator('[data-testid="card"]').boundingBox();
  check(card.x + card.width / 2 > 422 && card.width <= 844 * 0.44 + 1 && card.y + card.height <= 390,
    `the card is a panel at the side away from its spot: ${Math.round(card.width)}x${Math.round(card.height)} at x = ${Math.round(card.x)}`);
  const inside = await page.locator('[data-testid="card"]').evaluate((el) => {
    const last = el.lastElementChild.getBoundingClientRect();
    return { empty: el.getBoundingClientRect().bottom - last.bottom, scrolls: el.scrollHeight > el.clientHeight + 1 };
  });
  check(inside.empty < 24 || inside.scrolls, `the card is as tall as what it says: ${Math.round(inside.empty)} points left empty under its last line`);
  const button = await page.locator('[data-testid="build-spearmen"]').boundingBox();
  check(button.height >= 48 && button.width >= 48, `its buttons are large enough for a finger: ${Math.round(button.width)}x${Math.round(button.height)}`);
  await page.tap('[data-testid="build-spearmen"]');
  await page.waitForTimeout(150);
  s = await state();
  check(s.buildings.includes('BI1') && s.gold < before.gold, `a barracks is built through its card: gold ${before.gold} -> ${s.gold}`);
  await tapAt(await spotOn(page, 'M1'));
  await page.tap('[data-testid="build-windmill"]');
  await page.waitForTimeout(150);
  s = await state();
  check(s.buildings.includes('M1'), `a mill is built: gold left ${s.gold}`);

  // Reload by day: the same day, gold and buildings.
  before = await state();
  await load(page, url);
  await page.waitForTimeout(200);
  await shot('04-continue');
  check(await count(page, 'continue') === 1 && await count(page, 'new-battle') === 1, 'after a reload the lands offer to continue or to start anew');
  check((await page.locator('[data-testid="continue"]').innerText()).includes('день 1'), 'and say which day waits');
  await page.tap('[data-testid="continue"]');
  await page.waitForTimeout(500);
  s = await state();
  check(s.day === before.day && s.gold === before.gold && s.buildings.join() === before.buildings.join(),
    `the battle goes on from the same day, gold and buildings: day ${s.day}, ${s.gold} gold, ${s.buildings.join(' ')}`);

  // The joystick: a finger put down in the lower left and pushed.
  before = await state();
  await fingers('touchStart', [{ id: 1, x: 150, y: 290 }]);
  for (let i = 1; i <= 6; i += 1) await fingers('touchMove', [{ id: 1, x: 150 + i * 10, y: 290 }]);
  // Held until he has gone a cell and more: a busy machine makes fewer steps a second.
  await page.waitForFunction((x) => window.__oplot.state.units.find((u) => u.id === 0).x > x + 1.05, before.king.x, { timeout: 15_000 }).catch(() => {});
  s = await state();
  check(s.king.x > before.king.x + 1 && Math.abs(s.king.y - before.king.y) < 0.3, `the joystick walks the king right: x ${before.king.x.toFixed(2)} -> ${s.king.x.toFixed(2)}`);
  check(await page.locator('[data-testid="stick"]').isVisible(), 'the joystick is shown under the finger');
  await shot('05-joystick');
  for (let i = 1; i <= 6; i += 1) await fingers('touchMove', [{ id: 1, x: 210 - i * 10, y: 290 + i * 10 }]);
  // Held until he has gone half a cell and more, as with the push to the right.
  await page.waitForFunction((y) => window.__oplot.state.units.find((u) => u.id === 0).y > y + 0.55, s.king.y, { timeout: 15_000 }).catch(() => {});
  const down = await state();
  check(down.king.y > s.king.y + 0.5, `and down when pushed down: y ${s.king.y.toFixed(2)} -> ${down.king.y.toFixed(2)}`);
  await fingers('touchEnd', []);
  await page.waitForTimeout(200);
  const still = await state();
  await page.waitForTimeout(300);
  s = await state();
  check(Math.hypot(s.king.x - still.king.x, s.king.y - still.king.y) < 0.05 && !(await page.locator('[data-testid="stick"]').isVisible()),
    'the king stops when the finger is lifted, and the joystick goes');
  check(await count(page, 'card') === 0, 'the joystick opens no card');

  // A squad: chosen on the panel, sent to a point by a tap, then told to follow the king, then sent home.
  check(await count(page, 'squad-BI1') === 1, 'the barracks has its badge on the panel');
  const badge = await page.locator('[data-testid="squad-BI1"]').boundingBox();
  check(badge.height >= 40 && badge.width >= 40, `the badge is large enough for a finger (40 points on a phone): ${Math.round(badge.width)}x${Math.round(badge.height)}`);
  await page.tap('[data-testid="squad-BI1"]');
  s = await state();
  check(s.selection.join() === 'BI1' && await count(page, 'order-hint') === 1, 'a tap on the badge chooses the squad, and the screen says what a tap will do');
  const home = { ...s.squads.BI1.post };
  await tapAt(await spotOn(page, 'T2'));
  check(await count(page, 'card') === 0, 'with a squad chosen a tap on a building spot opens no card');
  await tapAt(await cellOn(page, 17.5, 13.5));
  s = await state();
  check(Math.hypot(s.squads.BI1.post.x - 17.5, s.squads.BI1.post.y - 13.5) < 1 && s.squads.BI1.mode === 'hold',
    `a tap on the ground sends the squad there: post ${s.squads.BI1.post.x.toFixed(1)}, ${s.squads.BI1.post.y.toFixed(1)}`);
  check(s.selection.join() === 'BI1', 'the squad stays chosen after the order');
  await page.waitForTimeout(900);
  await shot('06-squad-sent');
  await tapAt(await kingOn(page));
  s = await state();
  check(s.squads.BI1.mode === 'follow', `a tap on the king tells the squad to follow him (mode: ${s.squads.BI1.mode})`);
  check(await page.locator('[data-testid="squad-BI1"]').getAttribute('data-mode') === 'follow', 'and the badge shows it');
  await page.waitForTimeout(300);
  await shot('07-squad-follows');
  // The barracks is off to the left: by day the land is dragged with a finger outside the joystick's corner.
  const hidden = await spotOn(page, 'BI1');
  await fingers('touchStart', [{ id: 1, x: 520, y: 150 }]);
  for (let i = 1; i <= 8; i += 1) await fingers('touchMove', [{ id: 1, x: 520 + i * 25, y: 150 }]);
  await fingers('touchEnd', []);
  await page.waitForTimeout(150);
  const shown = await spotOn(page, 'BI1');
  check(shown.x > hidden.x + 100 && shown.x > 20, `a finger drags the land by day: the barracks moves from x = ${Math.round(hidden.x)} to ${Math.round(shown.x)}`);
  await tapAt(await spotOn(page, 'BI1'));
  s = await state();
  check(s.squads.BI1.mode === 'hold' && Math.hypot(s.squads.BI1.post.x - home.x, s.squads.BI1.post.y - home.y) < 0.01,
    'a tap on its own barracks sends the squad home');
  await page.tap('[data-testid="squad-BI1"]');
  check((await state()).selection.length === 0 && await count(page, 'order-hint') === 0, 'a second tap on the badge lets the squad go');

  // Two fingers pinch the land down to the whole map.
  const span = async () => (await cellOn(page, 1, 0)).x - (await cellOn(page, 0, 0)).x;
  const wide = await span();
  await fingers('touchStart', [{ id: 1, x: 480, y: 120 }]);
  await fingers('touchStart', [{ id: 1, x: 480, y: 120 }, { id: 2, x: 760, y: 250 }]);
  for (let i = 1; i <= 10; i += 1) await fingers('touchMove', [{ id: 1, x: 480 + i * 10, y: 120 + i * 5 }, { id: 2, x: 760 - i * 12, y: 250 - i * 5 }]);
  await fingers('touchEnd', []);
  await page.waitForTimeout(200);
  const narrow = await span();
  check(narrow < wide * 0.8, `a pinch zooms out: a cell is ${wide.toFixed(1)} -> ${narrow.toFixed(1)} points wide`);
  check(await count(page, 'card') === 0, 'a pinch opens no card');
  await page.tap('[data-testid="scout-toggle"]');
  await page.waitForTimeout(250);
  check(await count(page, 'scout') === 1 && await page.locator('[data-testid="scout"] [data-gate]').count() >= 1, 'the scouts\' button unfolds tonight\'s enemies');
  await shot('08-whole-map-scout');
  await page.tap('[data-testid="scout-toggle"]');
  await page.tap('[data-testid="to-king"]');
  // The camera glides back; a slow machine takes longer over it.
  for (let i = 0; i < 80 && Math.abs(await span() - wide) >= 0.5; i += 1) await page.waitForTimeout(100);
  const back = await span();
  check(Math.abs(back - wide) < 0.5, `«К королю» brings the camera and the scale back (a cell ${back.toFixed(1)} of ${wide.toFixed(1)} points)`);

  // The night starts when its button is held.
  const night = await page.locator('[data-testid="start-night"]').boundingBox();
  check(night.height >= 44, `the night button is ${Math.round(night.width)}x${Math.round(night.height)} points`);
  const nightAt = { id: 1, x: night.x + night.width / 2, y: night.y + night.height / 2 };
  // Down and up at once: on a busy machine a wait between them may itself be a hold.
  await fingers('touchStart', [nightAt]);
  await fingers('touchEnd', []);
  await page.waitForTimeout(450);
  check((await state()).phase === 'day', 'a short touch does not start the night');
  await fingers('touchStart', [nightAt]);
  await page.waitForTimeout(700);
  await fingers('touchEnd', []);
  s = await state();
  check(s.phase === 'night', 'holding the button starts the night');
  // From here the mornings are written down: the page has been loaded anew since the battle began.
  await watchMornings(page);
  await page.waitForTimeout(1500);
  const nightCell = await page.evaluate(() => { const a = window.__oplot.screenOfCell(0, 0); const b = window.__oplot.screenOfCell(1, 1); return { w: b.x - a.x, h: b.y - a.y }; });
  check(Math.abs(390 / nightCell.h - 11) < 0.05, `by night the camera is back with the king, eleven rows to the height: a cell is ${nightCell.w.toFixed(1)} by ${nightCell.h.toFixed(1)} points`);
  await page.waitForTimeout(800);

  // By night: the joystick with one finger, the ability with another.
  await fingers('touchStart', [{ id: 1, x: 140, y: 280 }]);
  for (let i = 1; i <= 6; i += 1) await fingers('touchMove', [{ id: 1, x: 140 - i * 9, y: 280 }]);
  await page.waitForTimeout(400);
  before = await state();
  const ability = await page.locator('[data-testid="ability"]').boundingBox();
  check(ability.width >= 48 && ability.height >= 48, `the ability button is ${Math.round(ability.width)} points across`);
  await fingers('touchStart', [{ id: 1, x: 86, y: 280 }, { id: 2, x: ability.x + ability.width / 2, y: ability.y + ability.height / 2 }]);
  await page.waitForTimeout(60);
  await fingers('touchEnd', [{ id: 1, x: 86, y: 280 }]);
  await page.waitForTimeout(300);
  s = await state();
  check(s.cooldown > 0 && s.king.x < before.king.x - 2, `a second finger uses the ability while the first holds the joystick: the king rushed from x ${before.king.x.toFixed(1)} to ${s.king.x.toFixed(1)}`);
  await shot('09-night-joystick-ability');
  await fingers('touchEnd', []);

  // By night the land is not dragged.
  const fixed = await cellOn(page, 0, 0);
  await page.waitForTimeout(600);
  const settled = await cellOn(page, 0, 0);
  await fingers('touchStart', [{ id: 1, x: 600, y: 150 }]);
  for (let i = 1; i <= 6; i += 1) await fingers('touchMove', [{ id: 1, x: 600 - i * 20, y: 150 }]);
  await fingers('touchEnd', []);
  await page.waitForTimeout(100);
  check(Math.abs((await cellOn(page, 0, 0)).x - settled.x) < 2, `a finger does not drag the land by night (${Math.round(fixed.x)} -> ${Math.round(settled.x)})`);

  // By night two fingers pinch out to the whole land, to see how the flanks are doing; the king still obeys.
  const closeUp = await span();
  const landWide = await page.evaluate(() => window.__oplot.game.battle.world.land.width);
  // The camera glides by frames, no more than a tenth of a second of its way in each: on a machine that draws
  // a frame in seconds the glide takes as many seconds. The wait is counted in the frames drawn, not by the clock.
  const settle = async (want) => {
    const drawn = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(performance.now()))));
    for (let i = 0; i < 400 && !want(await span()); i += 1) await drawn();
    return span();
  };
  // The night stands while the camera is looked at: with the field clear the next wave is called early,
  // and a first night left running would be over before the checks of it are.
  const freeze = (on) => page.evaluate((v) => { window.__oplot.game.battle.speed = v ? 0 : 1; }, on);
  await freeze(true);
  await fingers('touchStart', [{ id: 1, x: 480, y: 120 }]);
  await fingers('touchStart', [{ id: 1, x: 480, y: 120 }, { id: 2, x: 760, y: 250 }]);
  for (let i = 1; i <= 10; i += 1) await fingers('touchMove', [{ id: 1, x: 480 + i * 10, y: 120 + i * 5 }, { id: 2, x: 760 - i * 12, y: 250 - i * 5 }]);
  await fingers('touchEnd', []);
  let far = await settle((w) => Math.abs(w - 844 / landWide) < 0.03);
  const edges = { left: (await cellOn(page, 0, 0)).x, right: (await cellOn(page, landWide, 0)).x };
  check(Math.abs(far - 844 / landWide) < 0.3 && edges.left > -1 && edges.right < 845,
    `a pinch by night shows the whole land: a cell ${closeUp.toFixed(1)} -> ${far.toFixed(1)} points, the land from x = ${Math.round(edges.left)} to ${Math.round(edges.right)}`);
  check(await count(page, 'to-king') === 1 && await count(page, 'ability') === 1 && await count(page, 'surge') === 1, 'with «К королю», the ability and the surges of the night on the screen');
  before = await state();
  await freeze(false);
  await fingers('touchStart', [{ id: 1, x: 140, y: 280 }]);
  for (let i = 1; i <= 6; i += 1) await fingers('touchMove', [{ id: 1, x: 140 + i * 9, y: 280 }]);
  await page.waitForFunction((x) => { const k = window.__oplot.state.units.find((u) => u.id === 0); return !k || k.x > x + 0.6; }, before.king?.x ?? 0, { timeout: 8000 }).catch(() => {});
  await fingers('touchEnd', []);
  await freeze(true);
  s = await state();
  check(s.king !== null && before.king !== null && s.king.x > before.king.x + 0.5 && Math.abs(await span() - far) < 0.3,
    `the joystick walks the king while the whole land is in sight: x ${before.king?.x.toFixed(1)} -> ${s.king?.x.toFixed(1)}, the camera stays out`);
  await page.waitForTimeout(300);
  await shot('09b-night-whole-land');
  await page.tap('[data-testid="to-king"]');
  let back2 = await settle((w) => Math.abs(w - closeUp) < 0.5);
  check(Math.abs(back2 - closeUp) < 0.5, `«К королю» brings the camera back by night (a cell ${back2.toFixed(1)} of ${closeUp.toFixed(1)} points)`);
  // The button shows the whole land as the pinch does, and a pinch the other way returns to the king.
  check(await count(page, 'whole-map') === 1, '«Вся карта» is on the screen by night');
  await page.tap('[data-testid="whole-map"]');
  far = await settle((w) => Math.abs(w - 844 / landWide) < 0.03);
  await fingers('touchStart', [{ id: 1, x: 560, y: 170 }]);
  await fingers('touchStart', [{ id: 1, x: 560, y: 170 }, { id: 2, x: 640, y: 210 }]);
  for (let i = 1; i <= 10; i += 1) await fingers('touchMove', [{ id: 1, x: 560 - i * 10, y: 170 - i * 5 }, { id: 2, x: 640 + i * 12, y: 210 + i * 5 }]);
  await fingers('touchEnd', []);
  back2 = await settle((w) => Math.abs(w - closeUp) < 0.5);
  check(Math.abs(far - 844 / landWide) < 0.3 && Math.abs(back2 - closeUp) < 0.5, `«Вся карта» goes out, and a pinch the other way returns to the king (a cell ${far.toFixed(1)} -> ${back2.toFixed(1)} points)`);

  // Enemies out of sight are pointed at from the edge of the screen.
  await freeze(false);
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase !== 'night' || st.units.filter((u) => u.side === 'enemy').length >= 3, 3000));
  await page.waitForTimeout(500);
  s = await state();
  check(s.enemies >= 3 && s.phase === 'night', `enemies are on the field: ${s.enemies}`);
  await shot('10-night-threats');

  // The pause.
  await page.tap('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await page.waitForTimeout(250);
  await shot('11-pause');
  const resume = await page.locator('[data-testid="resume"]').boundingBox();
  const giveUp = await page.locator('[data-testid="surrender"]').boundingBox();
  check(resume.height >= 48 && giveUp.height >= 48 && giveUp.y + giveUp.height <= 390, 'the pause menu fits the screen, with «Сдаться» in it');
  await page.tap('[data-testid="resume"]');

  // The first night to its morning; then a reload brings back day 2 with the morning's gold.
  // The night may have ended by itself on a slow machine: what the morning paid is read from the morning the game announced.
  await toDay(page, 2);
  await page.waitForTimeout(500);
  s = await state();
  check(s.phase === 'day' && s.day === 2, `the first night is survived: day ${s.day}, score ${s.scores[0]}`);
  const morning = await morningOf(page, 1);
  check(morning !== null && morning.income > 0 && morning.goldAfter === morning.goldAtDusk + morning.income && s.gold === morning.goldAfter,
    `the morning pays: ${morning?.goldAtDusk} + ${morning?.income} = ${s.gold}`);
  await shot('12-morning');
  before = s;
  await load(page, url);
  check((await page.locator('[data-testid="continue"]').innerText()).includes('день 2'), 'after a reload the lands offer to continue day 2');
  await page.tap('[data-testid="continue"]');
  await page.waitForTimeout(500);
  s = await state();
  check(s.day === 2 && s.gold === before.gold && s.buildings.join() === before.buildings.join() && s.scores.join() === before.scores.join(),
    `day 2 comes back with its gold, buildings and score: ${s.gold} gold, ${s.buildings.join(' ')}`);

  // A reload by night goes back to the day before it.
  await buildWhatCan(page, [['T2', 'arrowtower'], ['W1', 'wall']]);
  before = await state();
  await page.evaluate(() => { window.__oplot.game.battle.session.dispatch({ type: 'startNight' }); window.__oplot.runUntil((st) => st.tick >= 200, 300); });
  await load(page, url);
  await page.tap('[data-testid="continue"]');
  await page.waitForTimeout(400);
  s = await state();
  check(s.phase === 'day' && s.day === 2 && s.gold === before.gold && s.buildings.join() === before.buildings.join(),
    'a reload in the middle of a night goes back to the day before it');
  await shot('13-day2');

  // To the end of the battle.
  const steps = await toTheEnd(page);
  await page.waitForSelector('[data-testid="result"]');
  s = await state();
  const total = s.scores.reduce((a, b) => a + b, 0);
  check(s.phase === 'won' || s.phase === 'lost', `the battle is played to its end in ${steps} steps: ${s.phase} on night ${s.day}, ${total} points`);
  await page.waitForTimeout(400);
  await shot('14-result');
  const panel = await page.locator('[data-testid="result"] .panel').boundingBox();
  const again = await page.locator('[data-testid="again"]').boundingBox();
  check(panel.y >= 0 && again.y + again.height <= 390 && again.height >= 44, 'the result fits the screen with its buttons');
  check((await stored(page)).battle === null, 'the save of a finished battle is removed');
  await load(page, url);
  check(await count(page, 'continue') === 0 && (await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText()).includes(String(total)),
    `after a reload there is nothing to continue, and the lands show the record ${total}`);
  await page.waitForTimeout(200);
  await shot('15-lands-record');

  // A victory: the screen of a won battle must be seen once. A bot of the balance run plays; if it loses,
  // it plays again with the developer's castle that cannot fall.
  await page.tap('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase === 'night' && st.day === 6 && st.units.filter((u) => u.side === 'enemy').length >= 8));
  s = await state();
  if (s.phase === 'night') {
    // Night 6 for a moment in real time: the northern gate is open, enemies come from two sides.
    await page.waitForTimeout(700);
    await shot('16-night6');
    check(s.dev && s.soldiers > 0, `the bot's battle on night 6: ${s.buildings.length - 1} buildings, ${s.soldiers} soldiers, ${s.enemies} enemies`);
  }
  await page.evaluate(() => window.__oplot.playBot('sensible'));
  s = await state();
  console.log(`  (the bot alone: ${s.phase} on night ${s.day})`);
  if (s.phase !== 'won') {
    await page.waitForSelector('[data-testid="result"]');
    await page.tap('[data-testid="again"]');
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.playBot('sensible'); });
  }
  await page.waitForSelector('[data-testid="result"][data-result="won"]', { timeout: 5000 });
  s = await state();
  check(s.phase === 'won' && s.scores.length === 10, `«Победа»: ten nights survived, ${s.scores.reduce((a, b) => a + b, 0)} points`);
  check(await count(page, 'new-record') === 0 && JSON.parse((await stored(page)).meta).records.greenford === total, 'the developer\'s battle sets no record');
  await page.waitForTimeout(400);
  await shot('17-victory');
  await page.tap('[data-testid="to-lands"]');
  await page.waitForSelector('[data-testid="lands"]');

  // Held upright, the phone asks to be turned.
  console.log(`  (full screen after «В бой»: ${await page.evaluate(() => document.fullscreenElement !== null)})`);
  await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : undefined));
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  check(await page.locator('.rotate').isVisible(), 'held upright, the phone asks to be turned');
  await shot('18-portrait');
  await context.close();
}
