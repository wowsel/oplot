// What a player meets round the battle itself: the notice while the game loads and the one when it
// breaks, the keys of the menus, the pause that comes by itself, the way back to the lands that
// keeps the battle, and a few things of the phone.
import { SEED, SHOTS, cellOn, check, count, load, openPage, problems, spotOn, stateOf, stored } from './lib.mjs';

const shotOf = (page) => (name) => page.screenshot({ path: `${SHOTS}/polish-${name}.png` });

/** A page whose console errors are the test's own to judge: `expected` says which are meant. */
async function quietPage(context, name, expected) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => problems.push(`${name}: page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (expected.test(m.text())) errors.push(m.text());
    else problems.push(`${name}: console.error: ${m.text()}`);
  });
  return { page, errors };
}

async function desk(browser, url) {
  console.log('\nround the battle, at a desk');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'polish desk');
  const shot = shotOf(page);
  const state = () => stateOf(page);
  let s;

  // While the game is on its way, the page says so in the game's own colours.
  let release = () => {};
  const held = new Promise((r) => { release = r; });
  await page.route('**/assets/*.js', async (route) => { await held; await route.continue(); });
  await page.goto(`${url}/?dev=1&seed=${SEED}`, { waitUntil: 'commit' });
  await page.waitForSelector('[data-testid="boot"]', { timeout: 5000 });
  const boot = await page.locator('[data-testid="boot"]').innerText();
  check(/Оплот/.test(boot) && /Загрузка/.test(boot), `while the game loads the page says so: «${boot.replace(/\s+/g, ' ').trim()}»`);
  await shot('01-loading');
  release();
  await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
  await page.waitForSelector('[data-testid="lands"]');
  check(await count(page, 'boot') === 0, 'and the notice goes when the lands are shown');
  await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await page.waitForTimeout(600);
  await shot('02-lands');

  // Enter on the lands is «В бой».
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  s = await state();
  check(s.screen === 'battle' && s.phase === 'day' && s.day === 1, 'Enter on the lands starts the battle');

  // A pause puts the card away: nothing is bought from under the veil.
  await page.mouse.click(...Object.values(await spotOn(page, 'T1')));
  await page.waitForSelector('[data-testid="card"]');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(200);
  s = await state();
  check(s.paused && await count(page, 'pause') === 1, 'a window that loses the keyboard pauses the battle');
  check(await count(page, 'card') === 0, 'and the pause closes the card');
  const veil = await page.evaluate(() => {
    const pause = document.querySelector('[data-testid="pause"]');
    const top = document.elementFromPoint(60, 40);
    return pause !== null && top !== null && (pause.contains(top) || top.contains(pause) || top.closest('.veil') !== null);
  });
  check(veil, 'the veil of the pause lies over the panels of the battle');
  check(await count(page, 'pause-to-lands') === 1 && await count(page, 'surrender') === 1, 'the pause offers «К землям» beside «Сдаться»');
  await shot('03-pause');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check(!(await state()).paused, 'Enter in the pause is «Продолжить»');

  // A key held through a pause still moves the king after it.
  await page.keyboard.down('d');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const stopped = (await state()).king.x;
  check((await state()).paused, 'Esc pauses');
  await page.keyboard.press('Space');
  await page.waitForFunction((x) => window.__oplot.state.units.find((u) => u.id === 0).x > x + 0.3, stopped, { timeout: 15_000 }).catch(() => {});
  s = await state();
  check(!s.paused && s.king.x > stopped + 0.3, `Space resumes, and the key still held moves the king on: x ${stopped.toFixed(2)} -> ${s.king.x.toFixed(2)}`);
  await page.keyboard.up('d');

  // What an upgrade gives is said on its offer.
  await page.evaluate(() => window.__oplot.giveGold(40));
  await page.waitForTimeout(300);
  await page.mouse.click(...Object.values(await spotOn(page, 'T1')));
  await page.waitForSelector('[data-testid="card"]');
  await page.locator('[data-testid="card"] .offer .btn').first().click();
  await page.waitForTimeout(400);
  if (await count(page, 'card') === 0) await page.mouse.click(...Object.values(await spotOn(page, 'T1')));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  const gives = await page.locator('[data-testid="card"] .offer .offer-text p').allInnerTexts();
  check(gives.some((t) => /→/.test(t)), `an upgrade says what it gives: «${gives.join(' | ')}»`);
  await shot('04-upgrade-says-what-it-gives');
  await page.click('[data-testid="card-close"]');

  // «К землям» leaves the battle and keeps it.
  s = await state();
  await page.click('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  const note = await page.locator('.pause-note').innerText();
  await page.click('[data-testid="pause-to-lands"]');
  await page.waitForSelector('[data-testid="lands"]');
  await page.waitForTimeout(300);
  const offer = await page.locator('[data-testid="continue"]').innerText().catch(() => '');
  check((await stored(page)).battle !== null && offer.includes(String(s.day)), `«К землям» keeps the battle («${note}»): the lands offer «${offer}»`);
  await shot('05-lands-continue');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  const back = await state();
  check(back.screen === 'battle' && back.day === s.day && back.gold === s.gold && back.buildings.length === s.buildings.length,
    `Enter on the lands continues it: day ${back.day}, gold ${back.gold}, ${back.buildings.length} buildings`);

  // After a battle Enter is «Ещё раз» — but not at once: a key still held from the fight must not skip the result.
  await page.click('[data-testid="pause-button"]');
  await page.click('[data-testid="surrender"]');
  await page.click('[data-testid="surrender"]');
  await page.waitForSelector('[data-testid="lands"]');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__oplot.runUntil(() => false));
  await page.waitForSelector('[data-testid="result"]', { timeout: 10_000 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(await count(page, 'result') === 1, 'Enter right after the end of a battle does not skip its result');
  await page.waitForTimeout(1100);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  s = await state();
  check(await count(page, 'result') === 0 && s.screen === 'battle' && s.day === 1 && s.phase === 'day', 'a moment later Enter is «Ещё раз»');
  await context.close();
}

/** The game breaks in the middle of a battle: the player is told, and can start it again. */
async function broken(browser, url) {
  console.log('\na game that breaks');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page, errors } = await quietPage(context, 'broken', /./);
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__oplot.crash());
  await page.waitForSelector('[data-testid="failure"]', { timeout: 5000 });
  const said = await page.locator('[data-testid="failure"]').innerText();
  check(/[а-яё]/i.test(said) && await count(page, 'reload') === 1, `a frame that throws is told of, with a way out: «${said.replace(/\s+/g, ' ').trim()}»`);
  check(errors.length >= 1, 'and the error itself is in the console for whoever looks');
  await page.screenshot({ path: `${SHOTS}/polish-06-failure.png` });
  const tick = await page.evaluate(() => window.__oplot.state.tick);
  await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__oplot.state.tick) === tick, 'the broken battle does not run on behind the notice');
  await page.click('[data-testid="reload"]');
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="lands"]') !== null, null, { timeout: 20_000 });
  check(await count(page, 'failure') === 0, '«Перезагрузить» starts the game anew');
  await context.close();
}

/** The list of the pictures never comes: the game does not wait for ever, it starts with its stand-ins. */
async function noList(browser, url) {
  console.log('\na list of pictures that never comes');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page } = await quietPage(context, 'no list', /Failed to load resource|manifest|список/i);
  await page.route('**/assets/manifest.json*', () => { /* never answered */ });
  const t0 = Date.now();
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
  const waited = (Date.now() - t0) / 1000;
  const art = await page.evaluate(() => window.__oplot.art());
  check(waited < 15 && art.total === 0, `the lands are shown after ${waited.toFixed(1)} s, with no art at all`);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(800);
  const s = await stateOf(page);
  check(s.screen === 'battle' && s.phase === 'day', 'and the battle starts with stand-ins');
  await page.screenshot({ path: `${SHOTS}/polish-07-no-art.png` });
  await context.close();
}

/** A laptop with a touch screen is a desk until a finger touches it, and a desk again under the mouse. */
async function touchLaptop(browser, url) {
  console.log('\na laptop with a touch screen');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const page = await openPage(context, 'touch laptop');
  const touch = () => page.evaluate(() => document.getElementById('app').classList.contains('is-touch'));
  await load(page, url);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  check(await touch() === coarse, `it starts as its main pointer says (coarse: ${coarse})`);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  await page.touchscreen.tap(700, 300);
  await page.waitForTimeout(150);
  check(await touch(), 'a finger on the glass brings the controls of a touch screen');
  await page.mouse.click(700, 320);
  await page.waitForTimeout(150);
  check(!(await touch()), 'and the mouse takes them away again');
  await context.close();
}

async function phone(browser, url) {
  console.log('\nround the battle, on a phone');
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  const page = await openPage(context, 'polish phone');
  const cdp = await context.newCDPSession(page);
  const fingers = (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 })),
  });
  const shot = shotOf(page);
  await load(page, url);
  await page.waitForTimeout(400);
  await shot('08-phone-lands');
  await page.tap('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(900);
  check(await count(page, 'scout') === 0, 'on a small screen the scouts\' list starts folded');

  // A pinch whose first finger comes down in the joystick's corner is still a pinch.
  const span = async () => (await cellOn(page, 1, 0)).x - (await cellOn(page, 0, 0)).x;
  const wide = await span();
  const before = (await stateOf(page)).king;
  await fingers('touchStart', [{ id: 1, x: 130, y: 300 }]);
  await fingers('touchStart', [{ id: 1, x: 130, y: 300 }, { id: 2, x: 300, y: 230 }]);
  for (let i = 1; i <= 10; i += 1) await fingers('touchMove', [{ id: 1, x: 130 - i * 6, y: 300 + i * 3 }, { id: 2, x: 300 + i * 22, y: 230 - i * 9 }]);
  await fingers('touchEnd', []);
  await page.waitForTimeout(250);
  const narrow = await span();
  const after = (await stateOf(page)).king;
  check(narrow > wide * 1.2, `a pinch that begins in the joystick's corner zooms in: a cell is ${wide.toFixed(1)} -> ${narrow.toFixed(1)} points wide`);
  check(Math.hypot(after.x - before.x, after.y - before.y) < 0.2, 'and the king does not walk off with it');
  await page.tap('[data-testid="to-king"]');
  await page.waitForTimeout(500);

  // «Вся карта»: the whole land without a pinch.
  check(await count(page, 'whole-map') === 1, 'by day a phone has a button for the whole land');
  const near = await span();
  await page.tap('[data-testid="whole-map"]');
  await page.waitForTimeout(700);
  const far = await span();
  check(far < near * 0.8 && await count(page, 'to-king') === 1, `it shows the whole land: a cell is ${near.toFixed(1)} -> ${far.toFixed(1)} points wide, and «К королю» leads back`);
  await shot('09-phone-whole-map');
  await page.tap('[data-testid="to-king"]');

  // The card is as tall as what it says. The camera glides back to the king first: the spot is
  // looked for when it has come to rest, however long a busy machine takes over that.
  for (let i = 0, was = null; i < 80; i += 1) {
    const at = await spotOn(page, 'T1');
    if (was && Math.hypot(at.x - was.x, at.y - was.y) < 0.5 && Math.abs(await span() - near) < 0.5) break;
    was = at;
    await page.waitForTimeout(150);
  }
  await page.touchscreen.tap(...Object.values(await spotOn(page, 'T1')));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  await shot('10-phone-card');
  await page.tap('[data-testid="card-close"]');

  // Held upright, the game waits.
  await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : undefined));
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  check((await stateOf(page)).paused && await page.locator('.rotate').isVisible(), 'held upright, the phone asks to be turned and the battle waits');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  check((await stateOf(page)).paused && await count(page, 'pause') === 1, 'turned back, it is still paused: the player says when to go on');
  await shot('11-phone-pause');
  await context.close();
}

export async function polish(browser, url) {
  await desk(browser, url);
  await broken(browser, url);
  await noList(browser, url);
  await touchLaptop(browser, url);
  await phone(browser, url);
}
