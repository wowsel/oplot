// A squad that falls is named by the house it was of, not by the spot the house stands on: on the
// serpentine both barracks spots take either house, and shieldbearers built on the archers' spot are
// shieldbearers when they fall — in both languages. And the empty spots that take both wear one
// mark, neither a bow nor a shield.
import { SHOTS, check, load, openPage } from './lib.mjs';

async function one(browser, url, lang) {
  console.log(`\na fallen squad is named by its house (${lang})`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await openPage(context, `fallen-${lang}`);
  await load(page, url, 'full', `&lang=${lang}`);
  await page.click('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(500);
  // The spots that take both houses, by the land's data; each gets the house of the other kind.
  const plan = await page.evaluate(() => {
    const o = window.__oplot, world = o.game.battle.world;
    const both = world.land.spots.filter((s) => (s.kind === 'infantry' || s.kind === 'archers') && (s.also ?? []).some((k) => k !== s.kind && (k === 'infantry' || k === 'archers')));
    const house = (kind) => world.content.buildings[kind].variants.filter((v) => v.squad && !v.locked);
    // The owner's own case: shieldbearers, where the game has them open; else the first house of infantry.
    const shields = house('infantry').find((v) => v.id === 'shieldbearers') ?? house('infantry')[0];
    const bows = house('archers')[0];
    const onBows = both.find((s) => s.kind === 'archers'), onShields = both.find((s) => s.kind === 'infantry');
    return {
      marks: both.map((s) => s.id),
      builds: [onBows && { spot: onBows.id, own: 'archers', variant: shields.id, kind: 'infantry' }, onShields && { spot: onShields.id, own: 'infantry', variant: bows.id, kind: 'archers' }].filter(Boolean),
    };
  });
  check(plan.builds.length === 2, `the land has a spot of each kind that takes the other house too (${plan.marks.join(', ')})`);
  if (plan.builds.length < 2) { await context.close(); return; }
  // The empty spots that take both wear one and the same mark.
  await page.waitForTimeout(600);
  const marks = await page.evaluate((ids) => { const v = window.__oplot.game.battle.scene; return ids.map((id) => v.spotMarkOf(id)); }, plan.marks);
  check(marks.every((m) => m === 'barracks'), `each of them wears the mark of a barracks, neither a bow nor a shield: ${marks.join(', ')}`);
  await page.screenshot({ path: `${SHOTS}/fallen-${lang}-01-marks.png` });
  const names = await page.evaluate((list) => {
    const o = window.__oplot;
    o.giveGold(500);
    for (const b of list) o.game.battle.session.dispatch({ type: 'build', spotId: b.spot, variantId: b.variant });
    o.game.battle.store.bump();
    return list.map((b) => ({ ...b, built: o.state.buildings[b.spot]?.kind ?? null, name: document.documentElement.lang }));
  }, plan.builds);
  check(names.every((b) => b.built === b.kind), `on each the house of the other kind is built: ${names.map((b) => `${b.variant} on ${b.spot} (a spot of ${b.own})`).join('; ')}`);
  // What the game calls each house, in the language of the page: read from the card of the house.
  const said = {};
  for (const b of plan.builds) {
    const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), b.spot);
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector('.card .card-title h2');
    said[b.spot] = await page.evaluate(() => document.querySelector('.card .card-title h2').textContent.trim());
    await page.evaluate(() => window.__oplot.game.battle.closeCard());
    await page.waitForTimeout(150);
  }
  // The night; then the men of one house fall, and the line of news is read; then those of the other.
  await page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
  await page.waitForFunction(() => window.__oplot.state.phase === 'night', null, { timeout: 15_000 });
  await page.waitForTimeout(3200);
  for (const b of plan.builds) {
    // They are set on fire: the game itself counts them dead, as it would in a fight.
    await page.evaluate((id) => { const o = window.__oplot; for (const u of o.state.units) if (u.soldier?.squad === id && u.hp > 0) u.effects.push({ kind: 'burn', ticksLeft: 600, dps: 100000, damageType: 'normal', source: { spotId: 'castle', via: 'effect' } }); }, b.spot);
    // The fall is seen on the step a man is counted dead: one of the squad is struck down by the game itself.
    const news = await page.waitForFunction((want) => { const el = document.querySelector('[data-testid="news"]'); return el && el.textContent.toLowerCase().includes(want.toLowerCase()) ? el.textContent : null; }, said[b.spot], { timeout: 12_000 }).then((h) => h.jsonValue()).catch(() => null);
    const shown = news ?? await page.evaluate(() => document.querySelector('[data-testid="news"]')?.textContent ?? '');
    const other = plan.builds.find((x) => x !== b);
    check(news !== null && !shown.toLowerCase().includes(said[other.spot].toLowerCase()), `the squad of «${said[b.spot]}» on ${b.spot}, a spot of ${b.own}, falls: the news says «${shown}»`);
    await page.screenshot({ path: `${SHOTS}/fallen-${lang}-02-${b.kind}.png` });
    await page.waitForTimeout(2600);
  }
  await context.close();
}

export async function fallen(browser, url) {
  await one(browser, url, 'ru');
  await one(browser, url, 'en');
}
