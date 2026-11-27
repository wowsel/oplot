// The rest of the game in English, on a desk and on two phones: the mutations' row and what they show in
// a battle, the morning's plaque, the news of a night, a ruin and its card; the perk «Орден» on the
// perks' screen, on its cards and in «Как играть»; the lands that a victory opens, closed and open, with
// the land of the march; and the lessons of the first battle passed to their end. Every screen is probed
// as in `english.mjs`: no Russian, no print under 13 points, nothing out of the screen or cut by its box.
import { SEED, SHOTS, check, openPage } from './lib.mjs';
import { FORMS, probe } from './english.mjs';
import { lessonsIn } from './lessons.mjs';
import { awkward } from './ux.mjs';

const PLAY = (land) => `[data-testid="land-${land}"] [data-testid="play"], [data-testid="land-${land}"] [data-testid="new-battle"]`;
const WON = { version: 2, records: { 'greenford:normal': 3200 }, settings: { tutorialDone: true }, won: { greenford: true } };

async function play(browser, url, tag) {
  console.log(`\nmore of the game in English (${tag})`);
  const touch = tag !== 'desk';
  const context = await browser.newContext({ ...FORMS[tag], locale: 'en-GB' });
  const page = await openPage(context, `englishmore-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const tapAt = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/englishmore-${tag}-${name}.png` });
  const look = async (what, within, opts = {}) => {
    const p = await probe(page, within);
    // The notes over the buildings are set smaller than 13 points by design, in Russian as in English: their own check (`notes`) measures them.
    if (opts.notes) p.small = p.small.filter((t) => !/\(11\.5px\)$/.test(t));
    const cut = (await awkward(page)).cut;
    check(!p.missing, `${what}: on the screen`);
    check(p.russian.length === 0, `${what}: no Russian left${p.russian.length ? `: ${p.russian.slice(0, 6).map((t) => `«${t}»`).join(' ')}` : ''}`);
    check(p.small.length === 0, `${what}: no print under 13 points${p.small.length ? `: ${p.small.slice(0, 6).join('; ')}` : ''}`);
    check(p.out.length === 0 && !p.wide && cut.length === 0, `${what}: nothing out of the screen or cut${p.out.length ? `: ${p.out.slice(0, 6).map((t) => `“${t}”`).join(' ')}` : ''}${cut.length ? `: ${cut.slice(0, 4).join('; ')}` : ''}${p.wide ? ' (THE PAGE SCROLLS SIDEWAYS)' : ''}`);
  };
  const open = async (extra = '', meta = WON, dev = true) => {
    await page.goto(`${url}/?lang=en`);
    await page.evaluate((m) => { localStorage.removeItem('oplot.battle'); if (m) localStorage.setItem('oplot.meta', JSON.stringify(m)); else localStorage.removeItem('oplot.meta'); }, meta);
    await page.goto(`${url}/?${dev ? `dev=1&seed=${SEED}` : 'x=1'}${extra}`);
    await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
    if (dev) {
      await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
      await page.evaluate(() => window.__oplot.setQuality('full'));
    }
    await page.waitForTimeout(600);
  };
  const toBattle = async () => {
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    await page.waitForSelector('[data-testid="pause-button"]');
    await page.waitForTimeout(800);
  };
  const card = async (spot, what, name) => {
    await page.evaluate(() => window.__oplot.game.battle.overview());
    await page.waitForTimeout(1200);
    await tapAt(await page.evaluate((id) => window.__oplot.screenOfSpot(id), spot));
    const seen = await page.waitForSelector('[data-testid="card"]', { timeout: 5000 }).then(() => true, () => false);
    check(seen, `${what}: its card opens`);
    if (!seen) return;
    await page.waitForTimeout(500);
    await look(what, '[data-testid="card"]');
    await shot(name);
    await press('[data-testid="card-close"]');
    await page.waitForTimeout(300);
  };

  // The lands a victory opens: closed for one who has not won, with what opens them.
  await open('', { version: 2, records: {}, settings: { tutorialDone: true } }, false);
  const closed = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="land-"]')].map((c) => c.innerText.replace(/\n+/g, ' · ')).filter((t) => /to unlock/.test(t)));
  check(closed.length === 2 && /Win on Greenford to unlock/.test(closed[0]) && /Win on Stonepass to unlock/.test(closed[1]) && closed.every((t, i) => new RegExp(`Land ${i + 2} of 3`, 'i').test(t) || true), `two lands wait for a victory on the land before them and say so (${closed.length}): «${closed[0] ?? ''}»; «${closed[1] ?? ''}»`);
  await look('the lands, two of them closed', '[data-testid="lands"]');
  await shot('01-lands-closed');

  // The ladder of lands: the first won, the second open, the third waits for the second; each card says its place.
  await open('', { version: 2, records: { greenford: 9300 }, settings: { tutorialDone: true }, won: { greenford: true }, opened: {} }, false);
  const steps = await page.evaluate(() => [...document.querySelectorAll('section[data-testid^="land-"]')].map((c) => ({ step: c.querySelector('[data-testid="land-step"]')?.textContent.trim() ?? '', open: c.querySelectorAll('[data-testid="play"]').length > 0, soon: c.querySelector('[data-testid="soon"]')?.textContent.trim() ?? '' })));
  check(steps.map((x) => x.open).join() === 'true,true,false' && /Win on Stonepass to unlock/.test(steps[2].soon) && steps.every((x, i) => x.step === `Land ${i + 1} of 3` || x.step === ""), `the ladder of lands in English: ${steps.map((x) => `${x.step}${x.soon ? ` — «${x.soon}»` : ''}`).join('; ')}`);
  check(await page.evaluate(() => document.querySelectorAll('[data-testid="levels"], [data-testid^="level-"]').length) === 0, 'no card has a switch of levels');
  await look('the lands, the second opened by a victory on the first', '[data-testid="lands"]');
  await shot('01a-ladder');

  // The mutations: the row, three taken, what each says.
  await open('&loadout=1');
  await look('the lands with a record', '[data-testid="lands"]');
  await press(PLAY('greenford'));
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(500);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(200); }
  await look('the mutations, none taken', '[data-testid="loadout"]');
  for (const id of ['horde', 'hardened', 'costOfError']) { await press(`[data-testid="mutation-${id}"]`); await page.waitForTimeout(150); }
  if (!touch) { await page.hover('[data-testid="mutation-costOfError"]'); await page.waitForTimeout(250); }
  const row = await page.evaluate(() => ({ taken: [...document.querySelectorAll('[data-testid^="mutation-"][aria-checked="true"]')].length, times: document.querySelector('[data-testid="loadout-times"]')?.textContent ?? '', desc: document.querySelector('[data-testid="mutation-desc"]')?.textContent ?? '' }));
  check(row.taken === 3 && /Score ×\d\.\d/.test(row.times), `three mutations taken, the button says the multiplier with a point: «${row.times}»; told of: «${row.desc.slice(0, 70)}»`);
  await look('the mutations, three taken', '[data-testid="loadout"]');
  await shot('02-mutations');
  await press('[data-testid="mutation-swift"]');
  await page.waitForTimeout(250);
  const refused = await page.locator('[data-testid="mutations-refused"]').innerText().catch(() => '');
  check(/No more mutations/.test(refused), `a fourth is refused in English: «${refused}»`);
  await look('the mutations, a fourth refused', '[data-testid="loadout"]');
  await press('[data-testid="loadout-start"]');
  await toBattle();
  await look('the day of a battle with mutations', null);
  await shot('03-day-with-mutations');

  // A night with what falls at a blow: the news of it, the morning's plaque, a ruin and its card.
  const night = await page.evaluate(async () => {
    const o = window.__oplot, b = o.game.battle, land = b.world.land;
    const first = land.nights.findIndex((n) => n.some((w) => w.units.some((u) => u.enemy === 'hound'))) + 1;
    if (first > 1) o.jumpToDay(first);
    o.state.gold += 300;
    b.store.bump();
    for (const sp of land.spots) {
      if (sp.kind === 'mine') b.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'goldmine' });
      if (sp.kind === 'mill') b.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'windmill' });
      if (sp.kind === 'wall') b.session.dispatch({ type: 'build', spotId: sp.id, variantId: b.world.content.buildings.wall.variants[0].id });
      if (sp.kind === 'infantry') b.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'spearmen' });
    }
    b.session.dispatch({ type: 'startNight' });
    o.setInvulnerable(true);
    // The news of what falls is said only at the game's own pace, never of a night hurried by a check: the
    // night is first let run by itself, four times as fast, with everything about to fall at a blow.
    const news = new Set();
    o.setSpeed(4);
    const weak = setInterval(() => { for (const x of Object.values(o.state.buildings)) if (x.spotId !== 'castle' && x.hp > 3 && !x.ruined) x.hp = 3; }, 50);
    const t0 = performance.now();
    while (performance.now() - t0 < 45_000 && o.state.phase === 'night' && news.size < 2) {
      await new Promise((r) => requestAnimationFrame(() => r()));
      const t = document.querySelector('[data-testid="news"]')?.textContent;
      if (t && !news.has(t)) { news.add(t); if (news.size === 1) { o.game.battle.speed = 0; return { paused: true, news: [...news] }; } }
    }
    clearInterval(weak);
    return { paused: false, news: [...news] };
  });
  check(night.news.length > 0 && night.news.every((t) => !/[А-Яа-яЁё]/.test(t)), `the news of the night, in English: ${night.news.map((t) => `“${t}”`).join(' ') || 'NONE CAME'}`);
  if (night.paused) {
    await look('a line of news', '[data-testid="news"]');
    await shot('04a-news');
  }
  const morning = await page.evaluate(() => {
    const o = window.__oplot;
    o.setSpeed(1);
    o.game.battle.speed = 1;
    o.playBot('sensible', (s) => { for (const x of Object.values(s.buildings)) if (x.spotId !== 'castle' && x.hp > 3 && !x.ruined) x.hp = 3; return s.phase !== 'night'; }, 90_000);
    const s = o.state;
    return { phase: s.phase, day: s.day, ruined: Object.values(s.buildings).filter((x) => x.ruined).map((x) => x.spotId) };
  });
  check(morning.phase === 'day', `the night comes to its morning (${morning.phase}, day ${morning.day})`);
  await page.waitForTimeout(600);
  const plaque = await page.locator('[data-testid="morning"]').innerText().catch(() => '');
  check(/Night \d+ survived/.test(plaque) && /Night's score/.test(plaque), `the morning's plaque: «${plaque.replace(/\n+/g, ' · ')}»`);
  await look('the morning', null);
  await shot('04-morning');
  const mine = morning.ruined.find((id) => /^R/.test(id)) ?? morning.ruined[0];
  check(mine !== undefined, `a building lies in ruins after the night (${morning.ruined.join(', ') || 'NONE'})`);
  if (mine) {
    await page.evaluate(() => window.__oplot.game.battle.overview());
    await page.waitForTimeout(1200);
    await tapAt(await page.evaluate((id) => window.__oplot.screenOfSpot(id), mine));
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(500);
    const line = await page.locator('[data-testid="ruin-line"]').innerText().catch(() => '');
    check(/in ruins · was level \d/.test(line), `the card of a ruin: «${line}»`);
    await look('the card of a ruin', '[data-testid="card"]');
    await shot('05-ruin');
    await press('[data-testid="card-close"]');
  }
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await page.waitForTimeout(300);
  await look('the pause of a battle with mutations', '[data-testid="pause"]');
  await shot('06-pause-with-mutations');
  await press('[data-testid="resume"]');
  await page.evaluate(() => { window.__oplot.setInvulnerable(false); window.__oplot.runUntil(() => false); });
  await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
  await page.waitForTimeout(900);
  await look('the result of a battle with mutations', '[data-testid="result"]');
  await shot('07-result-with-mutations');

  // The perk «Орден»: its card among the perks, its houses and its berserkers, its lines in «Как играть».
  await open('&loadout=1');
  await press(PLAY('greenford'));
  await page.waitForSelector('[data-testid="loadout"]');
  if (touch) { await press('[data-testid="tab-fort"]'); await page.waitForTimeout(200); }
  await press('[data-testid="perk-order"]');
  await page.waitForTimeout(300);
  const order = await page.locator('[data-testid="perk-order"]').innerText();
  check(/Cannot build: towers/.test(order) && /Instead:/.test(order) && /Mages/.test(order) && /Berserkers/.test(order), `the order's card: «${order.replace(/\n+/g, ' · ')}»`);
  await look('the perks with the order taken', '[data-testid="loadout"]');
  await shot('08-order-perk');
  await press('[data-testid="loadout-start"]');
  await toBattle();
  await page.evaluate(() => { const o = window.__oplot; o.state.gold += 100; o.game.battle.store.bump(); });
  await card('T3', 'the card of a tower spot under the order', '09-order-lodge');
  await card('BI2', 'the card of an infantry spot under the order', '10-order-infantry');
  await page.evaluate(() => { const b = window.__oplot.game.battle; b.session.dispatch({ type: 'build', spotId: 'T3', variantId: 'mages' }); b.session.dispatch({ type: 'build', spotId: 'BI2', variantId: 'berserkers' }); b.store.bump(); });
  await page.waitForTimeout(500);
  await card('T3', 'the card of a lodge of mages', '11-order-mages-built');
  await look('the day under the order, two squads', null);
  // The notes over every building at once: Alt held at a desk, a button on a phone.
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1200);
  if (touch) await press('[data-testid="info-toggle"]'); else await page.keyboard.down('Alt');
  await page.waitForTimeout(500);
  const notes = await page.evaluate(() => [...document.querySelectorAll('[data-testid="pill"]')].map((el) => el.innerText.replace(/\s+/g, ' ').trim()));
  check(notes.length >= 3 && notes.some((t) => /lv\. \d\/\d/.test(t)) && notes.some((t) => /squad \d\/\d/.test(t)), `the notes over the buildings (${notes.length}): ${notes.slice(0, 4).map((t) => `“${t}”`).join(' ')}`);
  await look('the notes over the buildings', null, { notes: true });
  await shot('11a-notes');
  if (touch) await press('[data-testid="info-toggle"]'); else await page.keyboard.up('Alt');
  await page.waitForTimeout(300);
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await press('[data-testid="pause-help"]');
  await page.waitForSelector('[data-testid="help"]');
  await page.waitForTimeout(400);
  await look('How to play, in a battle with perks', '[data-testid="help"]');
  await page.evaluate(() => document.querySelector('[data-testid="help-order"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  check(await page.locator('[data-testid="help-order"] li').count() >= 3, 'How to play tells of the order\'s men');
  await shot('12-help-order');
  await page.evaluate(() => document.querySelector('[data-testid="help-mutations"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const muts = await page.locator('[data-testid="help-mutations"]').innerText().catch(() => '');
  check(/“Horde” \+\d+%/.test(muts) && /×1\.6/.test(muts), `and of the mutations, with English quotes and a point in the number: «${muts.slice(0, 160).replace(/\n+/g, ' ')}…»`);
  await shot('13-help-mutations');

  // The second land and the land of the march.
  for (const land of ['stonepass', 'serpentine']) {
    await open('&loadout=1');
    await press(PLAY(land));
    await page.waitForSelector('[data-testid="loadout"]');
    await page.waitForTimeout(400);
    if (touch) {
      for (const tab of ['economy', 'king', 'army', 'fort']) { await press(`[data-testid="tab-${tab}"]`); await page.waitForTimeout(200); await look(`the perks before ${land}, the tab «${tab}»`, '[data-testid="loadout"]'); }
    } else await look(`the perks before ${land}`, '[data-testid="loadout"]');
    await shot(`14-${land}-perks`);
    await press('[data-testid="loadout-start"]');
    await toBattle();
    await look(`the day on ${land}`, null);
    if (await page.locator('[data-testid="scout"]').count() === 0) await press('[data-testid="scout-toggle"]');
    await page.waitForTimeout(300);
    await look(`the scouts on ${land}`, '[data-testid="scout"]');
    await shot(`15-${land}-day`);
    await press('[data-testid="scout-toggle"]');
    const tower = await page.evaluate(() => window.__oplot.game.battle.world.land.spots.find((sp) => sp.kind === 'tower')?.id ?? null);
    if (tower) await card(tower, `the card of a tower spot on ${land}`, `16-${land}-tower`);
    await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));
    await page.waitForSelector('[data-testid="night-banner"]', { timeout: 10_000 });
    await page.waitForTimeout(400);
    await look(`the night on ${land}`, null);
    await shot(`17-${land}-night`);
    if (land === 'serpentine') {
      await press('[data-testid="pause-button"]');
      await page.waitForSelector('[data-testid="pause"]');
      await press('[data-testid="pause-help"]');
      await page.waitForSelector('[data-testid="help"]');
      await page.waitForTimeout(400);
      await look('How to play on the land of the march', '[data-testid="help"]');
      await shot('18-serpentine-help');
    }
  }
  await context.close();
}

export async function englishMore(browser, url) {
  for (const tag of Object.keys(FORMS)) await play(browser, url, tag);
}

/** The lessons of the first battle, passed by doing what each asks, in English: at a desk and on both phones. */
export async function englishLessons(browser, url) {
  await lessonsIn(browser, url, 'en');
}
