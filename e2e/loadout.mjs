// The perks: the screen where they are chosen, the way a loadout goes into a battle and stays with
// it, and what the player sees of his perks in the fight. At a desk and on a phone.
import { SHOTS, check, count, load, openPage, stateOf, stored } from './lib.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

/** What the game offers today, read from the game itself: the check names no perk the data may lose. */
const offeredOf = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const content = o.game.battle.world.content;
  const perks = Object.keys(content.mods).filter((id) => content.mods[id].kind === 'perk' && !o.hiddenPerks.includes(id));
  return { perks, limit: content.economy.loadoutLimits?.perks ?? null, defaults: content.economy.defaultLoadout?.perks ?? [] };
});

const textOf = (page, testId) => page.locator(`[data-testid="${testId}"]`).first().textContent();

/** The page without a loadout in its address, the loadouts closed: the game as it was. */
async function asBefore(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe loadouts closed: the battle as before (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `loadout-closed-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await load(page, url);
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  const s = await stateOf(page);
  check(s.screen === 'battle' && await count(page, 'loadout') === 0, '«В бой» starts the battle at once: no screen of perks');
  check(s.loadout.perks.length === 0 && s.loadout.mutations.length === 0 && !s.dev, 'the battle has no perks and is not marked as the developer\'s');
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  check(await count(page, 'battle-set') === 0, 'the pause says nothing of perks');
  await context.close();
}

/** A loadout named in the address: it goes into the battle, is named in the pause, and outlives a reload. */
async function fromAddress(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\na loadout from the address, and the bow in the fight (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `loadout-url-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await load(page, url, 'full', '&perks=royalBow');
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  let s = await stateOf(page);
  check(s.screen === 'battle' && s.loadout.perks.join() === 'royalBow', `the battle is played with the perk of the address (${s.loadout.perks.join()})`);
  check(s.dev === true && await count(page, 'dev-mark') === 1, 'where the loadouts are closed such a battle sets no record');
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  const line = await textOf(page, 'battle-set');
  check(line.includes('Королевский лук'), `the pause names the perk: «${line}»`);
  const fits = await page.locator('.pause').evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
  check(fits, 'the pause still fits without a scroll');
  await page.screenshot({ path: `${SHOTS}/loadout-${tag}-01-pause-with-perk.png` });
  await press('[data-testid="resume"]');

  // The castle's card names the damage of the volley, not of the rush.
  const castle = await page.evaluate(() => window.__oplot.screenOfSpot('castle'));
  if (touch) await page.touchscreen.tap(castle.x, castle.y); else await page.mouse.click(castle.x, castle.y);
  await page.waitForTimeout(400);
  const dmg = await count(page, 'dash-damage') === 1 ? await textOf(page, 'dash-damage') : '';
  check(dmg.includes('Залп'), `the castle's card tells of the volley: «${dmg}»`);
  await page.keyboard.press('Escape');

  // Night: the button is the volley; pressed with enemies near, the arrows fly.
  await page.evaluate(() => {
    const o = window.__oplot;
    window.__volleys = [];
    o.game.battle.session.onEvents((events) => { for (const e of events) if (e.type === 'abilityUsed') window.__volleys.push(e.ability); });
    o.setInvulnerable(true);
    o.runUntil((st) => {
      const king = st.units.find((u) => u.id === 0);
      return st.phase === 'night' && king !== undefined && st.units.some((u) => u.side === 'enemy' && Math.hypot(u.x - king.x, u.y - king.y) < 4.5);
    });
  });
  await page.waitForSelector('[data-testid="ability"]');
  const button = await page.locator('[data-testid="ability"]').evaluate((el) => ({ kind: el.dataset.ability, text: el.textContent }));
  check(button.kind === 'volley' && button.text.includes('Залп') && !button.text.includes('Натиск'), `the button of the ability is the volley: «${button.text}»`);
  s = await stateOf(page);
  const before = s.enemies;
  if (touch) await page.tap('[data-testid="ability"]'); else await page.keyboard.press('Space');
  await page.waitForTimeout(130);
  await page.screenshot({ path: `${SHOTS}/loadout-${tag}-02-battle-with-the-bow.png` });
  await page.waitForTimeout(500);
  const volleys = await page.evaluate(() => window.__volleys);
  s = await stateOf(page);
  check(volleys.length === 1 && volleys[0] === 'volley', `the press looses a volley (${volleys.join() || 'nothing'})`);
  check(s.cooldown > 0, `and the wait begins (${s.cooldown} steps); enemies ${before} → ${s.enemies}`);

  if (!touch) {
    // The battle saved by day comes back with its perk.
    await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'day' && st.day === 2));
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForSelector('[data-testid="continue"]', { timeout: 20_000 });
    await page.waitForFunction(() => window.__oplot !== undefined);
    await press('[data-testid="continue"]');
    await page.waitForTimeout(600);
    s = await stateOf(page);
    check(s.day === 2 && s.loadout.perks.join() === 'royalBow', 'after a reload «Продолжить» brings the battle back with its perk');
  }
  await context.close();
}

/** The screen of the perks, where the loadouts are open. */
async function screen(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe screen of the perks (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `loadout-screen-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/loadout-${tag}-${name}.png` });
  await load(page, url, 'full', '&loadout=1');
  const all = await offeredOf(page);
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(400);
  let s = await stateOf(page);
  check(s.screen === 'loadout' && (await stored(page)).battle === null, '«В бой» opens the screen; no battle has begun and nothing is stored yet');

  const seen = await page.evaluate(() => ({
    groups: [...document.querySelectorAll('[data-testid^="group-"]:not([data-testid="group-empty"])')].map((g) => g.dataset.testid.slice(6)),
    cards: [...document.querySelectorAll('[data-testid^="perk-"]:not([data-testid="perk-on"]):not([data-testid="perk-count"])')].map((c) => c.dataset.testid.slice(5)),
    on: [...document.querySelectorAll('.lo-card.is-on')].map((c) => c.dataset.testid.slice(5)),
    texts: [...document.querySelectorAll('.lo-card')].map((c) => ({ name: c.querySelector('.lo-name').textContent, desc: c.querySelector('.lo-desc').textContent })),
  }));
  check(seen.groups.slice(0, 4).join() === 'economy,king,army,fort', `four groups in their order: ${seen.groups.join(', ')}`);
  check(seen.cards.length === all.perks.length && all.perks.every((id) => seen.cards.includes(id)), `every perk of the game has its card: ${seen.cards.join(', ')}`);
  check(seen.texts.every((t) => /[А-Яа-я]/.test(t.name) && t.desc.length > 20), 'each card carries its name and what the perk does, in words');
  check(seen.on.slice().sort().join() === [...all.defaults].sort().join() || all.defaults.length > seen.on.length, `the screen opens with the default loadout of the game (${seen.on.join() || 'nothing'})`);

  // The size: the panel is whole on the screen, the page does not scroll, «В бой» is in sight.
  const measure = async (p, w, h) => {
    // On a phone the perks of one group are shown: the one with the most perks is the tightest.
    if (touch) {
      const widest = await p.evaluate(() => [...document.querySelectorAll('.lo-group')].sort((a, b) => b.querySelectorAll('.lo-card').length - a.querySelectorAll('.lo-card').length)[0].dataset.testid.slice(6));
      await p.tap(`[data-testid="tab-${widest}"]`);
      await p.waitForTimeout(150);
    }
    // The pictures of the icons come a moment after the screen itself.
    await p.evaluate(() => Promise.all([...document.querySelectorAll('.loadout img')].map((img) => img.decode().catch(() => {}))));
    const fit = await p.evaluate(() => {
      const r = (sel) => document.querySelector(sel).getBoundingClientRect();
      const panel = r('.loadout'), start = r('[data-testid="loadout-start"]'), back = r('[data-testid="loadout-back"]');
      const inside = (b) => b.left >= -0.5 && b.top >= -0.5 && b.right <= window.innerWidth + 0.5 && b.bottom <= window.innerHeight + 0.5;
      const groups = document.querySelector('.lo-groups');
      const shown = (el) => el.offsetParent !== null;
      const small = [...document.querySelectorAll('.lo-card .lo-desc')].filter(shown).map((el) => parseFloat(getComputedStyle(el).fontSize));
      const tap = [...document.querySelectorAll('.lo-card, .lo-tab, .lo-foot .btn')].filter(shown).map((el) => el.getBoundingClientRect()).every((b) => b.height >= 43.5 && b.width >= 43.5);
      // The painted icons: each loaded, within its square, and not over the text below it.
      const icons = [...document.querySelectorAll('.lo-card')].filter(shown).map((card) => {
        const img = card.querySelector('[data-testid="painted-icon"] img');
        if (!img) return null;
        const i = img.getBoundingClientRect(), d = card.querySelector('.lo-desc').getBoundingClientRect();
        return img.complete && img.naturalWidth > 0 && i.width <= 48.5 && i.height <= 48.5 && i.bottom <= d.top + 0.5;
      });
      const emblems = [...document.querySelectorAll('[data-testid="emblem"]')].filter(shown).every((img) => img.complete && img.naturalWidth > 0);
      return {
        icons: icons.length > 0 && icons.every((x) => x === true), emblems,
        panel: inside(panel), start: inside(start), back: inside(back), page: document.scrollingElement.scrollHeight <= window.innerHeight + 1,
        scrolls: groups.scrollHeight > groups.clientHeight + 1, font: Math.min(...small), cards: small.length, tap,
      };
    });
    check(fit.panel && fit.start && fit.back && fit.page, `${w}×${h}: the panel, «Назад» and «В бой» are whole on the screen; the page does not scroll`);
    check(fit.icons && fit.emblems, `${w}×${h}: every perk in sight has its painted icon in its square above the text, the groups their emblems`);
    check(!fit.scrolls, `${w}×${h}: the perks are in sight without a scroll inside the panel`);
    check(fit.cards > 0 && fit.font >= 13 && fit.tap, `${w}×${h}: the texts of ${fit.cards} perks are at least 13 points (${fit.font}), everything pressed is at least 44 points`);
  };
  const sizes = touch ? [[844, 390], [844, 340], [667, 375]] : [[1330, 800], [1330, 700]];
  await measure(page, ...sizes[0]);
  for (const [w, h] of sizes.slice(1)) {
    // A page of its own for each size: a phone's page has gone full screen and cannot be resized.
    const c = await browser.newContext({ ...(touch ? PHONE : DESK), viewport: { width: w, height: h } });
    const p = await openPage(c, `loadout-size-${w}x${h}`);
    await load(p, url, 'full', '&loadout=1');
    await (touch ? p.tap('[data-testid="land-greenford"] [data-testid="play"]') : p.click('[data-testid="land-greenford"] [data-testid="play"]'));
    await p.waitForSelector('[data-testid="loadout"]');
    await p.waitForTimeout(300);
    await measure(p, w, h);
    if (touch) await p.screenshot({ path: `${SHOTS}/loadout-${tag}-03b-perks-screen-${w}x${h}.png` });
    await c.close();
  }
  await shot('03-perks-screen');

  // Choosing. On a phone a group is opened by its tab first.
  const byGroup = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.lo-group')].map((g) => [
    g.dataset.testid.slice(6), [...g.querySelectorAll('.lo-card')].map((c) => c.dataset.testid.slice(5)),
  ])));
  const take = async (group, id) => {
    if (touch) await press(`[data-testid="tab-${group}"]`);
    await press(`[data-testid="perk-${id}"]`);
    await page.waitForTimeout(120);
  };
  const chosen = () => page.evaluate(() => [...document.querySelectorAll('.lo-card.is-on')].map((c) => c.dataset.testid.slice(5)));
  // Start from nothing: whatever the default loadout holds is let go.
  for (const [group, ids] of Object.entries(byGroup)) for (const id of ids) if ((await chosen()).includes(id)) await take(group, id);
  check((await chosen()).length === 0 && (await textOf(page, 'perk-count')).includes('0'), `everything can be let go: «${await textOf(page, 'perk-count')}»`);
  const empty = Object.entries(byGroup).filter(([, ids]) => ids.length === 0).map(([g]) => g);
  if (empty.length > 0) {
    if (touch) await press(`[data-testid="tab-${empty[0]}"]`);
    await page.waitForTimeout(150);
    const said = await page.locator(`[data-testid="group-${empty[0]}"] [data-testid="group-empty"]`).isVisible();
    check(said, `a group without perks yet (${empty.join(', ')}) says so and is not a hole`);
    await shot('04-empty-group');
  }
  const picks = [];
  for (const [group, ids] of Object.entries(byGroup)) {
    if (ids.length === 0 || (all.limit !== null && picks.length >= all.limit)) continue;
    await take(group, ids[0]);
    picks.push(ids[0]);
    if (ids.length > 1) {
      // Another of the same group takes its place: one of a group.
      await take(group, ids[1]);
      const now = await chosen();
      check(now.includes(ids[1]) && !now.includes(ids[0]), `${group}: taking «${ids[1]}» puts «${ids[0]}» down — one perk of a group`);
      picks[picks.length - 1] = ids[1];
    }
  }
  const marks = await page.locator('[data-testid="perk-on"]').count();
  check((await chosen()).slice().sort().join() === [...picks].sort().join() && marks === picks.length, `chosen: ${picks.join(', ')}; each is marked in words, not by colour alone`);
  if (touch) {
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.lo-tab:not([data-testid="tab-mutations"])')].map((t) => t.querySelector('small').textContent));
    check(tabs.filter((t) => t !== 'не выбран').length === picks.length, `the row of tabs says what is taken in each group: ${tabs.join(' | ')}`);
  }
  await shot('05-perks-chosen');

  // Back: nothing has changed.
  if (touch) await press('[data-testid="loadout-back"]'); else await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  s = await stateOf(page);
  check(s.screen === 'lands' && await count(page, 'loadout') === 0 && (await stored(page)).battle === null, `${touch ? '«Назад»' : 'Esc'} goes back to the lands; no battle, nothing stored`);
  check(JSON.parse((await stored(page)).meta ?? '{}').lastLoadout === undefined, 'and no choice is written down');

  // Again, and into battle.
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="loadout"]');
  for (const [group, ids] of Object.entries(byGroup)) for (const id of ids) if ((await chosen()).includes(id) !== picks.includes(id)) await take(group, id);
  if (touch) await press('[data-testid="loadout-start"]'); else await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  s = await stateOf(page);
  const inOrder = all.perks.filter((id) => picks.includes(id));
  check(s.screen === 'battle' && s.loadout.perks.join() === inOrder.join(), `${touch ? '«В бой»' : 'Enter'} starts the battle with the perks chosen, in the order of the data: ${s.loadout.perks.join(', ')}`);
  check(!s.dev && await count(page, 'dev-mark') === 0, 'a battle with perks chosen on the screen sets records');
  const meta = JSON.parse((await stored(page)).meta ?? '{}');
  check((meta.lastLoadout?.perks ?? []).join() === inOrder.join(), 'the choice is remembered');
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  const line = await textOf(page, 'battle-set');
  check(await page.locator('.pause').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `the pause names the perks and fits: «${line}»`);
  await shot('06-pause-with-perks');

  // To the lands and into a new battle: the screen opens with the last choice; one press starts it.
  await press('[data-testid="pause-to-lands"]');
  await page.waitForSelector('[data-testid="lands"]');
  const kept = (await stored(page)).battle;
  await press('[data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  check((await chosen()).slice().sort().join() === [...picks].sort().join(), 'the screen opens with the last choice');
  check((await stored(page)).battle === kept, 'the battle left unfinished is not touched while the screen is open');
  if (touch) await press('[data-testid="loadout-start"]'); else await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  s = await stateOf(page);
  check(s.screen === 'battle' && s.day === 1 && s.loadout.perks.join() === inOrder.join(), 'one press and the new battle is on, with the same perks');

  if (!touch) {
    // «Ещё раз» repeats the loadout of the battle just played.
    await page.evaluate(() => window.__oplot.runUntil(() => false));
    await page.waitForSelector('[data-testid="result"]');
    check((await textOf(page, 'battle-set')).length > 0, 'the result names the perks of the battle');
    await page.waitForTimeout(1000);
    // «Ещё раз» opens the screen with the loadout of the battle picked; Enter plays it again.
    await press('[data-testid="again"]');
    await page.waitForSelector('[data-testid="loadout"]');
    check((await chosen()).slice().sort().join() === [...picks].sort().join(), '«Ещё раз» opens the screen of the perks with the perks of the battle picked');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    s = await stateOf(page);
    check(s.screen === 'battle' && s.day === 1 && s.loadout.perks.join() === inOrder.join() && !s.dev, 'and Enter starts a battle with the same perks');
    // «Как играть» tells of the perks where they are open.
    await press('[data-testid="pause-button"]');
    await press('[data-testid="pause-help"]');
    await page.waitForSelector('[data-testid="help"]');
    check(await count(page, 'help-loadout') === 1, '«Как играть» tells of the perks');
  }
  await context.close();
}

/** A player who has played without ever seeing the screen is shown it by «Ещё раз»; a bad stored choice does no harm. */
async function edges(browser, url) {
  console.log('\nthe edges of the loadout');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'loadout-edges');
  // The first battle gives the lessons and skips the screen.
  await load(page, url, 'full', '&loadout=1&tutorial=1');
  const all = await offeredOf(page);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(700);
  let s = await stateOf(page);
  check(s.screen === 'battle' && await count(page, 'tutorial') >= 1, 'the first battle, with the lessons, starts without the screen');
  check(s.loadout.perks.length === 0, `it is played without perks (${s.loadout.perks.join() || 'none'}): a beginner is not shown what he never chose`);
  check(JSON.parse((await stored(page)).meta ?? '{}').lastLoadout === undefined, 'no choice is written down for it');
  await page.evaluate(() => window.__oplot.runUntil(() => false));
  await page.waitForSelector('[data-testid="result"]');
  await page.waitForTimeout(1000);
  await page.click('[data-testid="again"]');
  await page.waitForSelector('[data-testid="loadout"]');
  s = await stateOf(page);
  check(s.screen === 'loadout' && await count(page, 'result') === 0, '«Ещё раз» after it shows the screen of the perks: the player has not seen it yet');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  s = await stateOf(page);
  check(s.screen === 'battle' && s.day === 1 && s.phase === 'day', 'Enter there starts the new battle');

  // A stored choice the game no longer knows.
  await page.evaluate((id) => {
    const meta = JSON.parse(localStorage.getItem('oplot.meta') ?? '{"version":2,"records":{},"settings":{}}');
    meta.lastLoadout = { perks: ['goneForGood', id, 'hourglass'], mutations: ['hourglass'] };
    meta.settings.tutorialDone = true;
    localStorage.setItem('oplot.meta', JSON.stringify(meta));
    localStorage.removeItem('oplot.battle');
  }, all.perks[0]);
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined);
  await page.waitForSelector('[data-testid="lands"]');
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="loadout"]');
  const on = await page.evaluate(() => [...document.querySelectorAll('.lo-card.is-on')].map((c) => c.dataset.testid.slice(5)));
  check(on.join() === all.perks[0], `a stored choice with perks the game does not know opens without them (${on.join()})`);
  await context.close();

  // An address the game refuses.
  const c2 = await browser.newContext(DESK);
  const p2 = await openPage(c2, 'loadout-refused');
  await load(p2, url, 'full', '&perks=nope');
  const notice = await p2.locator('[data-testid="notice"]').allTextContents();
  check(notice.some((n) => n.includes('Набор из адреса не принят')), `a loadout the game refuses is said on the lands: «${notice.join(' / ')}»`);
  await p2.click('[data-testid="land-greenford"] [data-testid="play"]');
  await p2.waitForTimeout(600);
  s = await stateOf(p2);
  check(s.screen === 'battle' && s.loadout.perks.length === 0, 'and the battle is played without perks');
  const bad = await p2.evaluate(() => {
    const before = localStorage.getItem('oplot.battle');
    const problem = window.__oplot.playWith('greenford', { perks: ['nope'], mutations: [] });
    return { problem, same: localStorage.getItem('oplot.battle') === before };
  });
  check(typeof bad.problem === 'string' && bad.same, `a battle asked for with a bad loadout is refused and the stored battle stays (${bad.problem})`);
  await c2.close();

  // The player's own page: the switch is open. The address is not read; the first battle, with the lessons, plays
  // the default loadout without the screen; afterwards «В бой» opens the screen.
  const c3 = await browser.newContext(DESK);
  const p3 = await openPage(c3, 'loadout-player');
  await p3.goto(`${url}/?perks=royalBow`);
  await p3.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
  await p3.waitForTimeout(2500);
  await p3.click('[data-testid="land-greenford"] [data-testid="play"]');
  await p3.waitForTimeout(900);
  const saved = JSON.parse((await stored(p3)).battle ?? 'null');
  check(await count(p3, 'loadout') === 0 && await count(p3, 'tutorial') >= 1 && saved !== null && saved.dev === false,
    'the player\'s page: the first battle begins at once, with its lessons, and sets records');
  check(saved !== null && saved.save.loadout.perks.length === 0, `it is played without perks, whatever the address says (${saved?.save.loadout.perks.join() || 'none'})`);
  await p3.click('[data-testid="tutorial-skip"]').catch(() => {});
  await p3.click('[data-testid="pause-button"]');
  await p3.click('[data-testid="pause-to-lands"]');
  await p3.waitForSelector('[data-testid="lands"]');
  await p3.click('[data-testid="new-battle"]');
  await p3.waitForSelector('[data-testid="loadout"]');
  check(await count(p3, 'loadout') === 1, 'after the lessons «Новый бой» on the player\'s page opens the screen of the perks');
  await c3.close();
}

/** Plays on, shown, until `done` says so or the battle ends; by day the night is started. */
const playShown = (page, what) => page.evaluate(async (want) => {
  const o = window.__oplot;
  let news = null;
  const done = () => (want === 'returned' ? window.__seen.returned > 0 : window.__seen.fired.length > 0 && news !== null);
  for (let i = 0; i < 4000 && !done(); i += 1) {
    const st = o.state;
    if (st.phase === 'won' || st.phase === 'lost') break;
    if (st.phase === 'day') {
      if (want === 'returned') {
        // The squad of the west barracks holds the west road on the first night, and on the second goes to the east
        // road, where the night comes from: it falls there, far from its barracks, which stands to take the men back.
        const land = o.game.battle.world.land;
        const gate = land.gates.find((g) => g.id === (st.day === 1 ? 'west' : 'east'));
        const squads = Object.keys(st.squads);
        o.game.battle.session.dispatch({ type: 'squadHold', squads, x: gate.x < land.width / 2 ? gate.x + 4 : gate.x - 4, y: gate.y + 0.5 });
        o.game.battle.runWith((x) => (x.tick > 600 ? null : []), 700);
      }
      o.runUntil((x) => x.phase === 'night');
    }
    o.stepShown(want === 'returned' ? 12 : 30, null);
    await new Promise((r) => requestAnimationFrame(() => r()));
    const el = document.querySelector('[data-testid="news"]');
    if (news === null && el && el.textContent.includes('Последний рубеж')) news = el.textContent;
  }
  return { ...window.__seen, news, phase: o.state.phase, day: o.state.day };
}, what);

const listen = (page) => page.evaluate(() => {
  window.__seen = { returned: 0, fired: [], at: null };
  window.__oplot.game.battle.session.onEvents((events) => {
    for (const e of events) {
      if (e.type === 'soldierReturned') { window.__seen.returned += 1; window.__seen.at = { x: e.x, y: e.y }; }
      if (e.type === 'modTriggered') window.__seen.fired.push(e.modId);
    }
  });
});

/** What the other two perks show in the fight: the soldier who comes back, the castle that holds. */
async function inTheFight(browser, url) {
  console.log('\nthe perks in the fight');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'loadout-fight');
  await load(page, url, 'full', '&perks=reserve');
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(600);
  // One barracks of infantry, the western one; the castle cannot fall, so the night lasts until the men are back.
  const built = await page.evaluate(() => {
    const o = window.__oplot;
    const battle = o.game.battle;
    const variant = battle.world.content.buildings.infantry.variants[0].id;
    o.giveGold(60);
    o.setInvulnerable(true);
    const land = battle.world.land;
    const spot = land.spots.filter((s) => s.kind === 'infantry').sort((p, q) => p.x - q.x)[0].id;
    return { ok: o.game.battle.session.dispatch({ type: 'build', spotId: spot, variantId: variant }).ok, spot };
  });
  check(built.ok, `the barracks are built (${built.spot})`);
  await listen(page);
  const back = await playShown(page, 'returned');
  check(back.returned > 0, `«Резерв»: a fallen soldier came back (night ${back.day})`);
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${SHOTS}/loadout-desk-07-soldier-returned.png` });
  await context.close();

  const c2 = await browser.newContext(DESK);
  const p2 = await openPage(c2, 'loadout-last-stand');
  await load(p2, url, 'full', '&perks=lastStand');
  await p2.click('[data-testid="land-greenford"] [data-testid="play"]');
  await p2.waitForTimeout(600);
  await listen(p2);
  const held = await playShown(p2, 'fired');
  check(held.fired.includes('lastStand'), `«Последний рубеж»: the castle lived through the blow (night ${held.day})`);
  check(held.news !== null, `and the player is told in one line: «${held.news}»`);
  await p2.screenshot({ path: `${SHOTS}/loadout-desk-08-last-stand.png` });
  await c2.close();

  // «Ссуда»: more gold at the start, and the morning says what it takes — as a line of its own, never as «+-2».
  const c3 = await browser.newContext(DESK);
  const p3 = await openPage(c3, 'loadout-loan');
  await load(p3, url, 'full', '&perks=loan');
  const plain = await p3.evaluate(() => window.__oplot.game.battle.world.content.economy.startGold);
  await p3.click('[data-testid="land-greenford"] [data-testid="play"]');
  await p3.waitForTimeout(600);
  const g0 = (await stateOf(p3)).gold;
  check(g0 > plain, `«Ссуда»: the battle starts with more gold (${plain} → ${g0})`);
  await p3.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.runUntil((st) => st.phase === 'day' && st.day === 2); });
  await p3.waitForSelector('[data-testid="morning"]');
  const plaque = await p3.locator('[data-testid="morning"]').textContent();
  const lines = await p3.locator('[data-testid="morning-perk"]').allTextContents();
  check(lines.length === 1 && /Ссуда −\d+ \(ещё \d+ утр[ао]?\)$/.test(lines[0].trim()) && !plaque.includes('+-') && !plaque.includes('+−'), `the morning tells what the loan took in a line of its own: «${lines.join(' / ')}»`);
  await p3.screenshot({ path: `${SHOTS}/loadout-desk-09-morning-with-loan.png` });
  await c3.close();
}

/** «Хозяйство»: a third choice on the mill's and the mine's card, with a stand-in picture; the deep mine's own hounds in the scouts' list. */
async function farming(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe third variants («Хозяйство») (${tag})`);
  for (const perks of ['', 'farming']) {
    const context = await browser.newContext(touch ? PHONE : DESK);
    const page = await openPage(context, `loadout-farming-${tag}`);
    await load(page, url, 'full', perks ? `&perks=${perks}` : '');
    const has = await page.evaluate(() => Object.hasOwn(window.__oplot.game.battle.world.content.mods, 'farming'));
    if (!has) { console.log('  (the game has no «Хозяйство» yet)'); await context.close(); return; }
    await (touch ? page.tap('[data-testid="land-greenford"] [data-testid="play"]') : page.click('[data-testid="land-greenford"] [data-testid="play"]'));
    await page.waitForTimeout(700);
    const facts = await page.evaluate(() => {
      const o = window.__oplot;
      const c = o.game.battle.world.content;
      const land = o.game.battle.world.land;
      o.giveGold(60);
      // The whole land in sight: every plot can be pressed.
      o.game.battle.overview();
      return Object.fromEntries(['mill', 'mine'].map((kind) => [kind, {
        spot: land.spots.find((sp) => sp.kind === kind).id, open: c.buildings[kind].variants.filter((v) => !v.locked).length, all: c.buildings[kind].variants.length,
        locked: c.buildings[kind].variants.filter((v) => v.locked).map((v) => v.id),
      }]));
    });
    await page.waitForTimeout(1500);
    for (const kind of ['mill', 'mine']) {
      const f = facts[kind];
      const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), f.spot);
      if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await page.waitForSelector(`[data-testid="card"][data-spot="${f.spot}"]`);
      await page.waitForTimeout(700);
      const card = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="card"]');
        const r = el.getBoundingClientRect();
        const offers = [...el.querySelectorAll('[data-testid^="build-"]')];
        return {
          n: offers.length, whole: r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.right <= window.innerWidth + 0.5,
          reach: offers.every((b) => { const q = b.getBoundingClientRect(); return q.height > 0; }), scrolls: el.scrollHeight > el.clientHeight + 1,
          badges: el.querySelectorAll('[data-testid="pic-badge"]').length, pics: [...el.querySelectorAll('.pic img')].filter((i) => i.complete && i.naturalWidth > 0).length,
        };
      });
      if (!perks) check(card.n === f.open && card.badges === 0, `without the perk the ${kind}'s card offers ${card.n} variants: the locked ones (${f.locked.join()}) are not there`);
      else {
        check(card.n === f.all && card.whole, `with the perk the ${kind}'s card offers ${card.n} variants and is whole on the screen${card.scrolls ? ' (it scrolls inside)' : ''}`);
        check(card.pics === f.all, `every variant has a picture (${card.pics}); ${card.badges} of them borrowed, with a badge`);
        await page.screenshot({ path: `${SHOTS}/loadout-${tag}-10-card-${kind}-three-variants.png` });
      }
      await page.keyboard.press('Escape');
      if (touch) await page.evaluate(() => window.__oplot.game.battle.closeCard());
      await page.waitForTimeout(200);
    }
    if (perks) {
      // Both third variants on the field, each at level 1 and at level 3, by day with the whole land in sight.
      const stood = await page.evaluate((f) => {
        const o = window.__oplot;
        o.giveGold(3000);
        const b = o.game.battle;
        const d = (cmd) => b.session.dispatch(cmd).ok;
        const land = b.world.land;
        const out = [];
        const castle = b.world.content.buildings.castle.variants[0].id;
        d({ type: 'upgrade', spotId: 'castle', variantId: castle });
        d({ type: 'upgrade', spotId: 'castle' });
        for (const kind of ['mill', 'mine']) {
          const variant = f[kind].locked[0];
          if (!variant) continue;
          land.spots.filter((sp) => sp.kind === kind).slice(0, 2).forEach((sp, i) => {
            let ok = d({ type: 'build', spotId: sp.id, variantId: variant });
            if (i === 1) { ok = d({ type: 'upgrade', spotId: sp.id }) && ok; ok = d({ type: 'upgrade', spotId: sp.id }) && ok; }
            out.push({ spot: sp.id, variant, level: o.state.buildings[sp.id]?.level ?? 0, ok });
          });
        }
        b.closeCard();
        b.overview();
        return out;
      }, facts);
      await page.waitForTimeout(1800);
      const own = await page.evaluate(() => { const a = window.__oplot.art(); return a.failed ?? []; });
      check(stood.length > 0 && stood.every((x) => x.ok) && stood.some((x) => x.level === 3) && stood.some((x) => x.level === 1),
        `the third variants stand at level 1 and at level 3: ${stood.map((x) => `${x.variant} ${x.spot} lvl ${x.level}`).join(', ')}${own.length ? ` (pictures failed: ${own.join()})` : ''}`);
      await page.screenshot({ path: `${SHOTS}/loadout-${tag}-12-day-with-third-variants.png` });
    }
    if (perks && !touch && facts.mine.locked.length > 0) {
      // The deep mine: its own pack is counted by the scouts the moment it is built, and named as the mine's.
      const facts2 = await page.evaluate(() => {
        const o = window.__oplot;
        const rows = [...document.querySelectorAll('[data-testid="scout"] [data-gate]')].map((r) => `${r.dataset.gate}: ${r.querySelector('.scout-foes')?.textContent ?? r.textContent}`);
        const sched = o.game.battle.surges.flatMap((s) => s.groups ?? []);
        return { rows, n: sched.length };
      });
      const bound = await page.locator('[data-testid="scout-bound"]').allTextContents();
      check(bound.length >= 1 && bound.every((b) => /\d+ × гонч/.test(b)), `the scouts say which hounds come because of the deep mine: «${bound.join(' / ')}» (the night: ${facts2.rows.join(' | ')})`);
      await page.screenshot({ path: `${SHOTS}/loadout-desk-11-deep-mine.png` });
    }
    await context.close();
  }
}

/**
 * A group's frame always holds its cards, on every land and in every window: the land of the march,
 * whose cards carry «на этой земле не действует», is the worst of them. Where the window is too low
 * the row of groups scrolls, frames and cards together.
 */
async function frames(browser, url) {
  console.log('\nthe frames of the groups hold their cards, in every window');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'loadout-frames');
  await load(page, url, 'full', '&loadout=1');
  const widths = [1000, 1100, 1280, 1330, 1440], heights = [600, 700, 800, 900];
  for (const land of ['greenford', 'stonepass', 'serpentine']) {
    await page.setViewportSize({ width: 1330, height: 800 });
    await page.click(`[data-testid="land-${land}"] [data-testid="play"]`);
    await page.waitForSelector('[data-testid="loadout"]');
    // As in the owner's picture: «Орден» taken, and two mutations.
    await page.evaluate(() => { for (const id of ['perk-order', 'mutation-horde', 'mutation-hardened']) { const el = document.querySelector(`[data-testid="${id}"]`); if (el && !el.classList.contains('is-on')) el.click(); } });
    await page.waitForTimeout(200);
    const bad = [];
    let scrolled = 0, pills = 0;
    for (const w of widths) for (const h of heights) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(120);
      const s = await page.evaluate(() => {
        const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const out = [];
        const row = document.querySelector('.lo-groups');
        for (const g of [...document.querySelectorAll('.lo-group')].filter(shown)) {
          const a = g.getBoundingClientRect();
          for (const c of [...g.querySelectorAll('.lo-card')].filter(shown)) {
            const b = c.getBoundingClientRect();
            if (b.left < a.left - 0.5 || b.right > a.right + 0.5 || b.top < a.top - 0.5 || b.bottom > a.bottom + 0.5) out.push(`${c.dataset.testid} out of ${g.dataset.testid} by ${Math.round(Math.max(b.bottom - a.bottom, a.top - b.top, b.right - a.right, a.left - b.left))}`);
            if (c.scrollWidth > c.clientWidth + 1) out.push(`${c.dataset.testid} is cut`);
          }
          // A frame reaches to the foot of what the row scrolls over, no further and no less.
          if (row && a.bottom - row.getBoundingClientRect().top + row.scrollTop > row.scrollHeight + 0.5) out.push(`${g.dataset.testid} runs past the row`);
        }
        const panel = document.querySelector('[data-testid="loadout"]').getBoundingClientRect();
        const start = document.querySelector('[data-testid="loadout-start"]').getBoundingClientRect();
        if (panel.top < -0.5 || panel.bottom > innerHeight + 0.5 || panel.left < -0.5 || panel.right > innerWidth + 0.5) out.push('the panel is off the screen');
        if (start.bottom > innerHeight + 0.5 || start.height < 30) out.push('«В бой» is off the screen');
        if (document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1) out.push('the page itself scrolls');
        // Scrolled to its foot, the last card of every group is in sight inside the row.
        let foot = true;
        if (row && row.scrollHeight > row.clientHeight + 1) {
          row.scrollTop = row.scrollHeight;
          const r = row.getBoundingClientRect();
          foot = [...document.querySelectorAll('.lo-group')].filter(shown).every((g) => { const cards = [...g.querySelectorAll('.lo-card')].filter(shown); const last = cards[cards.length - 1]; return !last || last.getBoundingClientRect().bottom <= r.bottom + 0.5; });
          row.scrollTop = 0;
        }
        if (!foot) out.push('the last cards cannot be scrolled into sight');
        return { out, scrolls: row ? row.scrollHeight > row.clientHeight + 1 : false, pills: [...document.querySelectorAll('[data-testid="idle-here"]')].filter(shown).length, muts: [...document.querySelectorAll('[data-testid="mutations"]')].filter(shown).length };
      });
      for (const o of s.out) bad.push(`${w}×${h}: ${o}`);
      if (s.muts === 0) bad.push(`${w}×${h}: the mutations are not on the screen`);
      scrolled += s.scrolls ? 1 : 0;
      pills = Math.max(pills, s.pills);
      if (land === 'serpentine' && ((w === 1000 && h === 600) || (w === 1000 && h === 900) || (w === 1280 && h === 700))) await page.screenshot({ path: `${SHOTS}/loadout-frames-${land}-${w}x${h}.png` });
    }
    check(bad.length === 0, `«${land}»: in ${widths.length * heights.length} windows from 1000×600 to 1440×900 every card lies inside its group's frame, nothing is cut or off the screen (${pills} cards marked as idle here; the row of groups scrolls in ${scrolled} of them)${bad.length ? ` — ${bad.slice(0, 6).join('; ')}${bad.length > 6 ? ` … ${bad.length} in all` : ''}` : ''}`);
    if (land === 'serpentine') {
      const order = await page.evaluate(() => { const c = document.querySelector('[data-testid="perk-order"]'); return c ? { off: c.querySelector('[data-testid="off-here"]') !== null, on: c.classList.contains('is-on'), locks: c.querySelector('[data-testid="locked-list"]') !== null, opens: c.querySelector('[data-testid="opened-list"]') !== null } : null; });
      check(order !== null && order.off && !order.on && !order.locks && !order.opens, `on the land that switches «Орден» off its card says so, is not taken by a press, and does not say that it forbids the towers or opens the houses (${JSON.stringify(order)})`);
      // The words of the mutation under the pointer have a row of their own: they lie on no card.
      await page.setViewportSize({ width: 1000, height: 600 });
      await page.hover('[data-testid="mutation-hardened"]');
      await page.waitForTimeout(200);
      const words = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="mutation-told"]');
        if (!el) return { text: '', clear: false, inside: false };
        const d = el.getBoundingClientRect();
        const row = document.querySelector('.lo-groups').getBoundingClientRect();
        const panel = document.querySelector('.loadout').getBoundingClientRect();
        const start = document.querySelector('[data-testid="loadout-start"]').getBoundingClientRect();
        return { text: el.textContent.trim().slice(0, 60), clear: d.top >= row.bottom - 0.5, inside: d.height > 10 && d.bottom <= panel.bottom + 0.5 && d.right <= start.left + 0.5 && el.scrollWidth <= el.clientWidth + 1 };
      });
      check(words.clear && words.inside, `the words of a mutation under the pointer stand in the foot of the panel, on no card and clear of «В бой» («${words.text}…»)`);
      await page.screenshot({ path: `${SHOTS}/loadout-frames-serpentine-1000x600-mutation-told.png` });
    } else {
      const order = await page.evaluate(() => document.querySelector('[data-testid="perk-order"] [data-testid="locked-list"]') !== null);
      check(order, 'elsewhere the card of «Орден» says what it forbids');
    }
    await page.setViewportSize({ width: 1330, height: 800 });
    await page.click('[data-testid="loadout-back"]');
    await page.waitForSelector('[data-testid="loadout"]', { state: 'detached' });
  }
  // A loadout kept from another land with the perk this land switches off: the screen opens without it and says so once.
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('oplot.meta') ?? '{"version":2,"records":{},"settings":{}}'); m.lastLoadout = { perks: ['banner', 'order'], mutations: [] }; localStorage.setItem('oplot.meta', JSON.stringify(m)); });
  await load(page, url, 'full', '&loadout=1');
  await page.click('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  let kept = await page.evaluate(() => ({ on: [...document.querySelectorAll('.lo-card.is-on')].map((c) => c.dataset.testid.slice(5)), said: (() => { const d = document.querySelector('[data-testid="off-dropped"]'); return d && d.getBoundingClientRect().height > 0 ? d.textContent : ''; })() }));
  check(kept.on.join() === 'banner' && /Орден/.test(kept.said) && /выключен/.test(kept.said), `a loadout that carried «Орден» opens there without it (${kept.on.join(', ')}) and says so in sight, whatever lies under the pointer: «${kept.said}»`);
  await page.screenshot({ path: `${SHOTS}/loadout-frames-serpentine-dropped.png` });
  await page.click('[data-testid="perk-banner"]');
  await page.click('[data-testid="perk-banner"]');
  await page.waitForTimeout(150);
  kept = await page.evaluate(() => ({ on: [...document.querySelectorAll('.lo-card.is-on')].map((c) => c.dataset.testid.slice(5)), said: document.querySelector('[data-testid="off-dropped"]')?.textContent ?? '' }));
  check(kept.said === '', 'said once: after the first press the line is gone');
  await page.click('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  const perks = await page.evaluate(() => window.__oplot.state.loadout.perks);
  check(!perks.includes('order') && perks.includes('banner'), `the battle begins without it: ${perks.join(', ')}`);
  await context.close();
}

export async function loadout(browser, url) {
  await frames(browser, url);
  for (const touch of [false, true]) await farming(browser, url, touch);
  for (const touch of [false, true]) {
    await asBefore(browser, url, touch);
    await fromAddress(browser, url, touch);
    await screen(browser, url, touch);
  }
  await edges(browser, url);
  await inTheFight(browser, url);
}
