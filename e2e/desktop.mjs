// The laptop: a window of 1440x900, the mouse and the keyboard.
import { SEED, SHOTS, buildWhatCan, check, count, kingOn, load, morningOf, openPage, spotOn, stateOf, stored, toDay, toTheEnd, watchMornings } from './lib.mjs';

export async function desktop(browser, url) {
  console.log('\n1440x900, mouse and keyboard');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await openPage(context, 'desktop');
  const shot = (name) => page.screenshot({ path: `${SHOTS}/desktop-${name}.png` });
  const state = () => stateOf(page);
  let s;

  await load(page, url);
  await page.waitForTimeout(300);
  await shot('00-lands');
  const openLands = await page.evaluate(() => window.__oplot.game.lands.filter((l) => !l.soon).length);
  check(openLands >= 2 && await count(page, "play") === openLands && await count(page, 'continue') === 0, `the game opens on the lands, a «В бой» on each of the ${openLands} lands, with nothing to continue`);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  s = await state();
  check(s.screen === 'battle' && s.phase === 'day' && s.day === 1, `«В бой» starts a battle: day ${s.day}, ${s.gold} gold`);
  await watchMornings(page);
  check(await page.evaluate(() => document.querySelector('#stage canvas') !== null), 'the scene has its canvas');
  check((await stored(page)).battle !== null, 'the new battle is written down at once');
  await shot('01-day');

  // Opens the card of a spot with the mouse.
  const open = async (spotId) => {
    const before = await state();
    const at = await spotOn(page, spotId);
    await page.mouse.move(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector(`[data-testid="card"][data-spot="${spotId}"]`, { timeout: 3000 });
    return before;
  };
  let before = await open('M1');
  await page.waitForTimeout(250);
  await shot('02-card-build');
  await page.click('[data-testid="build-windmill"]');
  await page.waitForTimeout(150);
  s = await state();
  check(s.buildings.includes('M1') && s.gold < before.gold, `a mill is built through its card: gold ${before.gold} -> ${s.gold}`);
  check(await count(page, 'card') === 0, 'the card closes after building');

  // The eastern field is off the screen: drag the land to bring it in.
  const offscreen = await spotOn(page, 'T4');
  check(offscreen.x > 1440, `the eastern tower spot is off the screen at first (x = ${Math.round(offscreen.x)})`);
  await page.mouse.move(1000, 640);
  await page.mouse.down();
  await page.mouse.move(800, 640, { steps: 5 });
  await page.mouse.move(520, 640, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const dragged = await spotOn(page, 'T4');
  check(dragged.x < 1440 - 60, `dragging moves the camera by day (x = ${Math.round(dragged.x)})`);
  check(await count(page, 'card') === 0, 'a drag opens no card');

  before = await open('T4');
  await page.click('[data-testid="build-arrowtower"]');
  await page.waitForTimeout(150);
  s = await state();
  check(s.buildings.includes('T4') && s.gold < before.gold, `a tower is built: gold ${before.gold} -> ${s.gold}`);

  before = await open('W2');
  await page.click('[data-testid="build-wall"]');
  await page.waitForTimeout(150);
  s = await state();
  check(s.buildings.includes('W2') && s.gold < before.gold, `a wall is built: gold ${before.gold} -> ${s.gold}`);

  // A building's own card, and an upgrade that is offered with the reason it cannot be had.
  const tower = await spotOn(page, 'T4');
  await page.mouse.click(tower.x, tower.y - 30);
  await page.waitForSelector('[data-testid="card"][data-spot="T4"]');
  check(await page.locator('[data-testid="upgrade"]').isDisabled(), 'the upgrade of the tower is shown, and is not available');
  await page.waitForTimeout(250);
  await shot('03-card-building');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  check(await count(page, 'card') === 0, 'Escape puts the card away');
  check(!(await state()).paused, 'and does not pause while a card was open');
  await shot('04-day-built');

  // Holds a key until the king gets where he is going.
  const walk = async (code, arrived, what) => {
    await page.keyboard.down(code);
    let ok = true;
    try {
      await page.waitForFunction(arrived, null, { timeout: 12_000, polling: 50 });
    } catch {
      ok = false;
    }
    await page.keyboard.up(code);
    const k = (await state()).king;
    check(ok, `${what}: the king is at ${k ? `${k.x.toFixed(2)}, ${k.y.toFixed(2)}` : 'nowhere'}`);
  };

  // The king walks by day, and the camera comes back to him. Behind the castle he is still seen.
  await walk('KeyA', () => window.__oplot.state.units.find((u) => u.id === 0).x < 14.4, 'A walks left');
  await page.waitForTimeout(700);
  const kingAt = await kingOn(page);
  check(Math.abs(kingAt.x - 720) < 220, `the camera returns to the walking king (he is at x = ${Math.round(kingAt.x)} on the screen)`);
  await walk('KeyW', () => window.__oplot.state.units.find((u) => u.id === 0).y < 8.75, 'W walks north');
  await walk('KeyD', () => window.__oplot.state.units.find((u) => u.id === 0).x > 16, 'D walks right, behind the castle');
  await page.waitForTimeout(500);
  await shot('04b-king-behind-castle');
  await walk('KeyA', () => window.__oplot.state.units.find((u) => u.id === 0).x < 14.4, 'A walks back');
  await walk('KeyS', () => window.__oplot.state.units.find((u) => u.id === 0).y > 11.4, 'S walks south');

  // The whole land by day: Tab tapped stays out, tapped again comes back; held, it is a look; the wheel does the same.
  const cellW = () => page.evaluate(() => window.__oplot.screenOfCell(1, 0).x - window.__oplot.screenOfCell(0, 0).x);
  const landW = await page.evaluate(() => window.__oplot.game.battle.world.land.width);
  const until = async (want) => { for (let i = 0; i < 150 && !want(await cellW()); i += 1) await page.waitForTimeout(100); return cellW(); };
  const close = await cellW();
  const out = (w) => Math.abs(w - 1440 / landW) < 0.05;
  const home = (w) => Math.abs(w - close) < 0.3;
  await page.keyboard.press('Tab');
  let far = await until(out);
  check(out(far) && await count(page, 'to-king') === 1, `Tab shows the whole land by day: a cell ${close.toFixed(1)} -> ${far.toFixed(1)} points`);
  check(await page.evaluate(() => document.activeElement === document.body || document.activeElement === null), 'Tab does not move the browser\'s focus');
  await page.keyboard.press('Tab');
  let near = await until(home);
  check(home(near), `Tab again returns to the king (a cell ${near.toFixed(1)} of ${close.toFixed(1)} points)`);
  await page.keyboard.down('Tab');
  far = await until(out);
  await page.keyboard.up('Tab');
  near = await until(home);
  check(out(far) && home(near), `Tab held is a look: out while it is down (${far.toFixed(1)}), back when it is let go (${near.toFixed(1)})`);

  // The scouts' report.
  check(await count(page, 'scout') === 1, 'the scouts\' report is open on a large screen');
  check(await page.locator('[data-testid="scout"] [data-gate]').count() >= 1, 'and names a gate for tonight');

  // The camera by day: the wheel zooms out to the whole land.
  await page.mouse.move(720, 450);
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, 240);
  await page.waitForTimeout(300);
  await shot('05-day-whole-map');
  check(await count(page, 'to-king') === 1, 'a free camera offers the way back to the king');
  await page.click('[data-testid="to-king"]');
  await page.waitForTimeout(900);

  // A hidden tab pauses the battle.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(150);
  check((await state()).paused && await count(page, 'pause') === 1, 'a hidden tab pauses the battle');
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  await shot('05b-pause-menu');
  check((await state()).paused, 'and it stays paused when the tab is back');
  await page.click('[data-testid="resume"]');
  await page.waitForTimeout(150);

  // The night starts when its button is held.
  const night = page.locator('[data-testid="start-night"]');
  const box = await night.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(450);
  s = await state();
  check(s.phase === 'day', 'a short press does not start the night');
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  s = await state();
  check(s.phase === 'night', 'holding the button starts the night');
  check((await stored(page)).battle !== null, 'the day before the night stays written down');
  // The night stands while it is looked at: a picture drawn in software takes its time, and the
  // night must not run on meanwhile with the king idle — on a busy machine the castle would fall.
  await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
  await page.mouse.move(720, 300);
  await page.waitForTimeout(900);
  await shot('06-night-start');
  await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });

  // The whole land by night: Tab shows it, the king obeys meanwhile, Tab again returns to him. The
  // battle stands while the camera glides, so that the night does not run away from the check.
  const freeze = (on) => page.evaluate((v) => { window.__oplot.game.battle.speed = v ? 0 : 1; }, on);
  await freeze(true);
  const closeN = await cellW();
  await page.keyboard.press('Tab');
  let farN = await until(out);
  const endsN = await page.evaluate((w) => ({ left: window.__oplot.screenOfCell(0, 0).x, right: window.__oplot.screenOfCell(w, 0).x }), landW);
  check(out(farN) && endsN.left > -1 && endsN.right < 1441 && (await state()).phase === 'night',
    `Tab shows the whole land by night: a cell ${closeN.toFixed(1)} -> ${farN.toFixed(1)} points, the land from x = ${Math.round(endsN.left)} to ${Math.round(endsN.right)}`);
  check(await count(page, 'to-king') === 1 && await count(page, 'surge') === 1, 'with the way back to the king and the surges of the night on the screen');
  await freeze(false);
  before = await state();
  await page.keyboard.down('KeyD');
  await page.waitForFunction((x) => window.__oplot.state.units.find((u) => u.id === 0).x > x + 0.5, before.king.x, { timeout: 15_000 }).catch(() => {});
  await page.keyboard.up('KeyD');
  s = await state();
  check(s.king.x > before.king.x + 0.5 && out(await cellW()), `the king walks while the whole land is in sight: x ${before.king.x.toFixed(1)} -> ${s.king.x.toFixed(1)}, the camera stays out`);
  await page.keyboard.press('Space');
  check((await state()).cooldown > 0, 'and Space uses the ability');
  await freeze(true);
  await page.waitForTimeout(400);
  await shot('06b-night-whole-land');
  await page.keyboard.press('Tab');
  const nearN = await until((w) => Math.abs(w - closeN) < 0.3);
  check(Math.abs(nearN - closeN) < 0.3, `Tab again returns to the king (a cell ${nearN.toFixed(1)} of ${closeN.toFixed(1)} points)`);
  // Held, Tab is a look by night too: out while it is down, back to the king when it is let go.
  const homeN = (w) => Math.abs(w - closeN) < 0.3;
  await page.keyboard.down('Tab');
  farN = await until(out);
  const heldPhase = (await state()).phase;
  await page.keyboard.up('Tab');
  let backN = await until(homeN);
  check(out(farN) && homeN(backN) && heldPhase === 'night' && await count(page, 'to-king') === 0,
    `Tab held is a look by night: out while it is down (${farN.toFixed(1)}), back at the king when it is let go (${backN.toFixed(1)})`);
  // The wheel by night: away shows the whole land, towards returns to the king; the camera is never left loose.
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 240);
  farN = await until(out);
  check(out(farN) && await count(page, 'to-king') === 1, `the wheel turned away shows the whole land by night (a cell ${farN.toFixed(1)} points)`);
  await page.mouse.wheel(0, -240);
  backN = await until(homeN);
  const kingN = await kingOn(page);
  check(homeN(backN) && await count(page, 'to-king') === 0 && Math.abs(kingN.x - 720) < 260,
    `and turned towards returns to the king (a cell ${backN.toFixed(1)} points, he is at x = ${Math.round(kingN.x)})`);
  await freeze(false);

  // The king goes round the castle to the western road, to meet the enemy there.
  await walk('ArrowLeft', () => window.__oplot.state.units.find((u) => u.id === 0).x < 14.2, 'the left arrow walks west');
  await walk('KeyW', () => window.__oplot.state.units.find((u) => u.id === 0).y < 9.7, 'W walks north');
  await walk('KeyA', () => window.__oplot.state.units.find((u) => u.id === 0).x < 9, 'A walks west along the road');

  // The enemies come up to him, in real time; he strikes by himself.
  const struck = await page.evaluate(() => new Promise((resolve) => {
    let blows = 0;
    const stop = window.__oplot.game.battle.session.onEvents((events) => {
      for (const e of events) if (e.type === 'unitStruck' && e.unitId === 0) blows += 1;
    });
    const t0 = performance.now();
    const poll = () => {
      if (blows >= 2 || performance.now() - t0 > 30_000) {
        stop();
        resolve(blows);
      } else setTimeout(poll, 30);
    };
    poll();
  }));
  s = await state();
  check(struck >= 2 && s.phase === 'night', `the king fights: ${struck} blows landed, ${s.enemies} enemies around`);
  await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
  await shot('07-night-fight');
  await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });

  // The ability needs the king on the field and rested: a king who fell in the fight is waited for.
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase !== 'night' || (st.units.some((u) => u.id === 0) && st.king.abilityCooldown === 0), 900));
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(60);
  await page.keyboard.press('Space');
  await page.waitForTimeout(60);
  await page.keyboard.up('KeyA');
  s = await state();
  await page.evaluate(() => { window.__oplot.game.battle.speed = 0; });
  await shot('08-night-ability');
  await page.evaluate(() => { window.__oplot.game.battle.speed = 1; });
  check(s.cooldown > 0, `Space uses the ability: ${s.cooldown} steps until it is ready again`);
  // Back to the castle: the rest of the night he holds the road there.
  await walk('KeyD', () => !window.__oplot.state.units.some((u) => u.id === 0) || window.__oplot.state.units.find((u) => u.id === 0).x > 13.5, 'D walks back east');

  // Pause.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="pause"]');
  const t1 = (await state()).tick;
  await page.waitForTimeout(400);
  check((await state()).tick === t1, 'Escape pauses the battle');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check((await state()).tick > t1, 'and Escape again lets it go on');

  // The first night to its morning, fast. The night may have ended by itself on a slow machine: what the
  // morning paid is read from the morning the game announced, whenever that was.
  // The rest of the night is played, not sat out: the king goes for the enemy nearest to the castle,
  // step by step of the battle — the same on a busy machine and on a quiet one. (Left standing where
  // the checks above put him, he lets a castle with one tower fall on some runs.)
  await page.evaluate(() => {
    const o = window.__oplot;
    const land = o.game.battle.world.land;
    const home = { x: land.castle.x + land.castle.w / 2, y: land.castle.y + land.castle.h / 2 };
    o.game.battle.runWith((st) => {
      if (st.phase !== 'night') return null;
      const king = st.units.find((u) => u.id === 0);
      if (!king) return [];
      let foe = null, near = Infinity;
      for (const u of st.units) {
        if (u.side !== 'enemy' || u.hp <= 0) continue;
        const d = Math.hypot(u.x - home.x, u.y - home.y);
        if (d < near) { near = d; foe = u; }
      }
      // Nobody near: he waits before the gate of the castle.
      const to = foe && near < 9 ? foe : { x: home.x, y: land.castle.y + land.castle.h + 1 };
      const dx = to.x - king.x, dy = to.y - king.y, len = Math.hypot(dx, dy);
      return [{ type: 'move', x: len > 0.6 ? dx / len : 0, y: len > 0.6 ? dy / len : 0 }];
    }, 20_000);
  });
  await toDay(page, 2);
  await page.waitForTimeout(500);
  s = await state();
  check(s.phase === 'day' && s.day === 2 && s.scores.length === 1, `the first night is survived: ${s.phase}, day ${s.day}, score ${s.scores[0]}`);
  const morning = await morningOf(page, 1);
  check(morning !== null && morning.income > 0 && morning.goldAfter === morning.goldAtDusk + morning.income && s.gold === morning.goldAfter,
    `the morning pays: ${morning?.goldAtDusk} + ${morning?.income} = ${s.gold}`);
  const plaque = await page.locator('[data-testid="morning"]').innerText({ timeout: 1000 }).catch(() => null);
  check(plaque === null ? morning?.shown === true : plaque.includes(`+${morning?.income}`), `and says how much (${plaque === null ? 'the plaque was shown and has gone' : 'the plaque is up'})`);
  await shot('09-morning');

  // The castle's card: its upgrade is the moment it picks what it becomes.
  const castle = await spotOn(page, 'castle');
  await page.mouse.click(castle.x, castle.y);
  await page.waitForSelector('[data-testid="card"][data-spot="castle"]');
  check(await count(page, 'upgrade-citadel') === 1 && await count(page, 'upgrade-court') === 1, 'the castle offers its two variants');
  await page.waitForTimeout(250);
  await shot('09b-card-castle');
  await page.click('[data-testid="card-close"]');

  // The night also starts on Enter held.
  await page.keyboard.down('Enter');
  await page.waitForTimeout(700);
  await page.keyboard.up('Enter');
  s = await state();
  check(s.phase === 'night' && s.day === 2, 'holding Enter starts the second night');

  // To the end of the battle, fast.
  const steps = await toTheEnd(page);
  await page.waitForSelector('[data-testid="result"]', { timeout: 5000 });
  s = await state();
  const total = s.scores.reduce((a, b) => a + b, 0);
  check(s.phase === 'won' || s.phase === 'lost', `the battle is played to its end in ${steps} steps: ${s.phase} on night ${s.day}`);
  const kept = await stored(page);
  check(kept.battle === null, 'the save of a finished battle is removed');
  check(JSON.parse(kept.meta ?? '{}').records?.greenford === total, `the score ${total} is kept as the record`);
  check(await count(page, 'new-record') === (total > 0 ? 1 : 0), 'the result says that the record is new');
  await page.waitForTimeout(500);
  await shot('10-result');

  // Once more.
  await page.click('[data-testid="again"]');
  await page.waitForTimeout(600);
  s = await state();
  check(s.phase === 'day' && s.day === 1 && s.buildings.length === 1, 'a new battle starts from the result screen');
  await shot('11-again');

  // A second battle: squads, towers, a wall, with gold from the developer's tools, and the nights led
  // by the bot's hand (a king who stands idle loses the second night). It shows the field busy, with soldiers and shots.
  await page.evaluate(() => window.__oplot.giveGold(150));
  const untilDay = (day) => page.evaluate((d) => window.__oplot.playBot('sensible', (st) => st.phase !== 'day' && st.phase !== 'night' || (st.phase === 'day' && st.day >= d)), day);
  const wishes = [
    ['BI2', 'spearmen'], ['BA1', 'bowmen'], ['M1', 'windmill'], ['T4', 'arrowtower'], ['W2', 'wall'], ['BI1', 'spearmen'],
    ['BA2', 'bowmen'], ['T3', 'arrowtower'], ['W1', 'wall'], ['T1', 'arrowtower'], ['T2', 'arrowtower'], ['M2', 'windmill'],
  ];
  let busy = false;
  for (let day = 1; day <= 4; day += 1) {
    s = await state();
    if (s.phase !== 'day' || s.day !== day) break;
    const built = await buildWhatCan(page, wishes);
    console.log(`  (day ${day}: built ${built.join(', ') || 'nothing'}; gold left ${(await state()).gold})`);
    if (day === 2) {
      // Squads on the panel: the keys choose them, a click on the ground sends them, the choice stays.
      await page.waitForTimeout(300);
      check(await count(page, 'squad-BI2') === 1 && await count(page, 'squad-BA1') === 1, 'every squad has its badge on the panel');
      await page.keyboard.press('Digit1');
      s = await state();
      check(s.selection.length === 1, `the key 1 chooses a squad: ${s.selection.join()}`);
      const chosen = s.selection[0];
      // The whole land is brought into sight first, wherever the camera stands.
      await page.keyboard.press('Tab');
      await page.waitForTimeout(1500);
      const spot = await spotOn(page, 'T1');
      await page.mouse.click(spot.x, spot.y);
      check(await count(page, 'card') === 0, 'with a squad chosen a click on a building spot opens no card');
      const ground = await page.evaluate(() => window.__oplot.screenOfCell(18.5, 12.5));
      await page.mouse.click(ground.x, ground.y);
      s = await state();
      const post = s.squads[chosen].post;
      check(Math.hypot(post.x - 18.5, post.y - 12.5) < 1.5 && s.selection.length === 1,
        `a click on the ground sends the squad there, and it stays chosen: post ${post.x.toFixed(1)}, ${post.y.toFixed(1)}`);
      await page.waitForTimeout(700);
      await shot('12-squad-ordered');
      await page.keyboard.press('Backquote');
      s = await state();
      check(s.selection.length >= 2, `the key left of 1 chooses all squads: ${s.selection.join()}`);
      await page.mouse.click(720, 700, { button: 'right' });
      check((await state()).selection.length === 0, 'the right button lets the squads go');
      // Back home, so that the squad guards its own gate tonight.
      await page.click(`[data-testid="squad-${chosen}"]`);
      const home = await spotOn(page, chosen);
      await page.mouse.click(home.x, home.y);
      s = await state();
      check(s.squads[chosen].mode === 'hold' && Math.hypot(s.squads[chosen].post.x - post.x, s.squads[chosen].post.y - post.y) > 1,
        'a click on its own barracks sends the squad home');
      await page.keyboard.press('Escape');
      check((await state()).selection.length === 0 && !(await state()).paused, 'Escape lets the squad go before it pauses');
    }
    if (day >= 2 && !busy) {
      // Stop in the thick of the night: enemies on the field and shots in the air.
      await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase !== 'day' && (st.phase !== 'night'
        || (st.units.filter((u) => u.side === 'enemy').length >= 4 && st.projectiles.length >= 2))));
      s = await state();
      if (s.phase === 'night') {
        busy = true;
        await page.waitForTimeout(600);
        await shot('13-night-busy');
        check(s.soldiers > 0 && s.enemies > 0, `night ${s.day} in full swing: ${s.soldiers} soldiers, ${s.enemies} enemies, ${s.shots} shots in the air`);
      }
    }
    if (busy) break;
    await untilDay(day + 1);
  }
  check(busy, 'a night with soldiers, enemies and shots was seen');

  // The king falls: the camera stays, the wait is counted down, the ability is not on offer.
  // He walks alone at the nearest enemy, wherever it is, and does not turn back.
  s = await state();
  if (s.phase === 'night') {
    await page.evaluate(() => {
      const o = window.__oplot;
      o.game.battle.runWith((st) => {
        if (st.phase !== 'night' || st.king.respawnTicks !== null) return null;
        const king = st.units.find((u) => u.id === 0);
        if (!king) return null;
        let best = null, bestD = Infinity;
        for (const u of st.units) {
          if (u.side !== 'enemy' || u.hp <= 0) continue;
          const d = Math.hypot(u.x - king.x, u.y - king.y);
          if (d < bestD) { bestD = d; best = u; }
        }
        if (!best || bestD < 0.6) return [{ type: 'move', x: 0, y: 0 }];
        return [{ type: 'move', x: (best.x - king.x) / bestD, y: (best.y - king.y) / bestD }];
      }, 9000);
    });
  }
  s = await state();
  if (s.phase === 'night' && s.king === null) {
    // Beside other checks on a busy machine the panel may take a moment longer to come.
    const shown = await page.waitForSelector('[data-testid="king-down"]', { timeout: 4000 }).then(() => true).catch(() => false);
    check(shown && await count(page, 'king-down') === 1, `the fall of the king is shown with its countdown (night ${s.day})`);
    check(await page.locator('[data-testid="ability"]').isDisabled(), 'the ability is not on offer while the king is away');
    // Any message from before has gone by now.
    await page.waitForSelector('[data-testid="toast"]', { state: 'detached', timeout: 4000 }).catch(() => {});
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    check(await count(page, 'toast') === 0, 'and pressing it says nothing');
    await shot('14-king-down');
    await page.evaluate(() => window.__oplot.runUntil((st) => st.units.some((u) => u.id === 0)));
    await page.waitForTimeout(300);
    s = await state();
    check(s.king !== null || s.phase !== 'night', 'the king returns');
  } else {
    check(false, `the king never fell in the second battle (it is ${s.phase}, day ${s.day})`);
  }

  // Giving up: asked twice, then back to the lands with no battle to continue.
  s = await state();
  if (s.phase === 'won' || s.phase === 'lost') {
    await page.click('[data-testid="again"]');
    await page.waitForTimeout(300);
  }
  await page.click('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await page.click('[data-testid="surrender"]');
  check((await state()).screen === 'battle', 'one press on «Сдаться» only asks');
  await page.waitForTimeout(200);
  await shot('15-surrender');
  await page.click('[data-testid="surrender"]');
  await page.waitForSelector('[data-testid="lands"]');
  check((await stored(page)).battle === null && await count(page, 'continue') === 0, 'the second press gives the battle up: nothing is left to continue');
  check((await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText()).includes(String(total)) || JSON.parse((await stored(page)).meta).records.greenford >= total,
    'the lands show the record');
  await page.waitForTimeout(200);
  await shot('16-lands-record');

  // The developer's panel: gold, a day, speed, a castle that cannot fall; and with it, a victory.
  const recordBefore = JSON.parse((await stored(page)).meta).records.greenford;
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  await page.click('[data-testid="dev-toggle"]');
  before = await state();
  await page.click('[data-testid="dev-gold"]');
  s = await state();
  check(s.gold === before.gold + 50 && s.dev, `the panel gives gold and marks the battle: ${before.gold} -> ${s.gold}`);
  await page.selectOption('[data-testid="dev-day-select"]', '8');
  await page.click('[data-testid="dev-day"]');
  s = await state();
  check(s.day === 8 && s.phase === 'day' && s.scores.length === 7, `the panel jumps to a day: day ${s.day}`);
  await page.click('[data-testid="dev-gold"]');
  await page.click('[data-testid="dev-gold"]');
  await page.click('[data-testid="dev-gold"]');
  const army = await buildWhatCan(page, wishes);
  check(army.length === wishes.length, `everything is built with the developer's gold (${army.length} buildings)`);
  await page.click('[data-testid="dev-invulnerable"]');
  await page.click('[data-testid="dev-speed"]');
  check(await page.evaluate(() => window.__oplot.invulnerable && window.__oplot.speed === 4), 'the castle is made invulnerable, the speed fourfold');
  await page.waitForTimeout(700);
  check(/\d+ к\/с/.test(await page.locator('[data-testid="dev-readout"]').innerText()), 'the readout shows frames a second and the time of a step');
  await shot('17-dev-panel');
  const download = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.click('[data-testid="dev-log"]');
  const file = await download;
  check(file !== null && file.suggestedFilename().endsWith('.json'), `the journal is handed out as a file: ${file?.suggestedFilename()}`);
  // Night 8 at four times the speed, for a second, then fast to the end.
  await page.keyboard.down('Enter');
  await page.waitForTimeout(700);
  await page.keyboard.up('Enter');
  // Against the plain speed on the same machine at the same moment: a busy machine makes fewer steps
  // a second at any speed, but four times the speed still makes a good deal more than one.
  const rate = () => page.evaluate(() => new Promise((done) => {
    const o = window.__oplot, t0 = performance.now(), from = o.state.tick;
    setTimeout(() => done(((o.state.tick - from) * 1000) / (performance.now() - t0)), 1000);
  }));
  const fast = await rate();
  await page.evaluate(() => window.__oplot.setSpeed(1));
  const plain = await rate();
  await page.evaluate(() => window.__oplot.setSpeed(4));
  // Half as many again at the least: beside other browsers drawing in software the machine cannot make all four.
  check(plain > 0 && fast > plain * 1.5, `at four times the speed a second makes ${fast.toFixed(0)} steps, against ${plain.toFixed(0)} at the plain speed`);
  await shot('18-night8');
  await page.evaluate(() => window.__oplot.playBot('sensible'));
  await page.waitForSelector('[data-testid="result"]');
  s = await state();
  check(s.phase === 'won', `with a castle that cannot fall the battle is won: ${s.phase}`);
  check(JSON.parse((await stored(page)).meta).records.greenford === recordBefore && await count(page, 'new-record') === 0,
    'a battle touched by the developer\'s tools sets no record');
  await page.waitForTimeout(400);
  await shot('19-victory');
  await page.click('[data-testid="to-lands"]');
  await page.waitForSelector('[data-testid="lands"]');
  check(true, '«К землям» leads back to the lands');

  const timing = await page.evaluate(() => window.__oplot.timings());
  console.log(`  frame ${timing.frameMs.toFixed(2)} ms, step ${timing.stepMs.toFixed(3)} ms, ${timing.fps.toFixed(0)} frames a second (software rendering)`);
  await context.close();
}

// A screen with two device pixels per point, like the MacBook's: the picture is sharp, and a click still finds its spot.
export async function hidpi(browser, url) {
  console.log('\n1440x900 at two pixels per point');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await openPage(context, 'hidpi');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const size = await page.evaluate(() => { const c = document.querySelector('#stage canvas'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }; });
  check(size.w === 2880 && size.h === 1800 && size.cw === 1440 && size.ch === 900, `the canvas has two pixels per point: ${size.w}x${size.h} shown as ${size.cw}x${size.ch}`);
  for (const id of ['BI1', 'T1', 'M2']) {
    const at = await spotOn(page, id);
    await page.mouse.click(at.x, at.y);
    check(await page.locator(`[data-testid="card"][data-spot="${id}"]`).count() === 1, `a click on ${id} opens the card of ${id}`);
  }
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/hidpi-01-card.png` });

  // The window changes its size: the scene follows, and a click still finds its spot.
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1180, height: 760 });
  // The scene follows on its next frames: on a busy machine those take their time.
  await page.waitForFunction(() => document.querySelector('#stage canvas').clientWidth === 1180 && document.querySelector('#stage canvas').width === 2360, null, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(300);
  const resized = await page.evaluate(() => { const c = document.querySelector('#stage canvas'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }; });
  check(resized.w === 2360 && resized.h === 1520 && resized.cw === 1180 && resized.ch === 760,
    `the canvas follows the window: ${resized.w}x${resized.h} shown as ${resized.cw}x${resized.ch}`);
  for (const id of ['T2', 'W1']) {
    const at = await spotOn(page, id);
    await page.mouse.click(at.x, at.y);
    check(await page.locator(`[data-testid="card"][data-spot="${id}"]`).count() === 1, `after the resize a click on ${id} opens the card of ${id}`);
  }
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/hidpi-02-resized.png` });
  await context.close();
}

// What the browser's storage may do to the game: refuse to work, or hold something that is not a battle.
export async function storage(browser, url) {
  console.log('\nstorage that fails');
  let context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('no room', 'QuotaExceededError'); };
  });
  let page = await openPage(context, 'no storage');
  await load(page, url);
  check((await page.locator('[data-testid="notice"]').innerText()).includes('без сохранений'), 'without storage the game says so');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/storage-01-unavailable.png` });
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(300);
  const built = await buildWhatCan(page, [['M1', 'windmill']]);
  await toDay(page, 2);
  const s = await stateOf(page);
  check(built.length === 1 && s.day === 2, `and plays without saves: day ${s.day}`);
  await context.close();

  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('oplot.battle', '{"version":2,"dev":false,"save":{"version":1,"day":3}}');
      localStorage.setItem('oplot.meta', '{"version":2,"records":{"greenford":4321},"settings":{}}');
    }
  });
  page = await openPage(context, 'broken save');
  await load(page, url);
  check((await page.locator('[data-testid="notice"]').innerText()).includes('сброшен'), 'a save that cannot be read is reset, and the game says so');
  check(await count(page, 'continue') === 0 && (await stored(page)).battle === null, 'there is nothing to continue, and the bad save is gone');
  check((await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText()).includes('4321'), 'the record is still there');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/storage-02-broken-save.png` });
  await context.close();

  // What a player of the earlier version comes back with: a battle of version 1 on the old land, old records, settings.
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('oplot.battle', '{"version":1,"dev":false,"difficulty":"easy","save":{"version":2,"landId":"greenford","day":3}}');
      localStorage.setItem('oplot.meta', '{"version":1,"records":{"greenford":9741,"greenford:easy":5000},"settings":{"difficulty":"easy","tutorialDone":true,"quality":"reduced"}}');
    }
  });
  page = await openPage(context, 'old save');
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="lands"]') !== null);
  const said = await page.locator('[data-testid="notice"]').innerText();
  check(said.includes('обновилась') && said.includes('заново'), `a battle of the earlier version is removed, and the game says why: «${said}»`);
  check(await count(page, 'continue') === 0 && (await stored(page)).battle === null, 'there is nothing to continue, and the old battle is gone');
  check((await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText()).includes('Рекорда пока нет'), 'the records of the old rules are dropped');
  check(await page.evaluate(() => document.querySelectorAll('[data-testid="levels"], [data-testid^="level-"]').length) === 0, 'no card has a switch of levels: the level stored then is read by nothing');
  check(await page.evaluate(() => window.__oplot.quality) === 'reduced', 'the settings are kept: the picture stays as it was chosen');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/storage-03-old-version.png` });
  await context.close();
}
