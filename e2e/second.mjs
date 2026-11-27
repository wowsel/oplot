// Plan 12, and plan 25 after it: the lands beyond the first. The lands screen with a card for each of
// the three, a battle on «Каменный перевал» by day and by night, each land whole in sight, a battle
// played by the bot to night 2, the scene set anew between the lands without growing, and the
// player's own page, where a land beyond the first waits for a victory (the three cards themselves,
// closed and opened, are looked at in `lands3`).
import { SHOTS, check, count, load, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const card = (land, id) => `[data-testid="land-${land}"] [data-testid="${id}"]`;
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));

/** Holds the night's key, or the button with a finger, until the night begins. */
async function startNight(page, touch) {
  if (touch) {
    const b = await page.locator('[data-testid="start-night"]').boundingBox();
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

/** The scouts' list in the page: enemies of the coming night. */
const scouted = (page) => page.evaluate(() => {
  let n = 0;
  for (const el of document.querySelectorAll('[data-gate] .scout-foe')) n += Number.parseInt(el.textContent ?? '0', 10) || 0;
  return n;
});

async function toLands(page, touch) {
  await press(page, '[data-testid="pause-button"]', touch);
  await page.waitForSelector('[data-testid="pause"]');
  await press(page, '[data-testid="pause-to-lands"]', touch);
  await page.waitForSelector('[data-testid="lands"]');
}

async function lands(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe second land (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `second-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/second-${tag}-${name}.png` });
  await load(page, url);

  const names = await page.locator('.land h2').allInnerTexts();
  check(names.join() === 'Зелёный брод,Каменный перевал,Змеиная тропа', `the lands screen has a card for each land, in order: ${names.join(', ')}`);
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth
    && [...document.querySelectorAll('[data-testid="lands"] button')].every((b) => { const r = b.getBoundingClientRect(); return r.bottom <= window.innerHeight + 0.5 && r.right <= window.innerWidth + 0.5 && r.top >= 0; }));
  check(fits, 'every button of the lands is on the screen');
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="lands"]')).getPropertyValue('--ground'));
  check(/ground\.(webp|jpg|png)/.test(bg) && !/stonepass/.test(bg), `the lands screen lies on the first land's ground (${bg.trim().slice(5, 40)})`);
  const pic = await page.evaluate(() => [...document.querySelectorAll('[data-testid="land-card-pic"]')].map((i) => ({ src: new URL(i.src).pathname, ok: i.complete && i.naturalWidth > 0 })));
  check(pic.length === 3 && pic.every((p) => p.ok) && /cards\/greenford\.webp$/.test(pic[0].src) && /cards\/stonepass\.webp$/.test(pic[1].src) && /cards\/serpentine\.webp$/.test(pic[2].src), `each card shows its own land (${pic.map((p) => p.src).join(', ')})`);
  await shot('01-lands-three');

  // A battle on the second land, by day.
  await press(page, card('stonepass', 'play'), touch);
  await page.waitForTimeout(900);
  let s = await page.evaluate(() => ({ land: window.__oplot.state.landId, w: window.__oplot.game.battle.world.land.width, own: window.__oplot.game.battle.world.content.lands.stonepass.width }));
  check(s.land === 'stonepass' && s.w === s.own, `«В бой» on its card starts a battle on «Каменный перевал» (${s.land}, ${s.w} cells across)`);
  await page.waitForFunction(() => window.__oplot.art().ground !== null, null, { timeout: 15_000 }).catch(() => {});
  const ground = (await page.evaluate(() => window.__oplot.art())).ground;
  check(/ground\.stonepass\.(webp|jpg|png)/.test(ground ?? ''), `the field lies on the land's painted ground: ${ground}`);
  check(await count(page, 'tutorial') === 0, 'no lessons on the second land');
  if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
  check(await scouted(page) > 0, `the scouts name the first night's enemies (${await scouted(page)})`);
  await page.waitForTimeout(400);
  await shot('02-stonepass-day-1');

  // The whole land: every spot and the castle in sight, clear of the top row.
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1500);
  const vp = page.viewportSize();
  const out = await page.evaluate(([w, h]) => {
    const o = window.__oplot;
    return [...o.game.battle.world.land.spots.map((x) => x.id), 'castle']
      .map((id) => ({ id, ...o.screenOfSpot(id) })).filter((p) => p.x < 4 || p.x > w - 4 || p.y < 44 || p.y > h - 4).map((p) => p.id);
  }, [vp.width, vp.height]);
  check(out.length === 0, `the whole land is in sight: every spot on the screen${out.length ? `; not: ${out.join(', ')}` : ''}`);
  await shot('03-stonepass-whole-land');

  // By night.
  await page.evaluate(() => window.__oplot.game.battle.toKing());
  await startNight(page, touch);
  check((await stateOf(page)).phase === 'night', 'the night begins on the second land');
  await page.waitForTimeout(3200);
  await page.evaluate(() => window.__oplot.runUntil((st) => st.units.filter((u) => u.side === 'enemy').length >= 3 || st.phase !== 'night', 2000));
  await page.waitForTimeout(600);
  await shot('04-stonepass-night-1');

  // «Ещё раз» and the pause keep to the land; the lands offer to continue it on its own card only.
  await page.evaluate(() => window.__oplot.game.battle.restart());
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__oplot.state.landId) === 'stonepass', '«Ещё раз» stays on the land of the battle');
  await toLands(page, touch);
  check(await page.locator(card('stonepass', 'continue')).count() === 1 && await page.locator(card('greenford', 'continue')).count() === 0 && await page.locator(card('serpentine', 'continue')).count() === 0,
    '«Продолжить» is on the saved battle\'s card only');
  // A wide card names the land of the saved battle; a narrow one says it shorter (the land is the card with «Продолжить»).
  const note = await page.locator(card('greenford', 'replaces')).textContent().catch(() => '');
  check(/Каменный перевал/.test(note) && /будет заменён/.test(note), `the other card says the saved battle will be replaced: «${note}»`);
  await shot('05-lands-saved-on-second');
  // A reload sets the scene up on the saved battle's land and continues it there.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
  check(await page.evaluate(() => window.__oplot.game.battle.scene.world.land.id) === 'stonepass', 'after a reload the scene is set up on the saved battle\'s land');
  await press(page, card('stonepass', 'continue'), touch);
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__oplot.state.landId) === 'stonepass', 'and the battle goes on there');
  await context.close();
}

/** Between the lands three times over: the scene holds as many things as before. */
async function noLeaks(browser, url) {
  console.log('\nbetween the lands, three times');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'second-leaks');
  await load(page, url);
  const enter = async (land) => {
    if (await page.locator(card(land, 'play')).count() > 0) await page.click(card(land, 'play'));
    else await page.click(card(land, 'new-battle'));
    await page.waitForTimeout(700);
    // A little of the battle, drawn: figures, badges and the air are made.
    await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'night' && st.tick > 300, 4000));
    await page.waitForTimeout(500);
    return page.evaluate(() => window.__oplot.game.battle.scene.sceneSize());
  };
  const first = await enter('greenford');
  const firstKinds = await page.evaluate(() => window.__oplot.game.battle.scene.scene.children.list.reduce((m, o) => { m[o.type] = (m[o.type] ?? 0) + 1; return m; }, {}));
  console.log(`  (the scene at first: ${JSON.stringify(firstKinds)})`);
  const sizes = [];
  for (let i = 0; i < 3; i += 1) {
    await toLands(page, false);
    sizes.push(await enter('stonepass'));
    await toLands(page, false);
    sizes.push(await enter('greenford'));
  }
  // And through the third land, twice: the land of the march holds as much each time, and leaves nothing behind it.
  const third = [];
  for (let i = 0; i < 2; i += 1) {
    await toLands(page, false);
    third.push(await enter('serpentine'));
    await toLands(page, false);
    third.push(await enter('greenford'));
  }
  await page.waitForFunction(() => window.__oplot.art().ground !== null, null, { timeout: 10_000 }).catch(() => {});
  const back = await page.evaluate(() => ({ ground: window.__oplot.art().ground, kinds: window.__oplot.game.battle.scene.scene.children.list.reduce((m, o) => { m[o.type] = (m[o.type] ?? 0) + 1; return m; }, {}) }));
  check(/^ground\.(webp|jpg|png)$/.test(back.ground ?? ''), `back on the first land its own ground is down again (${back.ground}); the scene: ${JSON.stringify(back.kinds)}`);
  await page.screenshot({ path: `${SHOTS}/second-desk-07-back-on-first-land.png` });
  // The pools of pictures grow to what the larger land needs, once; after that each land holds the same each time.
  const steady = (a, b) => Math.abs(a - b) <= 3;
  check(steady(sizes[0], sizes[2]) && steady(sizes[2], sizes[4]) && steady(sizes[1], sizes[3]) && steady(sizes[3], sizes[5]),
    `the scene does not grow: ${first} things on the first land at first, then ${sizes.join(' → ')} going between the lands three times`);
  check(sizes[5] <= Math.max(first, sizes[0]) + 3, 'back on the first land it holds no more than the larger land needed');
  check(steady(third[0], third[2]) && steady(third[1], third[3]) && third[3] <= Math.max(first, sizes[0], third[0]) + 3,
    `nor through the third land: ${third.join(' → ')} going to «Змеиная тропа» and back twice`);
  await context.close();
}

/** A battle on the second land played by the bot to night 2. */
async function botPlays(browser, url) {
  console.log('\nthe bot on «Каменный перевал», to night 2');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'second-bot');
  await load(page, url);
  await page.click(card('stonepass', 'play'));
  await page.waitForTimeout(600);
  const steps = await page.evaluate(() => window.__oplot.playBot('sensible', (st) => st.phase === 'night' && st.day === 2 && st.tick > 600));
  const s = await stateOf(page);
  check(s.phase === 'night' && s.day === 2, `the bot plays night 1 and on into night 2 (${steps} steps; ${s.buildings.length - 1} buildings, castle standing)`);
  check(s.scores.length === 1 && s.scores[0] > 0, `night 1 is scored: ${s.scores[0]}`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/second-desk-06-bot-night-2.png` });
  await context.close();
}

/** Each land seen whole, by day and by night: outside each land nothing of it runs on. */
async function wholeLands(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe three lands whole, day and night (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `second-whole-${tag}`);
  await load(page, url);
  for (const [at, land] of ['greenford', 'stonepass', 'serpentine'].entries()) {
    if (await page.locator(card(land, 'play')).count() > 0) await press(page, card(land, 'play'), touch);
    else await press(page, card(land, 'new-battle'), touch);
    await page.waitForTimeout(600);
    await page.waitForFunction(() => window.__oplot.art().ground !== null, null, { timeout: 15_000 }).catch(() => {});
    const look = () => page.evaluate(() => { window.__oplot.game.battle.scene.camera.overview(); });
    await look();
    await page.waitForTimeout(1500);
    const outside = await page.evaluate(() => {
      const o = window.__oplot;
      const land = o.game.battle.world.land;
      const a = o.screenOfCell(0, 0), b = o.screenOfCell(land.width, land.height);
      return { left: a.x, top: a.y, right: innerWidth - b.x, bottom: innerHeight - b.y };
    });
    console.log(`  (${land}: outside the land on the screen, points: ${JSON.stringify(Object.fromEntries(Object.entries(outside).map(([k, v]) => [k, Math.round(v)])))})`);
    await page.screenshot({ path: `${SHOTS}/second-${tag}-1${at * 2}-${land}-whole-day.png` });
    await startNight(page, touch);
    await page.waitForTimeout(3000);
    await look();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/second-${tag}-1${at * 2 + 1}-${land}-whole-night.png` });
    check((await stateOf(page)).phase === 'night', `${land} seen whole by day and by night`);
    await toLands(page, touch);
  }
  await context.close();
}

/** The player's own page, without the developer's tools: only the first land is open, the others wait for a victory on it. */
async function soon(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe player's page: the lands beyond the first wait for a victory (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `soon-${tag}`);
  // The painted ground of the battle is megabytes and comes when it comes: here it is held back for
  // ten seconds, and the cards must have their pictures all the same.
  await page.route('**/assets/ground*', async (r) => { await new Promise((ok) => setTimeout(ok, 10_000)); await r.continue().catch(() => {}); });
  await page.goto(`${url}/`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
  const pics = await page.evaluate(async () => {
    const t0 = performance.now();
    const all = () => [...document.querySelectorAll('[data-testid="land-card-pic"]')];
    while (performance.now() - t0 < 5000 && !(all().length === 3 && all().every((i) => i.complete && i.naturalWidth > 0))) await new Promise((r) => setTimeout(r, 50));
    return { ms: Math.round(performance.now() - t0), sizes: all().map((i) => `${i.naturalWidth}x${i.naturalHeight}`), shown: all().map((i) => { const r = i.getBoundingClientRect(); return r.width > 60 && r.height > 40; }), drawn: document.querySelectorAll('.land-castle').length };
  });
  check(pics.sizes.length === 3 && pics.sizes.every((s) => !s.startsWith('0x')) && pics.shown.every(Boolean) && pics.drawn === 0,
    `each land's card has its picture, loaded while the battle's ground is still on its way: ${pics.sizes.join(', ')} after ${pics.ms} ms`);
  await page.waitForTimeout(3000);
  const seen = await page.evaluate(() => {
    const q = (land, id) => document.querySelectorAll(`[data-testid="land-${land}"] [data-testid="${id}"]`).length;
    const cards = [...document.querySelectorAll('section[data-testid^="land-"]')];
    return {
      cards: cards.length,
      firstPlay: q('greenford', 'play'), firstSoon: q('greenford', 'soon'),
      secondPlay: q('stonepass', 'play') + q('stonepass', 'continue') + q('stonepass', 'new-battle'), secondSoon: q('stonepass', 'soon'),
      word: document.querySelector('[data-testid="land-stonepass"] [data-testid="soon"]')?.textContent ?? '',
      buttons: document.querySelectorAll('[data-testid="land-stonepass"] button').length,
      thirdSoon: q('serpentine', 'soon'), thirdPlay: q('serpentine', 'play') + q('serpentine', 'continue') + q('serpentine', 'new-battle'),
      fits: cards.every((c) => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; }),
    };
  });
  check(seen.cards === 3 && seen.firstPlay === 1 && seen.firstSoon === 0, 'the first land is open: «В бой»');
  check(seen.secondSoon === 1 && seen.secondPlay === 0 && seen.buttons === 0 && seen.word !== 'Скоро' && /Зелёный брод/.test(seen.word) && seen.thirdSoon === 1 && seen.thirdPlay === 0,
    `the second land and the third are closed, with no way into battle, and say what opens them: «${seen.word}»`);
  check(seen.fits, 'the three cards fit the screen');
  // A picture that is not there: the land is drawn in a few strokes instead, and nothing is said of it as a fault.
  {
    const bare = await context.newPage();
    await bare.route('**/cards/*', (r) => r.fulfill({ status: 404, body: 'not found' }));
    await bare.goto(`${url}/`);
    await bare.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
    await bare.waitForFunction(() => document.querySelectorAll('.land-castle').length === 3, null, { timeout: 8000 }).catch(() => {});
    check(await bare.evaluate(() => document.querySelectorAll('.land-castle').length === 3 && document.querySelectorAll('[data-testid="land-card-pic"]').length === 0), 'without its picture a card shows the land drawn in a few strokes');
    await bare.close();
  }
  check(await count(page, 'levels') === 0 && await count(page, 'level-hard') === 0, 'there is one level, and no switch for it');
  await page.screenshot({ path: `${SHOTS}/second-${tag}-0-closed.png` });
  // A hard level chosen on an earlier visit reads as the normal one: the battle begun is not named by its level.
  await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('oplot.meta') ?? 'null') ?? { version: 2, records: {}, settings: {} };
    meta.settings.difficulty = 'hard';
    localStorage.setItem('oplot.meta', JSON.stringify(meta));
  });
  await page.reload();
  await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
  await page.waitForTimeout(2000);
  await press(page, card('greenford', 'play'), touch);
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 20_000 });
  await page.waitForTimeout(800);
  const battleKept = await page.evaluate(() => JSON.parse(localStorage.getItem('oplot.battle') ?? 'null')?.difficulty ?? null);
  await press(page, '[data-testid="pause-button"]', touch);
  await page.waitForSelector('[data-testid="pause"]');
  check(await count(page, 'pause-level') === 0 && battleKept === null, `a battle on the player's page is stored without a level (${battleKept}), and the pause names none`);
  // A real night takes its minute: once is enough, at the desk — the plaque is the same on a phone.
  if (!touch) {
    // The first night to its morning, at the game's own pace (the player's page has no developer's
    // tools): the night's button is held, the night waited out, and the plaque of the morning read.
    await press(page, '[data-testid="resume"]', touch);
    await page.waitForSelector('[data-testid="pause"]', { state: 'detached' });
    const button = await page.locator('[data-testid="start-night"]').boundingBox();
    const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...at, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
      await page.waitForSelector('[data-testid="start-night"]', { state: 'detached', timeout: 8000 }).catch(() => {});
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.waitForSelector('[data-testid="start-night"]', { state: 'detached', timeout: 8000 }).catch(() => {});
      await page.mouse.up();
    }
    // The night twice as fast, as a player in a hurry would have it.
    if (await count(page, 'fast') === 1) await press(page, '[data-testid="fast"]', touch);
    const plaque = await page.evaluate(async (names) => {
      const t0 = performance.now();
      while (performance.now() - t0 < 240_000) {
        const el = document.querySelector('[data-testid="morning"]');
        if (el) return { text: el.innerText.replace(/\s+/g, ' '), level: document.querySelectorAll('[data-testid="morning-level"]').length, named: names.some((n) => el.innerText.includes(n)) };
        if (document.querySelector('[data-testid="result"]')) return { text: 'the battle ended', level: -1, named: false };
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    }, ['Обычная', 'Тяжёлая']);
    check(plaque !== null && plaque.level === 0 && !plaque.named && /Ночь 1/.test(plaque.text), `the plaque of the morning does not name the level: «${plaque?.text}»`);
  }
  await context.close();
}

export async function second(browser, url) {
  await soon(browser, url, false);
  await soon(browser, url, true);
  await wholeLands(browser, url, false);
  await wholeLands(browser, url, true);
  if (process.env.WHOLE_ONLY) return;
  if (!process.env.LEAKS_ONLY) {
    await lands(browser, url, false);
    await lands(browser, url, true);
  }
  await noLeaks(browser, url);
  await botPlays(browser, url);
}

