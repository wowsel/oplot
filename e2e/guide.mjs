// Plan 11, as plan 34 left it: one record a land and no levels of difficulty; the lessons of
// the first battle step by step; the banner a night opens with. At a desk and on a phone.
import { SEED, SHOTS, buildWhatCan, check, count, load, openPage, stateOf, stored, toTheEnd } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

/** Enemies of the coming night by the scouts' list on the page: every «N × name» summed. */
const scouted = (page) => page.evaluate(() => {
  let n = 0;
  for (const el of document.querySelectorAll('[data-gate] .scout-foe')) n += Number.parseInt(el.textContent ?? '0', 10) || 0;
  return n;
});

const meta = async (page) => JSON.parse((await stored(page)).meta ?? '{}');
const step = (page) => page.locator('[data-testid="tutorial"]').getAttribute('data-step', { timeout: 3000 }).catch(() => null);
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));
const rect = (page, sel) => page.locator(sel).first().boundingBox().catch(() => null);
const overlaps = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Holds the night's key or button until the night begins. */
async function startNight(page, touch) {
  if (touch) {
    const b = await rect(page, '[data-testid="start-night"]');
    const cdp = await page.context().newCDPSession(page);
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1, radiusX: 8, radiusY: 8, force: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await page.waitForFunction(() => window.__oplot.state.phase === 'night', null, { timeout: 4000 }).catch(() => {});
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => window.__oplot.state.phase === 'night', null, { timeout: 4000 }).catch(() => {});
    await page.keyboard.up('Enter');
  }
}

/* ---------- one record a land ---------- */

/** The game has no levels of difficulty (plan 34): a land has one record, and neither the card, the pause nor the result names a level. */
async function levels(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\none record a land, no levels (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `guide-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/guide-${tag}-${name}.png` });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('oplot.meta', '{"version":2,"records":{"greenford":700},"settings":{}}');
    }
  });
  const levelThings = () => page.evaluate(() => document.querySelectorAll('[data-testid="levels"], [data-testid^="level-"], [data-testid="pause-level"], [data-testid="result-level"], [data-testid="morning-level"]').length);
  await load(page, url);
  check((await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText()).includes('700'), 'the card shows the land\'s record');
  check(await levelThings() === 0, 'no card has a switch of levels');
  await shot('01-lands');
  const vp = page.viewportSize();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth
    && [...document.querySelectorAll('[data-testid="lands"] button')].every((b) => { const r = b.getBoundingClientRect(); return r.bottom <= window.innerHeight + 0.5 && r.right <= window.innerWidth + 0.5; }));
  check(fits, `every button of the lands is on the ${vp.width}x${vp.height} screen`);

  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(600);
  if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
  check(await scouted(page) > 0, 'the scouts count the enemies of the first night');
  check(!Object.hasOwn(JSON.parse((await stored(page)).battle), 'difficulty'), 'the battle is stored without a level');
  await press(page, '[data-testid="pause-button"]', touch);
  await page.waitForSelector('[data-testid="pause"]');
  check(await levelThings() === 0, 'the pause names no level');
  await shot('03-pause');
  await press(page, '[data-testid="pause-to-lands"]', touch);
  await page.waitForSelector('[data-testid="lands"]');
  const offer = await page.locator('[data-testid="continue"]').innerText();
  check(/^Продолжить: день 1$/.test(offer.trim()), `the continue button says the day and no level: «${offer}»`);
  await shot('04-lands-continue');

  // After a reload the stored battle goes on; played to its end, its score is the land's record if it beats it.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
  await press(page, '[data-testid="continue"]', touch);
  await page.waitForTimeout(500);
  await buildWhatCan(page, [['T3', 'arrowtower'], ['T4', 'arrowtower'], ['W1', 'wall'], ['W2', 'wall']]);
  await toTheEnd(page);
  await page.waitForSelector('[data-testid="result"]');
  const total = Number(await page.locator('[data-testid="total-score"]').innerText());
  const records = (await meta(page)).records ?? {};
  check(total > 0 && records.greenford === Math.max(700, total) && Object.keys(records).join() === 'greenford', `the battle's score ${total} against the record of 700: the land's one record is now ${records.greenford}`);
  check(await levelThings() === 0, 'the result names no level');
  check(await count(page, 'score-rule') === 1, 'the result says what a night\'s score is made of');
  await shot('05-result');
  await context.close();
}

/* ---------- the lessons ---------- */

async function lessons(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe lessons of the first battle (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `guide-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/guide-${tag}-${name}.png` });
  await page.goto(`${url}/?dev=1&seed=${SEED}&tutorial=1`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(800);

  check(await step(page) === 'build', 'day 1 opens with the first lesson: build the tower');
  const text = await page.locator('[data-testid="tutorial"]').innerText();
  check(/с запада/.test(text), `it says where the enemies come from: «${text.split('\n')[0]}»`);
  const lesson = await page.locator('[data-testid="tutorial"]').evaluate((el) => getComputedStyle(el).pointerEvents);
  const skip = await page.locator('[data-testid="tutorial-skip"]').evaluate((el) => getComputedStyle(el).pointerEvents);
  check(lesson === 'none' && skip === 'auto', `the lesson lets presses through, all but «Пропустить» (${lesson}, ${skip})`);
  const plaque = await rect(page, '[data-testid="tutorial"]');
  for (const id of ['start-night', 'to-king', 'pause-button', 'scout-toggle']) {
    check(!overlaps(plaque, await rect(page, `[data-testid="${id}"]`)), `the lesson is not over the button ${id}`);
  }
  await shot('10-lesson-build');

  // The tower is built through its card, as the player would. The card hides the lesson.
  const tower = await page.evaluate(() => {
    const o = window.__oplot;
    const towers = o.game.battle.world.land.spots.filter((s) => s.kind === 'tower').map((s) => s.id);
    return towers;
  });
  let built = null;
  for (const id of tower) {
    const at = await page.evaluate((s) => window.__oplot.screenOfSpot(s), id);
    if (!at || at.x < 0 || at.y < 60 || at.x > page.viewportSize().width || at.y > page.viewportSize().height) continue;
    if (id !== 'T3') continue;
    if (touch) await page.touchscreen.tap(at.x, at.y);
    else await page.mouse.click(at.x, at.y);
    await page.waitForSelector('[data-testid="card"]');
    check(await count(page, 'tutorial') === 0, 'an open card hides the lesson');
    await press(page, '[data-testid="build-arrowtower"]', touch);
    built = id;
    break;
  }
  if (!built) await page.evaluate(() => window.__oplot.game.battle.act({ type: 'build', spotId: 'T3', variantId: 'arrowtower' }));
  if (await count(page, 'card') > 0) await press(page, '[data-testid="card-close"]', touch);
  await page.waitForTimeout(300);
  check(await step(page) === 'king', `building the marked tower (${built ?? 'by command'}) closes the lesson; next, the king`);
  await shot('11-lesson-king');

  // A reload on day 1 with something built goes on with the king.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
  await press(page, '[data-testid="continue"]', touch);
  await page.waitForSelector('[data-testid="tutorial"]', { timeout: 10_000 }).catch(() => {});
  check(await step(page) === 'king', 'after a reload the lessons go on with the king, not from the beginning');

  // The king is walked to the pass.
  const target = await page.evaluate(() => {
    const o = window.__oplot;
    const w = o.game.battle.world.land.spots.find((s) => s.id === 'W1');
    return { x: w.x + (w.w ?? 1) / 2, y: w.y + (w.h ?? 1) / 2 };
  });
  // Fourteen seconds of the battle are enough for the walk, however long a busy machine takes over them.
  const t0 = Date.now();
  const tick0 = (await stateOf(page)).tick;
  while (Date.now() - t0 < 90_000 && (await stateOf(page)).tick - tick0 < 420 && await step(page) === 'king') {
    const k = (await stateOf(page)).king;
    const keys = [];
    if (k.x > target.x + 0.3) keys.push('a');
    if (k.y > target.y + 0.3) keys.push('w');
    if (k.y < target.y - 0.3) keys.push('s');
    for (const key of keys) await page.keyboard.down(key);
    await page.waitForTimeout(250);
    for (const key of keys) await page.keyboard.up(key);
  }
  const k = (await stateOf(page)).king;
  check(await step(page) === 'night', `the king at the pass (${k.x.toFixed(1)}, ${k.y.toFixed(1)}) closes the lesson; next, the night`);
  const nightText = await page.locator('[data-testid="tutorial"]').innerText();
  check(touch ? /кнопку/.test(nightText) : /Enter/.test(nightText), `the night lesson names ${touch ? 'the button' : 'Enter'}: «${nightText.split('\n')[0]}»`);
  await shot('12-lesson-night');

  await startNight(page, touch);
  await page.waitForTimeout(500);
  check(await count(page, 'night-banner') === 1, 'the night opens with its banner');
  check(await count(page, 'tutorial') === 0, 'and the night lesson waits for the banner to go');
  const banner = (await page.locator('[data-testid="night-banner"]').innerText()).replace(/\n/g, ' / ');
  const told1 = await bannerTells(page, banner);
  check(/Ночь 1/.test(banner) && told1.ok, `the banner names every gate of the night as the scouts did, or its side (${told1.gates.join(', ')}): «${banner}»`);
  await shot('13-night-1-banner');
  await page.waitForFunction(() => document.querySelector('[data-testid="night-banner"]') === null, null, { timeout: 5000 });
  await page.waitForSelector('[data-testid="tutorial"][data-step="ability"]', { timeout: 10_000 }).catch(() => {});
  check(await step(page) === 'ability', 'after the banner: the king and «Натиск»');
  await shot('14-lesson-ability');
  if (touch) await page.tap('[data-testid="ability"]');
  else await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  check(await count(page, 'tutorial') === 0, '«Натиск» used closes the lesson');

  // The night goes by fast, but in frames: the lessons follow what is shown, not a fast-forward.
  await page.evaluate(() => { window.__oplot.setSpeed(16); });
  await page.waitForFunction(() => window.__oplot.state.phase !== 'night', null, { timeout: 60_000 });
  await page.evaluate(() => { window.__oplot.setSpeed(1); });
  await page.waitForTimeout(400);
  const s = await stateOf(page);
  check(s.phase === 'day' && s.day === 2, `night 1 survived: day ${s.day}`);
  check(await step(page) === 'morning', 'the morning plaque carries a lesson');
  check((await meta(page)).settings?.tutorialDone === true, 'the lessons are marked over on day 2');
  await shot('15-lesson-morning');
  await press(page, '[data-testid="morning"]', touch);
  await page.waitForTimeout(300);
  check(await step(page) === 'scouts', 'a tap on the morning plaque closes it; the lessons of the second day go on (their own check: «lessons»)');

  // A second battle has no lessons.
  await press(page, '[data-testid="pause-button"]', touch);
  await press(page, '[data-testid="pause-to-lands"]', touch);
  await press(page, '[data-testid="new-battle"]', touch);
  await page.waitForTimeout(600);
  check(await count(page, 'tutorial') === 0, 'a second battle has no lessons');
  await context.close();

  // «Пропустить» ends them for good.
  const again = await browser.newContext(touch ? PHONE : DESK);
  const p2 = await openPage(again, `guide-${tag}`);
  await p2.goto(`${url}/?dev=1&seed=${SEED}&tutorial=1`);
  await p2.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
  await press(p2, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await p2.waitForTimeout(500);
  check(await step(p2) === 'build', 'a fresh player gets the lessons');
  await press(p2, '[data-testid="tutorial-skip"]', touch);
  await p2.waitForTimeout(200);
  check(await count(p2, 'tutorial') === 0 && (await meta(p2)).settings?.tutorialDone === true, '«Пропустить» ends them and is kept');
  await p2.reload();
  await p2.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="lands"]') !== null);
  await press(p2, '[data-testid="continue"]', touch);
  await p2.waitForTimeout(500);
  check(await count(p2, 'tutorial') === 0, 'and they do not come back after a reload');
  // The developer's pages give none unless asked.
  await again.close();
  const plain = await browser.newContext(touch ? PHONE : DESK);
  const p3 = await openPage(plain, `guide-${tag}`);
  await load(p3, url);
  await press(p3, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await p3.waitForTimeout(500);
  check(await count(p3, 'tutorial') === 0, 'a page of the developer\'s gives no lessons unless asked to');
  await plain.close();
}

/* ---------- the banner of night 9 ---------- */

/** Whether a banner's words name every gate the night's enemies come through: by its own name, or by its side. */
async function bannerTells(page, words) {
  return page.evaluate((text) => {
    const b = window.__oplot.game.battle;
    const ids = [...new Set(b.surges.flatMap((s) => s.gates.map((g) => g.gateId)))];
    const faces = ids.map((id) => b.gates.find((f) => f.gateId === id));
    const low = text.toLowerCase();
    return { ok: ids.length > 0 && faces.every((f) => f && (low.includes(f.name.toLowerCase()) || low.includes(f.from.toLowerCase()))), gates: faces.map((f) => (f ? f.name : '?')) };
  }, words);
}

async function lateBanner(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe banner of night 9 (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `guide-${tag}`);
  await load(page, url);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__oplot.jumpToDay(9));
  await page.waitForTimeout(300);
  await startNight(page, touch);
  await page.waitForSelector('[data-testid="night-banner"]');
  await page.waitForTimeout(450);
  const title = await page.locator('[data-testid="night-banner-title"]').innerText();
  const line = await page.locator('[data-testid="night-banner-line"]').innerText();
  const told9 = await bannerTells(page, line);
  check(title === 'Ночь 9' && told9.ok && told9.gates.length >= 2, `night 9: «${title}» / «${line}» (${told9.gates.join(', ')})`);
  const box = await page.locator('[data-testid="night-banner-line"]').evaluate((el) => ({
    fits: el.scrollWidth <= el.clientWidth + 1, h: el.getBoundingClientRect().height, lh: Number.parseFloat(getComputedStyle(el).lineHeight),
  }));
  // Night 9 names four kinds from one side and three from another: on a phone that is two lines, never more, and nothing is cut off.
  check(!touch || (box.fits && box.h < box.lh * 2.6), `on a phone the line is whole, in two lines at most (${Math.round(box.h)} points high, a line is ${Math.round(box.lh)})`);
  const pe = await page.locator('[data-testid="night-banner"]').evaluate((el) => getComputedStyle(el).pointerEvents);
  // The banner stays two and a half seconds of the clock; a busy machine may make few steps in them.
  const shownNow = await count(page, 'night-banner') === 1;
  const early = await stateOf(page);
  await page.waitForFunction((t) => window.__oplot.state.tick > t, early.tick, { timeout: 10_000 }).catch(() => {});
  const later = await stateOf(page);
  check(pe === 'none' && !later.paused && later.tick > early.tick && shownNow, `the banner takes no presses and does not stop the battle (${pe}, paused ${later.paused}, tick ${early.tick} → ${later.tick})`);
  const b = await rect(page, '[data-testid="night-banner"]');
  for (const id of ['ability', 'fast', 'pause-button']) {
    check(!overlaps(b, await rect(page, `[data-testid="${id}"]`)), `the banner is not over the button ${id}`);
  }
  await page.screenshot({ path: `${SHOTS}/guide-${tag}-20-night-9-banner.png` });
  // The last night is called so.
  await page.evaluate(() => window.__oplot.game.battle.restart());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__oplot.jumpToDay(10));
  await page.waitForTimeout(300);
  const ten = await stateOf(page);
  check(ten.phase === 'day' && ten.day === 10, `day 10 by the developer's tools (${ten.phase} ${ten.day})`);
  await startNight(page, touch);
  await page.waitForSelector('[data-testid="night-banner"]');
  await page.waitForTimeout(450);
  check(await page.locator('[data-testid="night-banner-title"]').innerText() === 'Последняя ночь', 'night 10 is «Последняя ночь»');
  await page.screenshot({ path: `${SHOTS}/guide-${tag}-21-last-night-banner.png` });
  await context.close();
}

export async function guide(browser, url) {
  for (const touch of [false, true]) {
    await levels(browser, url, touch);
    await lessons(browser, url, touch);
    await lateBanner(browser, url, touch);
  }
}
