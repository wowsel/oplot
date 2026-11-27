// Plan 25: three lands. `lands3` — the first screen with three cards, on a desk and on a phone: the
// lands a victory has not opened yet say what to do and offer no battle; a victory opens them (one
// written down, and one told by a record of before victories were written down); a battle begins on
// each; on the land of the march the screen of perks marks what does nothing there, the card of a
// tower spot offers the tar tower without a perk, and «Как играть» says how the land differs.
// `march` — a night on «Змеиная тропа»: no building is struck, an enemy walks past a soldier and
// does not strike him, the castle is hurt; the whole land by day and by night.
import { SEED, SHOTS, check, count, load, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const LANDS = ['greenford', 'stonepass', 'serpentine'];
const NAMES = ['Зелёный брод', 'Каменный перевал', 'Змеиная тропа'];
const card = (land, id) => `[data-testid="land-${land}"] [data-testid="${id}"]`;
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));

/** What the first screen shows of its lands, and whether all of it is on the screen and none of its words cut. */
const seenLands = (page) => page.evaluate(() => {
  const cards = [...document.querySelectorAll('section[data-testid^="land-"]')];
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
  const shown = (el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
  return {
    names: cards.map((c) => c.querySelector('h2').textContent),
    open: cards.map((c) => c.querySelectorAll('[data-testid="play"], [data-testid="continue"], [data-testid="new-battle"]').length > 0),
    note: cards.map((c) => c.querySelector('[data-testid="soon"]')?.textContent ?? ''),
    steps: cards.map((c) => { const e = c.querySelector('[data-testid="land-step"]'); return e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : ''; }),
    lockedBy: cards.map((c) => c.querySelector('[data-testid="soon"]')?.getAttribute('data-locked-by') ?? null),
    buttons: cards.map((c) => c.querySelectorAll('button').length),
    widths: cards.map((c) => Math.round(c.getBoundingClientRect().width)),
    tops: cards.map((c) => Math.round(c.getBoundingClientRect().top)),
    heights: cards.map((c) => Math.round(c.getBoundingClientRect().height)),
    pics: cards.map((c) => { const i = c.querySelector('[data-testid="land-card-pic"]'); return i ? { ok: i.complete && i.naturalWidth > 0, src: new URL(i.src).pathname, above: i.getBoundingClientRect().bottom <= c.querySelector('h2').getBoundingClientRect().top + 0.5 } : null; }),
    desc: cards.map((c) => shown(c.querySelector('.land-desc'))),
    march: cards.map((c) => { const m = c.querySelector('[data-testid="land-march"]'); return m && shown(m) ? m.textContent : ''; }),
    // Everything of the screen is on it: no scroll either way, every card and every button whole.
    fits: document.documentElement.scrollWidth <= innerWidth && document.querySelector('[data-testid="lands"]').scrollHeight <= innerHeight + 0.5
      && cards.every(inside) && [...document.querySelectorAll('[data-testid="lands"] button')].every(inside),
    // No word is cut: nothing of a card's text is wider or taller than its box, and no text lies on another.
    cut: cards.flatMap((c) => [...c.querySelectorAll('h2, p')].filter((e) => shown(e) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.textContent.slice(0, 24))),
    clash: cards.flatMap((c) => {
      const parts = [...c.querySelectorAll('h2, p, button, [data-testid="land-picture"]')].filter(shown).map((e) => ({ t: e.textContent.slice(0, 16) || 'picture', r: e.getBoundingClientRect() }));
      const out = [];
      for (let i = 0; i < parts.length; i += 1) for (let j = i + 1; j < parts.length; j += 1) {
        const a = parts[i].r, b = parts[j].r;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${parts[i].t} / ${parts[j].t}`);
      }
      return out;
    }),
    // Nothing else of the screen lies on a card: the way to «Как играть», the settings, the castle. (The switch of levels is a part of a card.)
    under: ['[data-testid="help-open"]', '[data-testid="settings-open"]', '.lands-hero', '[data-testid="fullscreen"]'].filter((sel) => {
      const el = document.querySelector(sel);
      if (!el || !shown(el)) return false;
      const a = el.getBoundingClientRect();
      return cards.some((c) => { const b = c.getBoundingClientRect(); return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; });
    }),
    small: cards.flatMap((c) => [...c.querySelectorAll('h2, p, button')].filter(shown).map((e) => Number.parseFloat(getComputedStyle(e).fontSize))).filter((s) => s < 13).length,
    below: (() => { const l = document.querySelector('[data-testid="levels"]'); const h = document.querySelector('[data-testid="help-open"]').getBoundingClientRect(); const bottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom)); return { levels: null, switches: document.querySelectorAll('[data-testid="levels"]').length, help: h.top - bottom, helpLeft: h.right }; })(),
  };
});

/** The player's own page: closed lands, then lands opened by a victory. */
async function cards(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthree lands on the first screen, the player's page (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `lands3-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/lands3-${tag}-${name}.png` });
  const open = async () => {
    await page.goto(`${url}/`);
    await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
    await page.waitForFunction(() => { const p = [...document.querySelectorAll('[data-testid="land-card-pic"]')]; return p.length === 3 && p.every((i) => i.complete && i.naturalWidth > 0); }, null, { timeout: 10_000 }).catch(() => {});
    // The ground under the screen comes when it comes; the still waits for it a while.
    await page.waitForFunction(() => /ground/.test(getComputedStyle(document.querySelector('[data-testid="lands"]')).getPropertyValue('--ground')), null, { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(600);
  };
  await open();

  // A new player: the first land is open, the two others say what opens them.
  let s = await seenLands(page);
  check(s.names.join() === NAMES.join(), `a card for each of the three lands, in order: ${s.names.join(', ')}`);
  check(s.open.join() === 'true,false,false', `a new player has the first land open and the two others closed (${s.open.join(', ')})`);
  check(/Зелёный брод/.test(s.note[1]) && /Каменный перевал/.test(s.note[2]) && s.note.slice(1).every((n) => /побед/i.test(n)) && s.lockedBy[1] === 'greenford' && s.lockedBy[2] === 'stonepass' && s.buttons[1] === 0 && s.buttons[2] === 0,
    `a closed card names the land before it, the one to win, and offers no battle: «${s.note[1]}»; «${s.note[2]}»`);
  if (!touch) check(s.steps.join(' | ') === NAMES.map((_, i) => `Земля ${i + 1} из ${NAMES.length}`).join(' | '), `each card says its place in the ladder: ${s.steps.join(', ')}`);
  check(s.pics.every((p, i) => p && p.ok && p.above && p.src.endsWith(`cards/${LANDS[i]}.webp`)), `each card has its own land's picture, above its name (${s.pics.map((p) => p?.src.split('/').pop()).join(', ')})`);
  check(new Set(s.tops).size === 1 && new Set(s.widths).size === 1 && new Set(s.heights).size === 1, `the three cards stand in one row, alike: ${s.widths[0]}×${s.heights[0]} points each`);
  check(s.fits, `the whole screen is in sight, no scroll (the cards end ${Math.round(s.below.help)} points above «Как играть»${s.below.levels === null ? '' : `, ${Math.round(s.below.levels)} above the levels`})`);
  check(s.cut.length === 0 && s.clash.length === 0 && s.small === 0, `no word of a card is cut, none lies on another, none is under 13 points${s.cut.length + s.clash.length ? `: ${[...s.cut, ...s.clash].join('; ')}` : ''}`);
  check(s.under.length === 0, `nothing of the screen lies on a card${s.under.length ? `: ${s.under.join(', ')}` : ''}`);
  if (touch) check(s.desc.every((d) => !d) && /Враги идут к замку/.test(s.march[2]) && s.march[0] === '' && s.march[1] === '', `on a phone the descriptions give way, and the land of the march still says what it is: «${s.march[2]}»`);
  else check(s.desc.every(Boolean) && s.widths[0] >= 340 && s.widths[0] <= 400, `on a desk every card carries its description; a card is ${s.widths[0]} points wide`);
  await shot('01-closed');
  // A closed land takes no press: nothing happens.
  await press(page, '[data-testid="land-stonepass"]', touch);
  await page.waitForTimeout(300);
  check(await count(page, 'lands') === 1 && await count(page, 'loadout') === 0, 'a press on a closed card starts nothing');

  // A victory of before victories were written down: a record no lost battle could set.
  await page.evaluate(() => localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: 8990 }, settings: { tutorialDone: true } })));
  await open();
  s = await seenLands(page);
  check(s.open.join() === 'true,false,false', 'a record a lost battle could have set (8990) opens nothing');
  await page.evaluate(() => localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: 9450 }, settings: { tutorialDone: true } })));
  await open();
  s = await seenLands(page);
  check(s.open.every(Boolean) && s.note.every((n) => n === ''), 'a stored record above 9000 on the first land counts as a victory of before the ladder: all three lands are open');
  // The ladder: a player of the game as it is now, with the first land won, has the second open and the third still closed.
  await page.evaluate(() => localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: 6100 }, settings: { tutorialDone: true }, won: { greenford: true }, opened: {} })));
  await open();
  s = await seenLands(page);
  check(s.open.join() === 'true,true,false' && /Каменный перевал/.test(s.note[2]) && s.lockedBy[2] === 'stonepass', `a victory on the first land opens the second, and the third waits for the second: «${s.note[2]}»`);
  check(s.fits && s.cut.length === 0 && s.clash.length === 0 && s.small === 0 && s.under.length === 0 && new Set(s.heights).size === 1, `two open and one closed, the cards fit the screen whole${s.cut.length + s.clash.length ? `: ${[...s.cut, ...s.clash].join('; ')}` : ''}`);
  await shot('01b-ladder');
  await page.evaluate(() => localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: 6100 }, settings: { tutorialDone: true }, won: { greenford: true, stonepass: true }, opened: {} })));
  await open();
  s = await seenLands(page);
  check(s.open.every(Boolean), 'a victory on the second opens the third');
  // The player of before the ladder: his victory on the first land had opened every land, and they stay open.
  // And a victory written down, with no record to tell it by.
  await page.evaluate(() => localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: 6100 }, settings: { tutorialDone: true }, won: { greenford: true } })));
  await open();
  s = await seenLands(page);
  check(s.open.every(Boolean), 'a victory written down before the ladder (meta.won with no marker of what was open) keeps every land open, whatever the record');
  check(s.fits && s.cut.length === 0 && s.clash.length === 0 && s.small === 0 && s.under.length === 0 && new Set(s.heights).size === 1,
    `open, the three cards fit the screen whole, with their records and buttons${s.cut.length + s.clash.length ? `: ${[...s.cut, ...s.clash].join('; ')}` : ''}`);
  await shot('02-open');
  // The way into battle from an opened land: the screen of the perks, for the land of the march with its marks.
  await press(page, card('serpentine', 'play'), touch);
  await page.waitForSelector('[data-testid="loadout"]', { timeout: 5000 });
  check(await count(page, 'loadout-land') === 1, 'an opened land leads to the screen of the perks');
  await press(page, '[data-testid="loadout-back"]', touch);
  await page.waitForSelector('[data-testid="loadout"]', { state: 'detached' });
  // A battle waiting on one land: the two other cards say it will be replaced, and all still fits.
  await press(page, card('stonepass', 'play'), touch);
  await page.waitForSelector('[data-testid="loadout"]');
  await press(page, '[data-testid="loadout-start"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 20_000 });
  await page.waitForTimeout(1200);
  await press(page, '[data-testid="pause-button"]', touch);
  await page.waitForSelector('[data-testid="pause"]');
  await press(page, '[data-testid="pause-to-lands"]', touch);
  await page.waitForSelector('[data-testid="lands"]');
  await page.waitForTimeout(500);
  s = await seenLands(page);
  const waits = await page.evaluate(() => ({ cont: document.querySelectorAll('[data-testid="land-stonepass"] [data-testid="continue"]').length, replaces: document.querySelectorAll('[data-testid="replaces"]').length }));
  check(waits.cont === 1 && waits.replaces === 2, 'a battle left on the second land waits on its card; the two others say it would be replaced');
  check(s.fits && s.cut.length === 0 && s.clash.length === 0 && s.small === 0 && s.under.length === 0, `and with «Продолжить» and those notes the screen still fits whole, nothing lying on a card${s.under.join(', ')}${s.cut.length + s.clash.length ? `: ${[...s.cut, ...s.clash].join('; ')}` : ''}`);
  await shot('03-saved-on-second');
  await context.close();
}

/** A victory in a battle that is not the developer's is written down, and opens the lands of the player's page. */
async function victory(browser, url) {
  console.log('\na victory is written down and opens the lands');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'lands3-victory');
  await load(page, url);
  await page.click(card('greenford', 'play'));
  await page.waitForTimeout(600);
  // The battle is played to its end without the developer's tools: a bot buys, and the castle is kept whole by hand.
  const end = await page.evaluate(() => {
    const o = window.__oplot;
    const bot = o.bot('sensible');
    for (let day = 1; day <= 10 && o.state.phase === 'day'; day += 1) {
      o.state.gold += 40;
      bot.buy();
      o.runUntil((st) => { st.buildings.castle.hp = Math.max(st.buildings.castle.hp, 200); return st.phase !== 'night' && st.day !== day; });
    }
    return { phase: o.state.phase, dev: o.game.battle.devBattle, won: JSON.parse(localStorage.getItem('oplot.meta') ?? '{}').won ?? null };
  });
  check(end.phase === 'won' && !end.dev, `a battle on the first land is won, and it is not the developer's (${end.phase})`);
  check(end.won?.greenford === true, `the victory is written down: meta.won = ${JSON.stringify(end.won)}`);
  // A lost battle writes none: the second land, given up on its first night with no defence.
  await page.waitForSelector('[data-testid="result"]');
  await page.click('[data-testid="to-lands"]');
  await page.waitForSelector('[data-testid="lands"]');
  await page.click(card('stonepass', 'play'));
  await page.waitForTimeout(600);
  const lost = await page.evaluate(() => {
    const o = window.__oplot;
    o.runUntil((st) => { if (st.phase === 'night') st.buildings.castle.hp = Math.min(st.buildings.castle.hp, 1); return false; });
    return { phase: o.state.phase, won: JSON.parse(localStorage.getItem('oplot.meta') ?? '{}').won ?? null };
  });
  check(lost.phase === 'lost' && lost.won?.stonepass === undefined && lost.won?.greenford === true, `a lost battle writes no victory (${lost.phase}; meta.won = ${JSON.stringify(lost.won)})`);
  // The same browser on the player's page: the lands are open.
  const player = await openPage(context, 'lands3-victory-player');
  await player.goto(`${url}/`);
  await player.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
  const s = await seenLands(player);
  check(s.open.join() === 'true,true,false', `on the player's page the victory has opened the next land, and no further (${s.open.join(', ')})`)
  await context.close();
}

/** A battle on each land from its card; on the land of the march, what the screens say of it. */
async function battles(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\na battle on each of the three lands (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `lands3-battles-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/lands3-${tag}-${name}.png` });
  await load(page, url, 'full', '&loadout=1');
  for (const land of LANDS) {
    const sel = await page.locator(card(land, 'play')).count() > 0 ? card(land, 'play') : card(land, 'new-battle');
    await press(page, sel, touch);
    await page.waitForSelector('[data-testid="loadout"]', { timeout: 5000 });
    await page.waitForTimeout(300);
    const idle = await page.evaluate(() => ({
      marked: [...document.querySelectorAll('[data-testid="idle-here"]')].map((e) => e.closest('[data-testid^="perk-"]').getAttribute('data-testid').slice(5)),
      text: document.querySelector('[data-testid="idle-here"]')?.innerText ?? '',
      land: document.querySelector('[data-testid="loadout-land"]')?.textContent.trim() ?? '',
      want: (() => { const l = window.__oplot.game.battle.world.content.lands[window.__oplot.game.choosing.landId]; return (l.idle ?? []).filter((id) => !window.__oplot.hiddenPerks.includes(id) && !(l.perksOff ?? []).includes(id) && window.__oplot.game.battle.world.content.mods[id]?.kind !== 'mutation'); })(),
      // Those the land switches off: marked in their own words, and not to be taken.
      off: [...document.querySelectorAll('[data-testid="off-here"]')].map((e) => e.closest('[data-testid^="perk-"]').getAttribute('data-testid').slice(5)),
      offText: document.querySelector('[data-testid="off-here"]')?.innerText ?? '',
      wantOff: (() => { const l = window.__oplot.game.battle.world.content.lands[window.__oplot.game.choosing.landId]; return (l.perksOff ?? []).filter((id) => !window.__oplot.hiddenPerks.includes(id)); })(),
      mutations: [...document.querySelectorAll('[data-testid^="perk-"]')].map((e) => e.getAttribute('data-testid').slice(5)).filter((id) => window.__oplot.game.battle.world.content.mods[id]?.kind === 'mutation'),
    }));
    check(idle.mutations.length === 0, `${land}: the screen of the perks offers no mutation`);
    // The pointer still lies where «Играть» was pressed, and a tile of the mutations may have come up under it: that is no pointing, and nothing is told of it.
    if (!touch) {
      const told = await page.evaluate(() => { const el = document.querySelector('[data-testid="mutation-told"]'); return el && el.getBoundingClientRect().height > 0 ? el.textContent : ''; });
      check(told === '', `${land}: with the pointer at rest no mutation is described in the foot${told ? ` — «${told.slice(0, 60)}»` : ''}`);
    }
    let takenIdle = null;
    if (land === 'serpentine') {
      // What the land names as idle is read from the game's data: the list may grow shorter, and may be empty.
      check([...idle.marked].sort().join() === [...idle.want].sort().join() && (idle.want.length === 0 || /(на этой земле|здесь) не действует/.test(idle.text)),
        `${land}: the perks the land names as idle are marked${idle.want.length ? ` «${idle.text}»: ${idle.marked.join(', ')}` : ': none today'}`);
      check(idle.wantOff.length + idle.want.length > 0 && [...idle.off].sort().join() === [...idle.wantOff].sort().join() && (idle.wantOff.length === 0 || /(на этой земле|здесь) выключен/.test(idle.offText)),
        `${land}: those it switches off are marked in other words${idle.wantOff.length ? ` «${idle.offText}»: ${idle.off.join(', ')}` : ': none'}`);
      // The line of the land names what does nothing there and what is switched off, when they are one or two; never «some».
      const named = await page.evaluate(() => { const o = window.__oplot, c = o.game.battle.world.content, l = c.lands[o.game.choosing.landId]; const shown = (id) => !o.hiddenPerks.includes(id) && c.mods[id]?.kind !== 'mutation'; const off = (l.perksOff ?? []).filter(shown); const idle = (l.idle ?? []).filter((id) => shown(id) && !off.includes(id)); const name = (id) => document.querySelector(`[data-testid="perk-${id}"] .lo-name`)?.textContent ?? id; return { idle: idle.map(name), off: off.map(name) }; });
      check(/Змеиная тропа/.test(idle.land) && !/часть перков/.test(idle.land) && (named.idle.length > 2 || named.idle.every((n) => idle.land.includes(n))) && (named.off.length > 2 || named.off.every((n) => idle.land.includes(n))),
        `and the screen says which land it is and what of the perks is out there (idle: ${named.idle.join(', ') || 'none'}; off: ${named.off.join(', ') || 'none'}): «${idle.land}»`);
      if (touch) { await press(page, '[data-testid="tab-fort"]', touch); await page.waitForTimeout(200); }
      // The perks that take another form on a land of the march (the game's data says which) say that form in their own
      // words, are not marked as idle and do not list what they open elsewhere: the screen itself answers why a perk
      // of the fortifications matters here.
      const forms = await page.evaluate(() => {
        const o = window.__oplot, c = o.game.battle.world.content;
        return Object.keys(c.mods).filter((id) => c.mods[id].march !== undefined && !o.hiddenPerks.includes(id)).map((id) => {
          const el = document.querySelector(`[data-testid="perk-${id}"]`);
          const d = el?.querySelector('.lo-desc');
          return { id, march: d?.dataset.march === 'true', text: d?.textContent ?? '', idle: !!el?.querySelector('[data-testid="idle-here"]'), off: !!el?.querySelector('[data-testid="off-here"]'), opens: !!el?.querySelector('[data-testid="opened-list"]'), shown: d ? d.getBoundingClientRect().height > 0 : false, small: d ? Number.parseFloat(getComputedStyle(d).fontSize) : 0 };
        });
      });
      check(forms.length > 0 && forms.every((f) => f.march && f.text.length > 30 && !f.idle && !f.off && !f.opens) && forms.some((f) => f.shown) && forms.every((f) => !f.shown || f.small >= 13),
        `${land}: the perks with a form of their own here (${forms.map((f) => f.id).join(', ')}) say it and carry no mark: «${forms.find((f) => f.shown)?.text.slice(0, 80) ?? ''}…»${forms.filter((f) => f.idle || f.off || f.opens || !f.march).length ? ` — wrong: ${forms.filter((f) => f.idle || f.off || f.opens || !f.march).map((f) => f.id).join(', ')}` : ''}`);
      await shot('04-perks-on-the-march');
      // Marked, not forbidden: a perk that does nothing there can be taken and the battle begins with it.
      if (idle.want.length > 0) {
        const one = idle.want.includes('stakes') ? 'stakes' : idle.want[0];
        if (touch) { const group = await page.evaluate((id) => document.querySelector(`[data-testid="perk-${id}"]`).closest('.lo-group').dataset.testid.slice(6), one); await press(page, `[data-testid="tab-${group}"]`, touch); await page.waitForTimeout(150); }
        // It may be among those chosen from the start: then it is taken already, and a press would let it go.
        if (await page.locator(`[data-testid="perk-${one}"]`).getAttribute('aria-checked') !== 'true') await press(page, `[data-testid="perk-${one}"]`, touch);
        await page.waitForTimeout(150);
        // With the loadout full the press is refused for want of room, not for the mark: one of another group is let go first.
        if (await page.locator(`[data-testid="perk-${one}"]`).getAttribute('aria-checked') !== 'true') {
          const other = await page.evaluate((id) => { const mine = document.querySelector(`[data-testid="perk-${id}"]`).closest('.lo-group'); const el = [...document.querySelectorAll('.lo-card.is-on')].find((c) => c.closest('.lo-group') !== mine); return el ? { id: el.dataset.testid, group: el.closest('.lo-group').dataset.testid.slice(6) } : null; }, one);
          if (other) {
            if (touch) { await press(page, `[data-testid="tab-${other.group}"]`, touch); await page.waitForTimeout(150); }
            await press(page, `[data-testid="${other.id}"]`, touch);
            await page.waitForTimeout(150);
            if (touch) { const group = await page.evaluate((id) => document.querySelector(`[data-testid="perk-${id}"]`).closest('.lo-group').dataset.testid.slice(6), one); await press(page, `[data-testid="tab-${group}"]`, touch); await page.waitForTimeout(150); }
            await press(page, `[data-testid="perk-${one}"]`, touch);
            await page.waitForTimeout(150);
          }
        }
        check(await page.locator(`[data-testid="perk-${one}"]`).getAttribute('aria-checked') === 'true', `a perk marked as idle can still be taken (${one})`);
        takenIdle = one;
      }
      for (const id of idle.wantOff) {
        if (touch) { const group = await page.evaluate((x) => document.querySelector(`[data-testid="perk-${x}"]`).closest('.lo-group').dataset.testid.slice(6), id); await press(page, `[data-testid="tab-${group}"]`, touch); await page.waitForTimeout(150); }
        await press(page, `[data-testid="perk-${id}"]`, touch);
        await page.waitForTimeout(150);
        const said = await page.evaluate(() => document.querySelector('[data-testid="off-refused"]')?.textContent ?? '');
        check(await page.locator(`[data-testid="perk-${id}"]`).getAttribute('aria-checked') !== 'true' && /выключен/.test(said), `one switched off cannot be taken, and a press says why (${id}: «${said}»)`);
        if (touch) await shot('04b-switched-off');
      }
      const fits = await page.evaluate(() => { const p = document.querySelector('[data-testid="loadout"] .panel').getBoundingClientRect(); const b = document.querySelector('[data-testid="loadout-start"]').getBoundingClientRect(); return p.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5 && document.documentElement.scrollWidth <= innerWidth; });
      check(fits, 'with the marks the screen of the perks still fits, «В бой» in sight');
    } else {
      check(idle.marked.length === 0 && idle.land === '', `${land}: no perk is marked as doing nothing there`);
    }
    await press(page, '[data-testid="loadout-start"]', touch);
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
    await page.waitForTimeout(700);
    const s = await page.evaluate(() => ({ land: window.__oplot.state.landId, phase: window.__oplot.state.phase, dev: window.__oplot.game.battle.devBattle, perks: window.__oplot.state.loadout.perks }));
    check(s.land === land && s.phase === 'day' && !s.dev, `«В бой» on the card of ${land} begins a battle there (${s.land}, ${s.phase})`);
    await page.waitForFunction(() => window.__oplot.art().ground !== null, null, { timeout: 15_000 }).catch(() => {});
    const ground = (await page.evaluate(() => window.__oplot.art())).ground ?? '';
    check(land === 'greenford' ? /^ground\.(webp|jpg|png)$/.test(ground) : new RegExp(`ground\\.${land}\\.(webp|jpg|png)`).test(ground), `${land}: the field lies on the land's own painted ground (${ground})`);

    if (land === 'serpentine') {
      if (takenIdle) check(s.perks.includes(takenIdle), `the battle has the marked perk (${takenIdle}) in its loadout (${s.perks.join(', ')})`);
      // The card of a tower spot: the tar tower is offered without the perk that opens it elsewhere, and says why.
      await page.evaluate(() => window.__oplot.game.battle.overview());
      await page.waitForTimeout(1500);
      const tower = await page.evaluate(() => { const o = window.__oplot; const sp = o.game.battle.world.land.spots.find((x) => x.kind === 'tower'); return { id: sp.id, at: o.screenOfSpot(sp.id) }; });
      if (touch) await page.touchscreen.tap(tower.at.x, tower.at.y); else await page.mouse.click(tower.at.x, tower.at.y);
      await page.waitForSelector(`[data-testid="card"][data-spot="${tower.id}"]`, { timeout: 4000 });
      await page.waitForTimeout(400);
      const offer = await page.evaluate(() => ({
        variants: [...document.querySelectorAll('[data-testid^="build-"]')].map((b) => b.getAttribute('data-testid').slice(6)),
        tags: [...document.querySelectorAll('[data-testid="offer-perk"]')].map((t) => t.textContent.trim()),
        whole: (() => { const r = document.querySelector('[data-testid="card"]').getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && r.top >= -0.5; })(),
        fortifications: window.__oplot.state.loadout.perks.includes('fortifications'),
      }));
      check(offer.variants.includes('tartower') && !offer.fortifications, `a tower spot of the march offers the tar tower without «Укрепления» (${offer.variants.join(', ')})`);
      check(offer.tags.length === 1 && offer.tags[0] === 'открыта землёй', `and its tag says who opened it: «${offer.tags.join('», «')}»`);
      check(offer.whole, 'the card is whole on the screen');
      await shot('05-tower-card-on-the-march');
      await page.evaluate(() => window.__oplot.game.battle.closeCard());
      // «Как играть», opened over this battle, begins with how the land differs.
      await press(page, '[data-testid="pause-button"]', touch);
      await page.waitForSelector('[data-testid="pause"]');
      await press(page, '[data-testid="pause-help"]', touch);
      await page.waitForSelector('[data-testid="help"]');
      await page.waitForTimeout(300);
      const help = await page.evaluate(() => {
        const here = document.querySelector('[data-testid="help-march-here"]');
        const body = document.querySelector('[data-testid="help-body"]');
        return { here: here?.innerText ?? '', first: body.firstElementChild === here, lands: [...document.querySelectorAll('[data-testid="help-lands"] [data-land]')].map((l) => l.getAttribute('data-land')), again: document.querySelectorAll('[data-testid="help-march"]').length };
      });
      check(help.first && /Змеиная тропа/.test(help.here) && /ни на что не (смотрят|сворачивают)/.test(help.here) && /построек за ночь не теряют/.test(help.here),
        `«Как играть» over a battle of the march begins with the land's own rules: «${help.here.slice(0, 90)}…»`);
      check(help.lands.join() === LANDS.join() && help.again === 0, 'and lists the three lands further down, without saying the march twice');
      await shot('06-help-on-the-march');
      await press(page, '[data-testid="help-close"]', touch);
      await press(page, '[data-testid="resume"]', touch);
      await page.waitForSelector('[data-testid="pause"]', { state: 'detached' });
    }
    await press(page, '[data-testid="pause-button"]', touch);
    await page.waitForSelector('[data-testid="pause"]');
    await press(page, '[data-testid="pause-to-lands"]', touch);
    await page.waitForSelector('[data-testid="lands"]');
    await page.waitForTimeout(300);
  }
  // «Как играть» from the lands: the lands are listed, and the march is told once, with them.
  await press(page, '[data-testid="help-open"]', touch);
  await page.waitForSelector('[data-testid="help"]');
  const help = await page.evaluate(() => ({ here: document.querySelectorAll('[data-testid="help-march-here"]').length, march: document.querySelector('[data-testid="help-march"]')?.textContent ?? '', lands: document.querySelectorAll('[data-testid="help-lands"] [data-land]').length }));
  check(help.here === 0 && help.lands === 3 && /Змеиная тропа/.test(help.march) && /ни на что не (смотрят|сворачивают)/.test(help.march), `«Как играть» from the lands names the three lands and the rule of the march among them: «${help.march.slice(0, 70)}…»`);
  await context.close();
}

export async function lands3(browser, url) {
  await cards(browser, url, false);
  await cards(browser, url, true);
  await victory(browser, url);
  await battles(browser, url, false);
  await battles(browser, url, true);
}

/* ---------- the march ---------- */

async function night(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\na night on the land of the march (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `march-${tag}`);
  const shot = (name) => page.screenshot({ path: `${SHOTS}/march-${tag}-${name}.png` });
  await load(page, url);
  await press(page, card('serpentine', 'play'), touch);
  await page.waitForTimeout(700);
  await page.waitForFunction(() => window.__oplot.art().ground !== null, null, { timeout: 15_000 }).catch(() => {});
  const land = await page.evaluate(() => { const l = window.__oplot.game.battle.world.land; return { id: l.id, march: l.march === true, walls: l.spots.filter((s) => s.kind === 'wall').length, towers: l.spots.filter((s) => s.kind === 'tower').length, lanes: l.lanes.length, noWall: l.lanes.every((x) => x.wallSpotId === undefined) }; });
  check(land.id === 'serpentine' && land.march && land.walls === 0 && land.noWall, `«Змеиная тропа» is a land of the march: ${land.towers} tower spots, ${land.lanes} lanes, no wall`);
  check(await count(page, 'tutorial') === 0, 'no lessons on it');

  // By day, the whole land: every spot in sight.
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1600);
  const vp = page.viewportSize();
  const out = await page.evaluate(([w, h]) => {
    const o = window.__oplot;
    return [...o.game.battle.world.land.spots.map((x) => x.id), 'castle'].map((id) => ({ id, ...o.screenOfSpot(id) })).filter((p) => p.x < 4 || p.x > w - 4 || p.y < 44 || p.y > h - 4).map((p) => p.id);
  }, [vp.width, vp.height]);
  check(out.length === 0, `the whole land is in sight by day: every spot on the screen${out.length ? `; not: ${out.join(', ')}` : ''}`);
  await shot('01-whole-day');

  // What is built: a barracks whose squad is put on the road, a tower, the farms. Day 4: enough come that some get by.
  const built = await page.evaluate(() => {
    const o = window.__oplot;
    o.jumpToDay(4);
    const b = o.game.battle, world = b.world, st = () => o.state;
    st().gold += 30;
    const spot = (kind) => world.land.spots.filter((s) => kind.includes(s.kind) && !st().buildings[s.id]);
    const made = [];
    const inf = spot(['infantry'])[0];
    if (inf && b.session.dispatch({ type: 'build', spotId: inf.id, variantId: 'spearmen' }).ok) made.push(`${inf.id}=spearmen`);
    const tw = spot(['tower'])[0];
    if (tw && b.session.dispatch({ type: 'build', spotId: tw.id, variantId: 'arrowtower' }).ok) made.push(`${tw.id}=arrowtower`);
    for (const m of spot(['mill', 'mine'])) { const v = world.content.buildings[m.kind].variants[0].id; if (b.session.dispatch({ type: 'build', spotId: m.id, variantId: v }).ok) made.push(`${m.id}=${v}`); }
    // The squad stands on the road, a third of the way along it.
    const pts = world.land.lanes[0].points;
    const at = pts[Math.max(1, Math.floor(pts.length / 3))];
    const post = inf ? b.session.dispatch({ type: 'squadHold', squads: [inf.id], x: at.x + 0.5, y: at.y + 0.5 }) : { ok: false };
    return { made, post: post.ok, at, inf: inf?.id ?? null };
  });
  check(built.inf !== null && built.post && built.made.length >= 3, `by day: ${built.made.join(', ')}; the spearmen are sent onto the road at (${built.at.x}, ${built.at.y})`);
  await page.waitForTimeout(600);

  // The night, watched event by event.
  const seen = await page.evaluate((postAt) => {
    const o = window.__oplot;
    const b = o.game.battle;
    const st = () => o.state;
    const full = Object.fromEntries(Object.values(st().buildings).map((x) => [x.spotId, x.hp]));
    const log = { struckBuildings: [], destroyed: 0, enemyBlowsAtUnits: 0, ourBlows: 0, castleHits: 0, unstuck: 0, ended: null, kingFell: 0, passed: 0, near: 0 };
    b.session.onEvents((events) => {
      for (const e of events) {
        const u = e.unitId !== undefined ? st().units.find((x) => x.id === e.unitId) : undefined;
        if (e.type === 'unitAttacked') { if (e.spotId === 'castle') log.castleHits += 1; else log.struckBuildings.push(e.spotId); }
        if (e.type === 'buildingDestroyed' && e.spotId !== 'castle') log.destroyed += 1;
        if (e.type === 'unitStruck') { if (u?.side === 'enemy') log.enemyBlowsAtUnits += 1; else log.ourBlows += 1; }
        if (e.type === 'unitUnstuck') log.unstuck += 1;
        if (e.type === 'kingFell') log.kingFell += 1;
        if (e.type === 'nightEnded') log.ended = { buildingsLost: e.buildingsLost, buildingPenalty: e.buildingPenalty, kingFalls: e.kingFalls, score: e.score, held: e.held };
      }
    });
    window.__march = { log, full, nearest: new Map(), passedIds: new Set() };
    // An enemy that came within a step of a living soldier and then went on towards the castle has walked past him.
    const watch = (s) => {
      // The castle is to be struck, not to fall: the night must come to its morning.
      const keep = s.buildings.castle;
      if (keep.hp < 80) keep.hp = 80;
      const men = s.units.filter((u) => u.soldier && u.hp > 0);
      for (const e of s.units) {
        if (e.side !== 'enemy' || e.hp <= 0) continue;
        const d = Math.min(Infinity, ...men.map((m) => Math.hypot(m.x - e.x, m.y - e.y)));
        const m = window.__march.nearest;
        const was = m.get(e.id) ?? { min: Infinity, x: e.x, y: e.y };
        if (d < was.min) m.set(e.id, { min: d, x: e.x, y: e.y });
        else if (was.min < 0.9 && Math.hypot(e.x - was.x, e.y - was.y) > 2.5) window.__march.passedIds.add(e.id);
      }
    };
    b.session.dispatch({ type: 'startNight' });
    // First to the thick of it, for the still.
    o.runUntil((s) => { watch(s); return s.phase !== 'night' || s.units.filter((u) => u.side === 'enemy' && u.hp > 0).length >= 8; }, 4000);
    window.__marchWatch = watch;
    return { phase: st().phase, enemies: st().units.filter((u) => u.side === 'enemy').length, postAt };
  }, built.at);
  check(seen.phase === 'night', `the night begins; ${seen.enemies} enemies are on the road`);
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(3600);
  await shot('02-whole-night');
  // Close to the squad on the road, as the enemies walk through it.
  await page.evaluate(() => {
    const o = window.__oplot;
    o.runUntil((s) => { window.__marchWatch(s); return s.phase !== 'night' || window.__march.passedIds.size >= 1; }, 6000);
  });
  // The camera goes in on the squad, from the whole land.
  await page.evaluate(() => { const o = window.__oplot; const m = o.state.units.find((u) => u.soldier && u.hp > 0); if (m) { const at = o.screenOfCell(m.x, m.y); o.game.battle.scene.camera.zoom(2.4, at.x, at.y); } });
  await page.waitForTimeout(1200);
  await shot('03-walking-past-the-squad');
  // The castle is struck on this land, and marked so; nothing else is.
  const marks = await page.evaluate(() => ({ alarms: [...(window.__oplot.game.battle.scene.alarms?.keys() ?? [])].filter((id) => id !== 'castle').length, holding: window.__oplot.game.battle.world.land.pinning === true }));
  const end = await page.evaluate(() => {
    const o = window.__oplot;
    const m0 = window.__march;
    // Until the castle has been struck a few times: with so little to defend it, that comes soon.
    o.runUntil((s) => { window.__marchWatch(s); return s.phase !== 'night' || (m0.log.castleHits >= 3 && m0.passedIds.size >= 1); }, 20_000);
    const struckAt = o.state.tick;
    // The rest of the night with the castle out of harm and the king led by the land's own bot: he clears the road's end.
    o.setInvulnerable(true);
    o.playBot('towers-mix', (s) => { window.__marchWatch(s); return s.phase !== 'night'; }, 60_000);
    const st = o.state, m = window.__march;
    const hurt = Object.values(st.buildings).filter((b) => b.spotId !== 'castle' && (b.hp < m.full[b.spotId] || b.ruined || b.fallen)).map((b) => b.spotId);
    const castle = st.buildings.castle;
    return { ...m.log, passed: m.passedIds.size, hurt, phase: st.phase, day: st.day, castleHp: castle.hp, castleFull: m.full.castle, men: st.units.filter((u) => u.soldier && u.hp > 0).length };
  });
  check(end.phase === 'day', `the night comes to its morning (${end.phase}, day ${end.day})`);
  check(end.struckBuildings.length === 0 && end.destroyed === 0 && end.hurt.length === 0, `no building but the castle was struck or lost health all night${end.struckBuildings.length + end.hurt.length ? `: ${[...new Set([...end.struckBuildings, ...end.hurt])].join(', ')}` : ''}`);
  // Where infantry holds enemies on the road, the held strike the blade that holds them; elsewhere on the march nobody is struck.
  if (marks.holding) check(end.kingFell === 0 && end.ourBlows > 0 && end.enemyBlowsAtUnits > 0, `the land holds: enemies held on the road struck those who held them (${end.enemyBlowsAtUnits} blows), the king did not fall; ours struck ${end.ourBlows} times`);
  else check(end.enemyBlowsAtUnits === 0 && end.kingFell === 0 && end.ourBlows > 0, `no enemy struck a soldier or the king (their blows at units: ${end.enemyBlowsAtUnits}); ours struck ${end.ourBlows} times`);
  check(end.passed >= 1, `${end.passed} enemies came within a step of a living soldier and walked on past him`);
  check(end.castleHits > 0, `the castle was struck ${end.castleHits} times (health ${Math.round(end.castleHp)} of ${end.castleFull} in the morning, mended or not)`);
  check(end.unstuck === 0, 'nobody got stuck');
  check(end.ended !== null && end.ended.buildingsLost === 0 && end.ended.buildingPenalty === 0, `the night's score counts no lost building: ${JSON.stringify(end.ended)}`);
  check(marks.alarms === 0, 'no building but the castle is marked as under attack');
  if (end.phase === 'day') {
    await page.waitForTimeout(700);
    const plaque = await page.evaluate(() => ({ text: document.querySelector('[data-testid="morning"]')?.innerText.replace(/\s+/g, ' ') ?? '', loss: document.querySelector('[data-testid="morning-loss"]')?.textContent ?? '' }));
    check(plaque.text.length > 0 && !/построек/.test(plaque.text), `the plaque of the morning says nothing of lost buildings: «${plaque.text}»`);
    await shot('04-morning');
  }
  // To the end, with the castle kept: the result speaks of the castle alone.
  const res = await page.evaluate(() => { const o = window.__oplot; o.playBot('towers-mix'); return o.state.phase; });
  await page.waitForSelector('[data-testid="result"]', { timeout: 8000 });
  await page.waitForTimeout(500);
  const result = await page.evaluate(() => ({ rule: document.querySelector('[data-testid="score-rule"]').textContent, losses: [...document.querySelectorAll('[data-testid="night-loss"]')].map((e) => e.textContent).join(' '), whole: document.querySelector('[data-testid="result"]').innerText }));
  check(/только его/.test(result.rule) && !/постройк/.test(result.rule) && !/построек/.test(result.losses), `the result (${res}) tells the rule of the land and no lost building: «${result.rule}»`);
  await shot('05-result');
  await context.close();
}

/** The bot of the land's own row plays it through, unseen: the game holds for ten nights of the march. */
async function botPlays(browser, url) {
  console.log('\nthe bot «towers-mix» on «Змеиная тропа», to the end');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'march-bot');
  await load(page, url, 'full', '&perks=default');
  await page.click(card('serpentine', 'play'));
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const o = window.__oplot;
    const log = { towerShots: 0, unstuck: 0, struck: 0, tar: 0 };
    o.game.battle.session.onEvents((events) => { for (const e of events) { if (e.type === 'buildingShot') log.towerShots += 1; if (e.type === 'unitUnstuck') log.unstuck += 1; if (e.type === 'unitAttacked' && e.spotId !== 'castle') log.struck += 1; } });
    const steps = o.playBot('towers-mix');
    const st = o.state;
    return { steps, phase: st.phase, day: st.day, scores: st.nightScores, perks: st.loadout.perks, built: Object.values(st.buildings).map((b) => `${b.variantId ?? b.kind}${b.level}`).sort(), ...log };
  });
  check(r.steps > 0 && (r.phase === 'won' || r.phase === 'lost'), `the bot plays the battle to its end in ${r.steps} steps: ${r.phase} on day ${r.day}, scores ${r.scores.join(', ')}`);
  check(r.built.some((b) => b.startsWith('tartower')) && r.built.some((b) => b.startsWith('arrowtower')), `it built towers of the land's plan, the tar tower among them, with the default perks (${r.perks.join(', ')}): ${r.built.join(' ')}`);
  check(r.struck === 0 && r.unstuck === 0 && r.towerShots > 0, `over the battle the towers shot ${r.towerShots} times, no building was struck, nobody got stuck`);
  console.log(`  (the row's goal in the balance run is 90% of victories; this one battle, seed ${SEED}: ${r.phase})`);
  await page.waitForSelector('[data-testid="result"]', { timeout: 8000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/march-desk-06-bot-result.png` });
  await context.close();
}

export async function march(browser, url) {
  await night(browser, url, false);
  await night(browser, url, true);
  await botPlays(browser, url);
}
