// The ladder of lands (plan 34): the game has one difficulty a land and no levels. A land opens with
// a victory on the one before it — any victory, mutations or none; the result of that victory says
// which land it opened; a card says its land's place in the ladder and what opens it. What a player
// of the game with levels has in his browser is read as it should be: every land he had open stays
// open, his records of the first level are the lands' records, those of the levels above lie where
// they lay, and a battle saved on one of those levels is removed with a word about it.
import { SHOTS, check, count, load, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const card = (land, id) => `[data-testid="land-${land}"] [data-testid="${id}"]`;
const meta = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('oplot.meta') ?? '{}'));
/** Anything of the game with levels that may still be on a page. */
const LEVEL_THINGS = ['levels', 'level-normal', 'level-hard', 'level-nightmare', 'level-cycle', 'level-note', 'pause-level', 'result-level', 'morning-level', 'level-opened'];
const levelThings = async (page) => { let n = 0; for (const id of LEVEL_THINGS) n += await count(page, id); return n; };

const seenLands = (page) => page.evaluate(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'; };
  return [...document.querySelectorAll('section.land')].map((el) => {
    const r = el.getBoundingClientRect();
    const inside = [...el.querySelectorAll('h2, p, button')].filter(shown);
    const step = el.querySelector('[data-testid="land-step"]'), soon = el.querySelector('[data-testid="soon"]');
    return {
      id: el.dataset.testid.slice(5),
      name: el.querySelector('h2').textContent.trim(),
      open: el.querySelectorAll('[data-testid="play"], [data-testid="continue"], [data-testid="new-battle"]').length > 0,
      step: step && shown(step) ? step.textContent.trim() : '',
      stepSize: step && shown(step) ? Number.parseFloat(getComputedStyle(step).fontSize) : 0,
      note: soon ? soon.textContent.trim() : '',
      lockedBy: soon?.getAttribute('data-locked-by') ?? null,
      record: el.querySelector('[data-testid="record"]')?.textContent.trim() ?? '',
      go: el.querySelector('[data-testid="continue"]')?.textContent.trim() ?? '',
      whole: r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && inside.every((e) => { const q = e.getBoundingClientRect(); return q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && q.top >= r.top - 0.5 && q.bottom <= r.bottom + 0.5; }),
      cut: inside.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 24)),
    };
  });
});

/** A battle on the land played to its end by the bot, the castle kept on its feet by hand: a victory that is not the developer's. */
const win = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const bot = o.bot('sensible');
  for (let day = 1; day <= 10 && o.state.phase === 'day'; day += 1) {
    o.state.gold += 40;
    bot.buy();
    o.runUntil((st) => { st.buildings.castle.hp = Math.max(st.buildings.castle.hp, 200); for (const u of st.units) if (u.side === 'enemy' && u.hp > 0 && st.tick % 900 === 899) u.hp = 0; return st.phase !== 'night' && st.day !== day; });
  }
  return { phase: o.state.phase, dev: o.game.battle.devBattle };
});

/** A new player climbs the ladder: on a developer's page that earns its lands (`earn=1`). */
async function climb(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\na new player climbs the ladder of lands (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `ladder-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/ladder-${tag}-${name}.png` });
  await load(page, url, 'full', '&earn=1');
  await page.waitForTimeout(800);
  let s = await seenLands(page);
  const order = s.map((l) => l.id);
  check(s.length >= 3 && s.map((l) => l.open).join() === s.map((_, i) => i === 0).join(), `the first land is open, every other closed: ${s.map((l) => `${l.id} ${l.open ? 'open' : 'closed'}`).join(', ')}`);
  // A phone's card has no line to spare for it: there the order of the cards and the closed lands' own words say it.
  if (touch) check(s.every((l) => l.step === ''), 'on a phone the cards keep to their order and say no number of it');
  else check(s.every((l, i) => l.step === `Земля ${i + 1} из ${s.length}` && l.stepSize >= 13), `each card says its place in the ladder: ${s.map((l) => `«${l.step}»`).join(', ')}`);
  check(s.slice(1).every((l, i) => l.lockedBy === order[i] && l.note.includes(s[i].name) && /^Победите/.test(l.note)), `a closed land names the one before it: ${s.slice(1).map((l) => `«${l.note}»`).join('; ')}`);
  check(s.every((l) => l.whole && l.cut.length === 0), `every card is whole on the screen, no word cut${s.flatMap((l) => l.cut).join('; ')}`);
  check(await levelThings(page) === 0, 'there is no switch of levels and no word of a level on the first screen');
  await shot('01-new-player');

  // On a phone the first step is enough; on a desk the whole ladder is climbed.
  const steps = touch ? 1 : order.length;
  for (let i = 0; i < steps; i += 1) {
    const land = order[i], next = order[i + 1] ?? null;
    await press(card(land, 'play'));
    await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
    await page.waitForTimeout(500);
    if (i === 0) {
      await press('[data-testid="pause-button"]');
      await page.waitForSelector('[data-testid="pause"]');
      check(await levelThings(page) === 0, 'the pause names no level');
      await press('[data-testid="resume"]');
      await page.waitForSelector('[data-testid="pause"]', { state: 'detached' });
    }
    const end = await win(page);
    await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
    await page.waitForTimeout(500);
    const res = await page.evaluate(() => { const e = document.querySelector('[data-testid="land-opened"]'); const r = document.querySelector('[data-testid="result"] .panel, [data-testid="result"] section')?.getBoundingClientRect(); const q = e?.getBoundingClientRect(); return { text: e?.textContent.trim() ?? '', land: e?.dataset.land ?? null, size: e ? Number.parseFloat(getComputedStyle(e).fontSize) : 0, inside: !e || !r || (q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && q.bottom <= innerHeight + 0.5) }; });
    check(end.phase === 'won' && !end.dev, `${land} is won, and the battle is not the developer's`);
    if (next) check(res.land === next && res.text.includes(s[i + 1].name) && res.size >= 13 && res.inside, `the result says which land the victory opened: «${res.text}»`);
    else check(res.text === '', 'the victory on the last land opens nothing and says nothing of it');
    check(await levelThings(page) === 0, 'the result names no level and opens none');
    if (i === 0) await shot('02-result-opens');
    const m = await meta(page);
    check(m.won?.[land] === true && JSON.stringify(m.opened) === '{}' && m.version === 2, `the victory is written down, the marker of what was open before the ladder is empty: won ${JSON.stringify(m.won)}, opened ${JSON.stringify(m.opened)}`);
    await press('[data-testid="to-lands"]');
    await page.waitForSelector('[data-testid="lands"]');
    await page.waitForTimeout(500);
    const now = await seenLands(page);
    check(now.map((l) => l.open).join() === now.map((_, k) => k <= i + 1).join(), `after it: ${now.map((l) => `${l.id} ${l.open ? 'open' : 'closed'}`).join(', ')}`);
    if (i === 0) {
      await shot('03-second-open');
      // Won again, the first land opens nothing new and says nothing.
      if (!touch) {
        await press(card(land, 'play'));
        await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
        await page.waitForTimeout(400);
        await win(page);
        await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
        check(await count(page, 'land-opened') === 0, 'won again, the land opens nothing new and the result says nothing of it');
        await press('[data-testid="to-lands"]');
        await page.waitForSelector('[data-testid="lands"]');
        await page.waitForTimeout(400);
      }
    }
  }
  await context.close();
}

/** The player of the game with levels: what his browser keeps, read by the game without them. */
async function old(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe player of the game with levels comes back (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `ladder-old-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/ladder-${tag}-${name}.png` });
  const open = async () => { await page.goto(`${url}/`); await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 }); await page.waitForTimeout(1200); };
  await open();
  const OLD = {
    version: 2,
    records: { greenford: 4100, 'greenford:hard': 9640, 'greenford:nightmare': 1500, 'stonepass:hard': 2200 },
    recordPerks: { 'greenford:hard': ['training'] },
    won: { greenford: true, 'greenford:hard': true },
    settings: { tutorialDone: true, 'difficulty:greenford': 'hard', 'difficulty:stonepass': 'nightmare' },
  };
  await page.evaluate((m) => localStorage.setItem('oplot.meta', JSON.stringify(m)), OLD);
  await open();
  let s = await seenLands(page);
  check(s.every((l) => l.open), `every land he had open is open: ${s.map((l) => `${l.id} ${l.open ? 'open' : 'closed'}`).join(', ')}`);
  check(await levelThings(page) === 0, 'no switch of levels on any card');
  check(s[0].record.includes('4100') && !s[0].record.includes('9640') && !/\d/.test(s[1].record.replace(/\s/g, '')), `the land's record is the one of the first level; those of the levels above are not shown: «${s[0].record}»; «${s[1].record}»`);
  check(s.every((l) => l.whole && l.cut.length === 0), 'every card is whole on the screen, no word cut');
  await shot('04-old-player');

  // A battle on a land is begun and left: whatever the game writes, the old records lie where they lay.
  await press(card('greenford', 'play'));
  if (await page.waitForSelector('[data-testid="loadout"]', { timeout: 4000 }).then(() => true).catch(() => false)) await press('[data-testid="loadout-start"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  const kept = await meta(page);
  const battle = await page.evaluate(() => JSON.parse(localStorage.getItem('oplot.battle') ?? 'null'));
  check(battle !== null && !Object.hasOwn(battle, 'difficulty'), 'a battle is stored without a level');
  // The saved battle as the game with levels would have stored it on «Тяжёлая».
  await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('oplot.battle')); b.difficulty = 'hard'; localStorage.setItem('oplot.battle', JSON.stringify(b)); });
  await open();
  const notice = await page.evaluate(() => [...document.querySelectorAll('[data-testid="notice"]')].map((n) => n.textContent.trim()));
  s = await seenLands(page);
  check(notice.length === 1 && /Тяжёл/.test(notice[0]) && /Рекорды на месте/.test(notice[0]) && s.every((l) => l.go === '') && await page.evaluate(() => localStorage.getItem('oplot.battle')) === null,
    `a battle saved on a level that is no more is removed, with a word about it: «${notice[0] ?? ''}»`);
  await shot('05-old-battle-removed');
  const after = await meta(page);
  check(JSON.stringify(after.records) === JSON.stringify(OLD.records) && after.won['greenford:hard'] === true && after.settings['difficulty:greenford'] === 'hard' && after.recordPerks['greenford:hard'].join() === 'training',
    `his records and victories of the levels above lie where they lay: ${JSON.stringify(after.records)}`);
  check(JSON.stringify(kept.opened) === JSON.stringify({ stonepass: true, serpentine: true }) || JSON.stringify(after.opened) === JSON.stringify({ stonepass: true, serpentine: true }) || after.opened === undefined,
    `what he had open is written down with the first thing the game writes: opened ${JSON.stringify(after.opened ?? kept.opened ?? null)}`);
  // A battle saved on the first level is offered again, with no word of a level.
  await press(card('greenford', 'play'));
  if (await page.waitForSelector('[data-testid="loadout"]', { timeout: 4000 }).then(() => true).catch(() => false)) await press('[data-testid="loadout-start"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('oplot.battle')); b.difficulty = 'normal'; localStorage.setItem('oplot.battle', JSON.stringify(b)); });
  await open();
  s = await seenLands(page);
  check(/^Продолжить: день \d+$/.test(s[0].go) && await count(page, 'notice') === 0, `a battle saved on the first level is offered again, and its button names no level: «${s[0].go}»`);
  await context.close();
}

export async function ladder(browser, url) {
  await climb(browser, url, false);
  await climb(browser, url, true);
  await old(browser, url, false);
  await old(browser, url, true);
}
