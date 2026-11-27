// The art on the field: the same walk through a battle at the size of a desk and of a phone, for
// the eyes more than for the checks. Day and night with squads, towers, walls, enemies and shots;
// the lands, a card, the pause and the result. And a picture that does not load: its stand-in is drawn.
import { SHOTS, artOf, check, load, openPage, problems, spotOn, stateOf } from './lib.mjs';

const SIZES = [
  { name: 'desk', context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  {
    name: 'phone',
    context: {
      viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    },
  },
];

/**
 * Lets the bot play, unseen, until the night `day` has enemies in the yard and a fight going: shots in
 * the air, or blows being dealt. The battle then stands, so that what was found is what is looked at.
 */
const toBusyNight = (page, day, enemies) => page.evaluate(async ([d, n]) => {
  const o = window.__oplot;
  await o.playBot('sensible', (st) => st.phase === 'night' && st.day === d && st.units.filter((u) => u.side === 'enemy' && u.hp > 0).length >= n
    && (st.projectiles.length >= 2 || st.units.filter((u) => u.attacking).length >= 2));
  o.game.battle.speed = 0;
}, [day, enemies]);
const goOn = (page) => page.evaluate(() => { window.__oplot.game.battle.speed = 1; });

async function walk(browser, url, size) {
  console.log(`\nthe art at ${size.context.viewport.width}x${size.context.viewport.height}`);
  const context = await browser.newContext(size.context);
  const page = await openPage(context, `art ${size.name}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/art-${size.name}-${name}.png` });
  const press = (sel) => (size.context.hasTouch ? page.tap(sel) : page.click(sel));
  const pressAt = (p) => (size.context.hasTouch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));

  await load(page, url);
  const art = await artOf(page);
  check(art.total >= 39 && art.loaded === art.total && art.failed.length === 0, `every picture of the art has loaded: ${art.loaded} of ${art.total}`);
  check(art.ground === 'ground.webp', `the ground is the painted one, in its light format: ${art.ground}`);
  await page.waitForTimeout(400);
  await shot('01-lands');

  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(1200);
  await shot('02-day-1');

  // A card with the picture of what it builds.
  await pressAt(await spotOn(page, 'T1'));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  await shot('03-card-build');
  await press('[data-testid="card-close"]');

  // The bot builds and fights; the check looks in on its days and nights, and on the hours between them.
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase === 'night'));
  await page.waitForTimeout(550);
  await shot('04-dusk');
  await toBusyNight(page, 2, 3);
  await page.waitForTimeout(1700);
  await shot('05-night-2');
  let s = await stateOf(page);
  check(s.phase === 'night' && s.day === 2 && s.enemies >= 3, `night 2 with a fight on the screen: ${s.enemies} enemies, ${s.shots} shots, ${s.soldiers} soldiers`);
  await goOn(page);

  await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase === 'day' && st.day === 4));
  await page.waitForTimeout(750);
  await shot('06-sunrise');
  await page.waitForTimeout(1800);
  await shot('07-day-4');
  if (size.name === 'desk') {
    // The whole land, to see the plots, the walls and the passes on the painted ground.
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 2400);
    await page.waitForTimeout(500);
    await shot('08-day-4-whole-land');
  }
  s = await stateOf(page);
  const built = s.buildings.find((b) => b !== 'castle' && !b.startsWith('W'));
  if (built) {
    await pressAt(await spotOn(page, built));
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(300);
    await shot('09-card-building');
    await press('[data-testid="card-close"]');
  }
  await pressAt(await spotOn(page, 'castle'));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  await shot('10-card-castle');
  await press('[data-testid="card-close"]');

  await toBusyNight(page, 5, 8);
  await page.waitForTimeout(1700);
  await shot('11-night-5');
  await goOn(page);
  await page.waitForTimeout(700);
  await shot('12-night-5-later');

  await press('[data-testid="pause-button"]');
  await page.waitForTimeout(300);
  await shot('13-pause');
  await press('[data-testid="resume"]');

  await toBusyNight(page, 8, 12);
  await page.waitForTimeout(1700);
  await shot('14-night-8');
  await goOn(page);
  s = await stateOf(page);
  check(s.phase === 'night' || s.phase === 'won' || s.phase === 'lost', `the bot is in night ${s.day}: ${s.buildings.length} buildings, ${s.soldiers} soldiers, ${s.enemies} enemies`);
  const t = await page.evaluate(() => window.__oplot.timings());
  console.log(`  (night ${s.day} in software: ${t.fps.toFixed(0)} frames a second, a frame ${t.frameMs.toFixed(1)} ms, a step ${t.stepMs.toFixed(2)} ms)`);

  if (size.name === 'desk') {
    // The whole land in the dark: the mist at its edges, the fires, and no straight edge anywhere.
    // By night the camera is the king's; the check takes it for a moment.
    await page.evaluate(() => window.__oplot.game.battle.scene.camera.overview());
    await page.waitForTimeout(1400);
    await shot('14b-night-8-whole-land');
    await page.evaluate(() => window.__oplot.game.battle.scene.camera.follow());
    await page.waitForTimeout(300);
  }

  await page.evaluate(() => window.__oplot.playBot('sensible'));
  await page.waitForSelector('[data-testid="result"]', { timeout: 10_000 });
  await page.waitForTimeout(500);
  await shot('15-result');
  await context.close();
}

/** One picture is lost on the way: the game says so in the console and draws the stand-in. */
async function lost(browser, url) {
  console.log('\na picture that does not load');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const warnings = [];
  page.on('pageerror', (e) => problems.push(`lost picture: page error: ${e.message}`));
  page.on('console', (m) => {
    // The browser itself reports the failed request as an error; that one is expected here.
    if (m.type() === 'warning') warnings.push(m.text());
    else if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`lost picture: console.error: ${m.text()}`);
  });
  await page.route('**/sprites/unit.king.png*', (route) => route.abort());
  await page.route('**/sprites/building.castle.1.png*', (route) => route.fulfill({ status: 404, body: 'gone' }));
  await load(page, url);
  const art = await artOf(page);
  check(art.failed.includes('unit.king') && art.failed.includes('building.castle.1') && art.loaded === art.total - 2,
    `two pictures are missing and the rest are there: ${art.loaded} of ${art.total}, missing ${art.failed.join(', ')}`);
  check(warnings.filter((w) => w.includes('заглушка')).length === 2, `the console is warned of each: ${warnings.length} warnings`);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/art-lost-01-stand-ins.png` });
  const s = await stateOf(page);
  check(s.screen === 'battle' && s.phase === 'day', 'the battle starts all the same, with stand-ins for the king and the castle');
  await context.close();
}

/** A wall that has fallen: one line of rubble along its whole length, smouldering in the dark. */
async function ruins(browser, url) {
  console.log('\na fallen wall');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'ruins');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const fallen = () => page.evaluate(() => Object.values(window.__oplot.state.buildings).filter((b) => b.kind === 'wall' && b.hp <= 0).map((b) => b.spotId));
  await page.evaluate(() => window.__oplot.playBot('sensible', (st) =>
    st.phase === 'night' && Object.values(st.buildings).some((b) => b.kind === 'wall' && b.hp <= 0)));
  const down = await fallen();
  check(down.length > 0, `a wall has fallen in the bot's battle: ${down.join(', ')}`);
  if (down.length > 0) {
    await page.waitForTimeout(1500);
    const at = await spotOn(page, down[0]);
    const clip = { x: Math.max(0, Math.min(1440 - 520, at.x - 260)), y: Math.max(0, Math.min(900 - 360, at.y - 180)), width: 520, height: 360 };
    await page.screenshot({ path: `${SHOTS}/art-ruins-01-fallen-wall.png`, clip });
    await page.evaluate(() => window.__oplot.game.battle.scene.camera.overview());
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${SHOTS}/art-ruins-02-whole-land.png` });
  }
  await context.close();
}

/** The switch of the pause, and the game making its pictures lighter by itself on a machine that cannot keep up. */
async function quality(browser, url) {
  console.log('\nfull and reduced pictures');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'quality');
  // Nothing is chosen for the game here: it starts with the full picture and watches its frames.
  await load(page, url, null);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  check(await page.evaluate(() => window.__oplot.quality) === 'full', 'a battle starts with the full picture');
  await page.waitForTimeout(4500);
  let t = await page.evaluate(() => ({ ...window.__oplot.timings(), quality: window.__oplot.quality }));
  // A machine so busy that some frames take over half a second is told from a pause by the game, and the
  // count of slow frames starts again: such a machine is given longer to be noticed.
  if (t.fps < 24 && t.quality !== 'reduced') {
    await page.waitForFunction(() => window.__oplot.quality === 'reduced', null, { timeout: 25_000 }).catch(() => {});
    t = await page.evaluate(() => ({ ...window.__oplot.timings(), quality: window.__oplot.quality }));
  }
  // In a container the picture is drawn in software, far too slowly: the game must have noticed.
  // Right at the border between the two it may go either way: only a clearly slow machine is checked.
  if (t.fps < 24) {
    check(t.quality === 'reduced', `at ${t.fps.toFixed(0)} frames a second the game makes its pictures lighter by itself`);
    check((await page.locator('[data-testid="toast"]').count()) <= 1, 'and says so once');
  } else console.log(`  (this machine keeps up at ${t.fps.toFixed(0)} frames a second: the picture stays ${t.quality})`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/art-quality-01-reduced-day.png` });
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'night'));
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${SHOTS}/art-quality-02-reduced-night.png` });

  // The player's own choice is kept, and the game does not change it behind his back.
  await page.click('[data-testid="pause-button"]');
  const before = await page.locator('[data-testid="quality"]').getAttribute('data-quality');
  await page.click('[data-testid="quality"]');
  const after = await page.locator('[data-testid="quality"]').getAttribute('data-quality');
  check(before !== after && after === 'full', `the switch in the pause turns the picture from ${before} to ${after}`);
  await page.click('[data-testid="resume"]');
  await page.waitForTimeout(3500);
  check(await page.evaluate(() => window.__oplot.quality) === 'full', 'a picture the player chose stays as chosen, however slow the machine');
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined);
  check(await page.evaluate(() => window.__oplot.quality) === 'full', 'and is remembered on the next visit');
  await context.close();
}

export async function art(browser, url) {
  for (const size of SIZES) await walk(browser, url, size);
  await lost(browser, url);
  await ruins(browser, url);
  await quality(browser, url);
}
