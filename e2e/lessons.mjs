// Plan 28: the lessons of the first battle to its third morning, passed by doing what each of them
// asks — at a desk and on a phone, with a picture of every lesson — and «Пропустить» on the first.
// The terms of the lessons (what happens when nothing is done) are checked without a browser.
import { SEED, SHOTS, check, count, openPage, stateOf, stored } from './lib.mjs';
import { awkward, smallTexts } from './ux.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));
const stepOf = (page) => page.evaluate(() => document.querySelector('[data-testid="tutorial"]')?.dataset.step ?? null);
const waitStep = (page, step, ms = 20_000) => page.waitForFunction((s) => (document.querySelector('[data-testid="tutorial"]')?.dataset.step ?? null) === s, step, { timeout: ms }).then(() => true, () => false);
const meta = async (page) => JSON.parse((await stored(page)).meta ?? '{}');

/** The spot the lesson's mark stands on, read from the picture itself; null when nothing is marked. */
const marked = (page) => page.evaluate(() => {
  const o = window.__oplot, b = o.game.battle;
  const g = b.scene.guide;
  if (!g) return null;
  const c = o.screenOfCell(g.x + g.w / 2, g.y + g.h / 2);
  const id = [...b.world.land.spots.map((s) => s.id), 'castle'].find((k) => { const at = o.screenOfSpot(k); return at && Math.hypot(at.x - c.x, at.y - c.y) < 2; }) ?? null;
  return id ? { id, kind: b.world.land.spots.find((s) => s.id === id)?.kind ?? o.state.buildings[id]?.kind ?? null } : null;
});

/** What the coming night's first gate is, and the pass and the gate of the first night: from the land. */
const nightOf = (page) => page.evaluate(() => {
  const o = window.__oplot, land = o.game.battle.world.land;
  const pass = (night) => { const gate = land.gates.find((g) => (land.nights[night - 1] ?? []).some((w) => w.gateId === g.id)); return { gate: gate?.id ?? null, pass: land.lanes.find((l) => l.gateId === gate?.id)?.wallSpotId ?? null }; };
  return { first: pass(1), coming: pass(o.state.day) };
});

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

/** `lang` 'en': a browser that asks for English. `small`: the smallest phone the game is made for. */
const SMALL = { ...PHONE, viewport: { width: 667, height: 375 }, deviceScaleFactor: 2 };
async function open(browser, url, touch, tag, lang = 'ru', small = false) {
  const context = await browser.newContext({ ...(small ? SMALL : touch ? PHONE : DESK), ...(lang === 'en' ? { locale: 'en-US' } : {}) });
  const page = await openPage(context, `lessons-${tag}`);
  await page.goto(`${url}/?dev=1&seed=${SEED}&tutorial=1`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await page.waitForSelector('[data-testid="lands"]');
  return { context, page };
}

async function pass(browser, url, touch, lang = 'ru', smallest = false) {
  const tag = `${lang === 'en' ? 'en-' : ''}${smallest ? 'small' : touch ? 'phone' : 'desk'}`;
  // The pictures of the lessons in another language are that language's scenario's own.
  const stem = lang === 'en' ? `englishlessons-${smallest ? 'small' : touch ? 'phone' : 'desk'}` : `lessons-${tag}`;
  console.log(`\nthe lessons to the third morning, by doing what they ask (${tag})`);
  const { context, page } = await open(browser, url, touch, tag, lang, smallest);
  const size = page.viewportSize();
  const said = [];
  const small = new Map(), tiny = new Map();
  let n = 0;
  /** A lesson on the screen: its words written down, its picture taken, its texts and buttons measured. */
  const lesson = async (step) => {
    await page.waitForTimeout(350);
    const now = await stepOf(page);
    const text = now ? (await page.locator('[data-testid="tutorial"]').innerText().catch(() => '')).replace(/\s*(Пропустить|Skip)\s*$/, '').replace(/\n/g, ' ') : '';
    if (now === step) said.push({ step, text, gold: (await stateOf(page)).gold });
    n += 1;
    const file = `${stem}-${String(n).padStart(2, '0')}-${step}`;
    await page.screenshot({ path: `${SHOTS}/${file}.png` });
    if (touch) for (const t of await smallTexts(page)) small.set(t, step);
    if (touch) for (const t of (await awkward(page)).small) tiny.set(t, step);
    if (now === step && text.length > 0) {
      const box = await page.locator('[data-testid="tutorial"]').boundingBox();
      const lineH = await page.locator('[data-testid="tutorial"]').evaluate((el) => { const span = el.matches('span') ? el : el.querySelector('span'); const st = getComputedStyle(span); const lh = parseFloat(st.lineHeight) || parseFloat(st.fontSize) * 1.25; return Math.round(span.getBoundingClientRect().height / lh); });
      if (touch) check(lineH <= 2, `«${step}» takes ${lineH} line(s) on the phone, two at most: «${text}» (${text.length} letters)`);
      check(box && box.x >= 0 && box.x + box.width <= size.width + 1, `«${step}» fits the screen`);
    }
    return now === step;
  };
  const tapAt = (at) => (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
  const tapSpot = async (id) => {
    const at = await page.evaluate((s) => window.__oplot.screenOfSpot(s), id);
    await tapAt(at);
  };
  const closeCard = async () => { if (await count(page, 'card') > 0) await press(page, '[data-testid="card-close"]', touch); };
  /** The night is lived through in frames, hurried: the lessons follow what is shown. Returns how long it was at the game's own pace. */
  const throughNight = async () => {
    await page.evaluate(() => {
      window.__nightTicks = 0;
      const o = window.__oplot, b = o.game.battle;
      // The king goes to the nearest enemy and strikes by himself, as a player's king would: by the game's own command.
      const timer = setInterval(() => {
        const st = o.state;
        if (st.phase !== 'night') { clearInterval(timer); if (st.phase === 'day') b.session.dispatch({ type: 'move', x: 0, y: 0 }); return; }
        window.__nightTicks = Math.max(window.__nightTicks, st.tick);
        const k = st.units.find((u) => u.id === 0);
        const foes = st.units.filter((u) => u.side === 'enemy');
        if (!k || foes.length === 0) { b.session.dispatch({ type: 'move', x: 0, y: 0 }); return; }
        const to = foes.reduce((best, u) => (Math.hypot(u.x - k.x, u.y - k.y) < Math.hypot(best.x - k.x, best.y - k.y) ? u : best));
        const d = Math.hypot(to.x - k.x, to.y - k.y);
        b.session.dispatch(d < 0.9 ? { type: 'move', x: 0, y: 0 } : { type: 'move', x: (to.x - k.x) / d, y: (to.y - k.y) / d });
      }, 20);
      window.__oplot.setSpeed(16);
    });
    await page.waitForFunction(() => window.__oplot.state.phase !== 'night', null, { timeout: 240_000 }).catch(async (e) => {
      console.log(`  (the night does not end: ${JSON.stringify(await page.evaluate(() => { const o = window.__oplot, st = o.state, b = o.game.battle; return { tick: st.tick, phase: st.phase, speed: b.speed, paused: b.store.state.paused, help: b.store.state.help, card: b.store.state.card, units: st.units.map((u) => `${u.side}:${u.kind ?? u.type ?? ''}@${u.x.toFixed(1)},${u.y.toFixed(1)} hp${Math.round(u.hp)}`), squads: st.squads, pendingWaves: (st.spawns ?? st.pending ?? []).length }; }))})`);
      throw e;
    });
    await page.evaluate(() => { window.__oplot.setSpeed(1); });
    return page.evaluate(() => window.__nightTicks / 30);
  };

  const t0 = Date.now();
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  await waitStep(page, 'build');

  /* ---- day 1 ---- */
  check(await lesson('build'), 'lesson 1: the tower');
  const tower = await marked(page);
  check(tower?.kind === 'tower', `the mark is on a tower's spot (${tower?.id})`);
  // The lesson is read, not pressed: a press on its words goes through to nothing of its own.
  const plaque = await page.locator('.plaque-lesson').evaluate((el) => getComputedStyle(el).pointerEvents);
  check(plaque === 'none', 'the lesson\'s plaque takes no presses');
  await tapSpot(tower.id);
  await page.waitForSelector('[data-testid="card"]');
  await press(page, '[data-testid="build-arrowtower"]', touch);
  await closeCard();
  check(await waitStep(page, 'king'), 'the tower built: next, the king');
  check(await lesson('king'), 'lesson 2: the king');
  // The king is walked to the marked pass by the game's own command, as the keys or the stick would.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    const timer = setInterval(() => {
      const g = b.scene.guide;
      const step = document.querySelector('[data-testid="tutorial"]')?.dataset.step;
      if (step !== 'king' || !g) { clearInterval(timer); b.session.dispatch({ type: 'move', x: 0, y: 0 }); return; }
      const k = o.state.units.find((u) => u.id === 0);
      const to = { x: g.x + g.w / 2, y: g.y + g.h / 2 };
      const d = Math.hypot(to.x - k.x, to.y - k.y) || 1;
      b.session.dispatch({ type: 'move', x: (to.x - k.x) / d, y: (to.y - k.y) / d });
    }, 100);
  });
  check(await waitStep(page, 'night', 14_000), 'the king at the pass: next, the night');
  check(await lesson('night'), 'lesson 3: the night');
  await startNight(page, touch);
  check(await waitStep(page, 'ability', 12_000), 'after the banner: the king and his rush');
  check(await lesson('ability'), 'lesson 4: the rush');
  if (touch) await page.tap('[data-testid="ability"]'); else await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  check(await stepOf(page) === null, 'the rush used closes the lesson');
  const day1Sec = (Date.now() - t0) / 1000;
  const night1 = await throughNight();

  /* ---- day 2 ---- */
  const d2 = Date.now();
  check(await waitStep(page, 'morning', 8000), 'morning 2: a lesson in the morning\'s plaque');
  check(await lesson('morning'), 'lesson 5: the income');
  check((await meta(page)).settings?.tutorialDone === true, 'the lessons of the first day are marked over on the second morning, as before');
  const gold2 = (await stateOf(page)).gold;
  await press(page, '[data-testid="morning"]', touch);
  check(await waitStep(page, 'scouts', 4000), 'a tap on the morning\'s plaque closes it: next, the scouts');
  check(await lesson('scouts'), 'lesson 6: the scouts');
  check(await page.locator('[data-testid="scout"].is-taught').count() === 1, 'the scouts\' list is unfolded and marked while the lesson speaks of it');
  check(await page.evaluate(() => window.__oplot.game.battle.scene.guide) === null, 'and nothing is marked on the field');
  // No press closes it: a tap on the field beside the lesson changes nothing.
  await tapAt({ x: size.width * 0.5, y: size.height * 0.72 });
  await page.evaluate(() => window.__oplot.game.battle.closeCard());
  await page.waitForTimeout(250);
  check(await stepOf(page) === 'scouts', 'a tap does not close the scouts\' lesson: it goes by its time');
  if (!touch) {
    // A battle taken up again on day 2 goes on with the lessons of day 2.
    await page.reload();
    await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
    await page.evaluate(() => window.__oplot.setQuality('full'));
    await press(page, '[data-testid="continue"]', touch);
    await page.waitForSelector('[data-testid="pause-button"]');
    check(await waitStep(page, 'scouts', 8000), 'after a reload on day 2 the lessons go on with those of day 2');
  }
  check(await waitStep(page, 'barracks', 40_000), 'the scouts\' lesson goes by itself: next, the barracks');
  if (touch) check(await count(page, 'scout') === 0, 'on the phone the scouts\' list, unfolded by the lesson, is folded back after it');
  check(await lesson('barracks'), `lesson 7: the barracks (gold on morning 2: ${gold2})`);
  const where = await nightOf(page);
  const spot = await marked(page);
  check(spot?.kind === 'infantry', `the mark is on a spot of a barracks of infantry (${spot?.id})`);
  await tapSpot(spot.id);
  await page.waitForSelector('[data-testid="card"]');
  await press(page, '[data-testid^="build-"]:not([disabled])', touch);
  await closeCard();
  check(await waitStep(page, 'order', 6000), `the barracks built (${await page.evaluate((id) => window.__oplot.state.buildings[id]?.variantId, spot.id)}): next, the order`);
  check(await lesson('order'), 'lesson 8: the order');
  const passMark = await marked(page);
  check(passMark?.id === where.coming.pass, `the mark is on the pass of the coming night (${passMark?.id}, gate ${where.coming.gate}) — the first night came through ${where.first.gate} by ${where.first.pass}`);
  const orderText = said.at(-1)?.text ?? '';
  check(!/запад|восток|север|юг|\b(west|east|north|south)\b/i.test(orderText), `the order's lesson names no side: «${orderText}»`);
  if (touch) await page.tap('[data-testid="squads"] button'); else await page.keyboard.press('Digit1');
  await page.waitForTimeout(350);
  check(await count(page, 'order-hint') === 1 && await stepOf(page) === null, 'the squad chosen: its own hint stands in the lesson\'s place');
  n += 1;
  await page.screenshot({ path: `${SHOTS}/${stem}-${String(n).padStart(2, '0')}-order-chosen.png` });
  await tapSpot(passMark.id);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__oplot.game.battle.setSelection([]));
  await page.waitForTimeout(300);
  const mode = await page.evaluate(() => Object.values(window.__oplot.state.squads)[0]?.mode);
  check(mode === 'hold' && await stepOf(page) === null, `the squad sent to stand (${mode}): the lesson is closed, and the day says no more`);
  const day2Sec = (Date.now() - d2) / 1000;
  // With the king left idle at the first night's pass the second night is on the edge (lost in some passes of this
  // check, won in others): the king of this check goes at the enemies, and the castle is kept standing by the
  // developer's tool, so that the third morning is always seen.
  await page.evaluate(() => window.__oplot.setInvulnerable(true));
  await startNight(page, touch);
  const night2 = await throughNight();
  const s3 = await stateOf(page);
  check(s3.phase === 'day' && s3.day === 3, `night 2 lived through: ${s3.phase}, day ${s3.day}`);

  /* ---- day 3 ---- */
  const d3 = Date.now();
  check(await waitStep(page, 'losses', 8000), 'morning 3: the fallen, in the morning\'s plaque');
  check(await lesson('losses'), 'lesson 9: the fallen are back');
  const gold3 = s3.gold;
  await press(page, '[data-testid="morning"]', touch);
  check(await waitStep(page, 'upgrade', 4000), `a tap on the plaque: next, the upgrades (gold on morning 3: ${gold3})`);
  check(await lesson('upgrade'), 'lesson 10: the upgrades');
  const up = await marked(page);
  check(up !== null, `the mark is on something that can be raised with the gold there is (${up?.id}, ${up?.kind})`);
  if (up) {
    await tapSpot(up.id);
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(300);
    n += 1;
    await page.screenshot({ path: `${SHOTS}/${stem}-${String(n).padStart(2, '0')}-upgrade-card.png` });
    await press(page, '[data-testid^="upgrade"]:not([disabled])', touch);
    await closeCard();
  }
  check(await waitStep(page, 'end', 6000), 'an upgrade bought: next, the last word');
  check(await lesson('end'), 'lesson 11: the last word');
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial"]') === null, null, { timeout: 12_000 }).catch(() => {});
  check(await stepOf(page) === null, 'the last word goes by itself: the lessons are over');
  const day3Sec = (Date.now() - d3) / 1000;
  check(said.length === 11, `all eleven lessons were said (${said.map((s) => s.step).join(', ')})`);
  console.log(`  the lessons, as they were said (${tag}):`);
  for (const s of said) console.log(`    ${s.step} [${s.text.length}]: «${s.text}»`);
  const days = day1Sec + day2Sec + day3Sec;
  console.log(`  time (${tag}), a check that does not stop to read: day 1 ${day1Sec.toFixed(0)} s, night 1 ${night1.toFixed(0)} s of the game, day 2 ${day2Sec.toFixed(0)} s, night 2 ${night2.toFixed(0)} s of the game, day 3 ${day3Sec.toFixed(0)} s — from «В бой» to the end of the last lesson ${(days + night1 + night2).toFixed(0)} s, of them ${days.toFixed(0)} s by day`);
  if (touch) {
    check(small.size === 0, `no text of the lessons' stops is under 13 points on the phone${small.size ? `: ${[...small].map(([t, at]) => `${t} [${at}]`).join('; ')}` : ''}`);
    check(tiny.size === 0, `nothing to press at the lessons' stops is under 40 points on the phone${tiny.size ? `: ${[...tiny].map(([t, at]) => `${t} [${at}]`).join('; ')}` : ''}`);
  }
  // The battle after the lessons: a reload does not begin them again.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && document.querySelector('[data-testid="continue"]') !== null);
  await press(page, '[data-testid="continue"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(1200);
  check(await stepOf(page) === null, 'a reload on day 3 after the last word does not begin the lessons again');
  await context.close();
}

async function skipped(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\n«Пропустить» on the first lesson (${tag})`);
  const { context, page } = await open(browser, url, touch, `${tag}-skip`);
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  check(await waitStep(page, 'build'), 'the first lesson is shown');
  await press(page, '[data-testid="tutorial-skip"]', touch);
  await page.waitForTimeout(300);
  check(await stepOf(page) === null && (await meta(page)).settings?.tutorialDone === true, '«Пропустить» closes the lessons and is kept');
  check(await page.evaluate(() => window.__oplot.game.battle.scene.guide) === null, 'and the mark on the field is gone');
  // Not one of the eleven comes back: on the second day, on the third, by night. The days are set by the
  // developer's tool, which takes the battle up anew each time, as a reload does.
  const seen = [];
  for (const day of [2, 3]) {
    await page.evaluate((d) => window.__oplot.jumpToDay(d), day);
    await page.waitForTimeout(1500);
    check((await stateOf(page)).day === day, `the battle stands on day ${day}`);
    seen.push(await stepOf(page));
  }
  await page.screenshot({ path: `${SHOTS}/lessons-${tag}-skipped-day-3.png` });
  await startNight(page, touch);
  await page.waitForFunction(() => document.querySelector('[data-testid="night-banner"]') === null, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(800);
  seen.push(await stepOf(page));
  check(seen.every((st) => st === null), `after «Пропустить» nothing more is said: on day 2, on day 3, by night (${seen.map((st) => st ?? '—').join(' ')})`);
  await context.close();
}

export async function lessons(browser, url) {
  await pass(browser, url, false);
  await pass(browser, url, true);
  await skipped(browser, url, true);
}

/** The same lessons in another language: at a desk, on the phone and on the smallest phone. */
export async function lessonsIn(browser, url, lang) {
  await pass(browser, url, false, lang);
  await pass(browser, url, true, lang);
  await pass(browser, url, true, lang, true);
}
