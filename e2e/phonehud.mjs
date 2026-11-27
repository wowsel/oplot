// The interface of a battle on a phone held on its side: how much of the screen it covers.
//   sh e2e/docker.sh phonehud
// A battle under the perk «Орден» with eight squads, by day and by night, at 844×390 (in English) and
// at 667×375 (in Russian). The share of the screen under the interface is the sum of the rectangles of
// its things — the chips of the top, the badges of the squads, the buttons of the corner and of the
// bottom — over the screen: no more than 12% with the row of squads folded, 20% unfolded. The fold is
// remembered; a squad is still chosen by a tap on a soldier, and its badge then stays in the folded
// row. Nothing is smaller than a finger or off the screen. The card of the result is whole on the
// screen, its ribbon and its note one under the other in the middle.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const UA = 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const FORMS = [
  { tag: '844', lang: 'en', viewport: { width: 844, height: 390 } },
  { tag: '667', lang: 'ru', viewport: { width: 667, height: 375 } },
];
const HOUSES = { T1: 'mages', T2: 'clerics', T3: 'mages', T4: 'clerics' };
/** The shares of the screen the interface of a night may cover on a phone. */
export const COVER = { folded: 0.12, unfolded: 0.2 };
/** A finger's worth, in points. */
export const FINGER = 40;

/** The rectangles of the interface now on the screen, and what they add up to. */
const cover = (page) => page.evaluate(() => {
  const sel = '.topbar > .chip, .squads > *, .corner-buttons > *, .actions > *, .king-row > *';
  const things = [...document.querySelectorAll(sel)].map((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return { el, r, shown: r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' };
  }).filter((t) => t.shown);
  const area = things.reduce((a, t) => a + t.r.width * t.r.height, 0);
  const name = (el) => el.getAttribute('data-testid') ?? el.querySelector('[data-testid]')?.getAttribute('data-testid') ?? el.className.split(' ').slice(0, 2).join('.');
  const buttons = things.filter((t) => t.el.matches('button') || t.el.querySelector('button')).map((t) => {
    const b = t.el.matches('button') ? t.el : t.el.querySelector('button');
    const r = b.getBoundingClientRect();
    return { name: name(b), w: r.width, h: r.height };
  });
  const out = things.filter((t) => t.r.left < -0.5 || t.r.top < -0.5 || t.r.right > innerWidth + 0.5 || t.r.bottom > innerHeight + 0.5).map((t) => name(t.el));
  const small = buttons.filter((b) => Math.min(b.w, b.h) < 39.5).map((b) => `${b.name} ${Math.round(b.w)}×${Math.round(b.h)}`);
  const top = document.querySelector('.topbar')?.getBoundingClientRect();
  const squads = document.querySelector('.squads')?.getBoundingClientRect();
  return {
    share: area / (innerWidth * innerHeight), n: things.length, out, small,
    topbar: top ? { h: Math.round(top.height), rows: new Set([...document.querySelectorAll('.topbar > .chip')].filter((c) => c.getBoundingClientRect().height > 0).map((c) => Math.round(c.getBoundingClientRect().top))).size } : null,
    squads: squads ? { top: Math.round(squads.top), bottom: Math.round(squads.bottom), shown: [...document.querySelectorAll('.squads > .squad:not(.squads-fold)')].filter((s) => s.getBoundingClientRect().width > 0).length } : null,
    least: buttons.length ? Math.min(...buttons.map((b) => Math.min(b.w, b.h))) : 0,
    foes: [...document.querySelectorAll('[data-testid="enemies-left"], [data-testid="surge-foes"]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute('data-testid')),
  };
});
const pct = (x) => `${(x * 100).toFixed(1)}%`;

async function form(browser, url, f) {
  console.log(`\na phone on its side, ${f.viewport.width}×${f.viewport.height}, ${f.lang}`);
  const context = await browser.newContext({ viewport: f.viewport, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: UA });
  const page = await openPage(context, 'phonehud');
  const shot = (name) => page.screenshot({ path: `${SHOTS}/phonehud-${f.tag}-${name}.png` });
  await page.goto(`${url}/?dev=1&seed=${SEED}&perks=order&lang=${f.lang}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 120_000 });
  await page.evaluate(() => { try { localStorage.removeItem('oplot.squads'); } catch { /* nothing kept */ } window.__oplot.setQuality('full'); });
  await page.tap('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForFunction(() => window.__oplot.art().battle.ready && document.querySelector('[data-testid="loading-land"]') === null, null, { timeout: 60_000 });
  const built = await page.evaluate((houses) => {
    const o = window.__oplot, b = o.game.battle;
    o.setInvulnerable(true);
    o.giveGold(5000);
    for (const [id, v] of Object.entries(houses)) b.session.dispatch({ type: 'build', spotId: id, variantId: v });
    for (const sp of b.world.land.spots) {
      if (sp.kind !== 'infantry' && sp.kind !== 'archers') continue;
      b.session.dispatch({ type: 'build', spotId: sp.id, variantId: sp.kind === 'infantry' ? 'shieldbearers' : b.world.content.buildings.archers.variants[0].id });
    }
    b.store.bump();
    return Object.keys(o.state.squads).length;
  }, HOUSES);
  check(built >= 7, `${built} squads stand`);
  await page.waitForTimeout(800);

  /* ---- the day ---- */
  const day = await cover(page);
  console.log(`  by day the interface covers ${pct(day.share)} of the screen (${day.n} things; the top bar ${day.topbar?.h} points high in ${day.topbar?.rows} row(s); the smallest button ${Math.round(day.least)} points)`);
  check(day.out.length === 0, `by day nothing of it is off the screen${day.out.length ? `: ${day.out.join(', ')}` : ''}`);
  check(day.small.length === 0, `by day no button is smaller than a finger (${FINGER} points)${day.small.length ? `: ${day.small.join(', ')}` : ''}`);
  await shot('01-day');

  /* ---- the night ---- */
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'night' && st.day >= 5));
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1500);
  const fold = '[data-testid="squads-fold"]';
  const canFold = await page.locator(fold).count() > 0;
  const open = await cover(page);
  console.log(`  by night, the squads unfolded: ${pct(open.share)} of the screen (${open.n} things; the top bar ${open.topbar?.h} points high in ${open.topbar?.rows} row(s); the squads from ${open.squads?.top} to ${open.squads?.bottom}; the smallest button ${Math.round(open.least)} points); the foes are told in: ${open.foes.join(', ')}`);
  check(open.share <= COVER.unfolded, `unfolded it covers no more than ${pct(COVER.unfolded)}: ${pct(open.share)}`);
  check(open.topbar && open.topbar.rows === 1 && open.topbar.h <= 36, `the top bar is one thin strip: ${open.topbar?.h} points, ${open.topbar?.rows} row(s)`);
  check(open.foes.join() === 'surge-foes', `the foes left are told on the plate of the waves, not on a plate of their own: ${open.foes.join(', ')}`);
  check(open.out.length === 0, `by night nothing of it is off the screen${open.out.length ? `: ${open.out.join(', ')}` : ''}`);
  check(open.small.length === 0, `by night no button is smaller than a finger${open.small.length ? `: ${open.small.join(', ')}` : ''}`);
  check(open.squads !== null && open.squads.bottom - open.squads.top <= 48, `the squads stand in one line: ${open.squads ? open.squads.bottom - open.squads.top : '?'} points high`);
  await shot('02-night-unfolded');
  if (!canFold) { console.log('  (no fold of the squads here: the rest is not looked at)'); await context.close(); return; }

  await page.tap(fold);
  await page.waitForTimeout(400);
  const shut = await cover(page);
  console.log(`  by night, the squads folded: ${pct(shut.share)} of the screen (${shut.n} things, ${shut.squads?.shown} badges shown)`);
  check(shut.share <= COVER.folded, `folded it covers no more than ${pct(COVER.folded)}: ${pct(shut.share)}`);
  check(shut.squads?.shown === 0, `folded, no badge is shown while no squad is chosen: ${shut.squads?.shown}`);
  check(shut.small.length === 0 && shut.out.length === 0, `folded: nothing off the screen, nothing smaller than a finger${shut.small.length ? `: ${shut.small.join(', ')}` : ''}`);
  await shot('03-night-folded');

  // A tap on a soldier chooses his squad, folded or not; its badge then stands in the folded row.
  const man = await page.evaluate(() => {
    const o = window.__oplot;
    // A soldier with nothing of the interface over him.
    for (const u of o.state.units) {
      if (u.side !== 'ally' || !u.soldier || u.hp <= 0) continue;
      const at = o.screenOfCell(u.x, u.y - 0.3);
      if (at.y > 100 && at.y < innerHeight - 70 && !document.elementFromPoint(at.x, at.y)?.closest('button, .squads, .dev, .chip')) return { ...at, squad: u.soldier.squad };
    }
    return null;
  });
  if (man) await page.touchscreen.tap(man.x, man.y);
  await page.waitForTimeout(400);
  const picked = await page.evaluate(() => ({
    chosen: window.__oplot.game.battle.store.state.selection,
    shown: [...document.querySelectorAll('.squads > .squad:not(.squads-fold)')].filter((s) => s.getBoundingClientRect().width > 0).map((s) => s.getAttribute('data-testid')),
  }));
  check(picked.chosen.length === 1 && picked.shown.length === 1 && picked.shown[0] === `squad-${picked.chosen[0]}`, `folded, a tap on a soldier chooses his squad (${picked.chosen.join()}), and its badge alone is shown (${picked.shown.join()})`);
  await shot('04-night-folded-squad-chosen');
  await page.evaluate(() => { const b = window.__oplot.game.battle; if (b.store.state.selection.length) b.pickSquad(b.store.state.selection[0]); });

  // The fold is remembered by the page.
  const kept = await page.evaluate(() => { try { return localStorage.getItem('oplot.squads'); } catch { return null; } });
  check(kept === 'folded', `the fold is kept for the next time: «${kept}»`);
  await page.tap(fold);
  await page.waitForTimeout(300);
  const again = await cover(page);
  check(again.squads?.shown === open.squads?.shown, `a second tap unfolds the row: ${again.squads?.shown} badges`);

  /* ---- the result ---- */
  // Played to the end by the bot, with the gold given: the battle is most likely won.
  await page.evaluate(() => { window.__oplot.giveGold(20000); window.__oplot.playBot('sensible+order'); });
  await page.waitForSelector('[data-testid="result"]', { timeout: 60_000 });
  await page.waitForTimeout(600);
  const res = await page.evaluate(() => {
    const panel = document.querySelector('.result'), r = panel.getBoundingClientRect();
    const box = (sel) => { const e = panel.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
    const ribbon = box('h1.ribbon'), note = box('.result-note'), again = box('[data-testid="again"]'), lands = box('[data-testid="to-lands"]');
    const mid = r.left + r.width / 2;
    return {
      whole: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5, scrolls: panel.scrollHeight > panel.clientHeight + 1,
      h: Math.round(r.height), stacked: ribbon && note ? note.top >= ribbon.bottom - 1 : false,
      centred: ribbon && note ? Math.abs((ribbon.left + ribbon.right) / 2 - mid) < 3 && Math.abs((note.left + note.right) / 2 - mid) < 3 : false,
      buttons: [again, lands].every((b) => b && b.top >= 0 && b.bottom <= innerHeight && Math.min(b.width, b.height) >= 39.5),
      hardest: panel.querySelector('.stats-wide dd')?.textContent ?? null, result: document.querySelector('[data-testid="result"]').getAttribute('data-result'),
    };
  });
  check(res.whole && !res.scrolls, `the card of the result (${res.result}) is whole on the screen and does not scroll: ${res.h} of ${f.viewport.height} points`);
  check(res.stacked && res.centred, 'its ribbon and its note stand one under the other, in the middle');
  check(res.buttons, 'its buttons are on the screen, a finger\'s worth each');
  console.log(`  the hardest night reads: «${res.hardest}»`);
  check(res.hardest !== null && !/100\s?%/.test(res.hardest), 'a castle never touched is not told as «left with 100%»');
  await shot('05-result');
  await context.close();
}

export async function phonehud(browser, url) {
  for (const f of FORMS) await form(browser, url, f);
}
