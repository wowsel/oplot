// The crowded battle of the owner's game: «Орден» with eight squads and three mutations. The top row
// never lets a squad's plate under the strip of perks or the buttons of the corner, at every width
// of a desk and on the phones; and a gate's plate of the coming surge keeps each of its numbers in a
// cell of its own, the seconds apart, and steps aside from the figures it would lie on.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const PHONE = {
  deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const DESKS = [[1280, 720], [1330, 800], [1440, 900], [1920, 1080]];
const PHONES = [[844, 390], [667, 375]];
const HOUSES = [['BI1', 'spearmen'], ['BI2', 'spearmen'], ['BA1', 'bowmen'], ['BA2', 'bowmen'], ['T1', 'mages'], ['T2', 'clerics'], ['T3', 'mages'], ['T4', 'clerics']];

/** The top row as it lies: what is on what, and what is off the screen. */
const row = (page) => page.evaluate(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const named = (el) => el.dataset.testid ?? el.className.split(' ').slice(0, 2).join('.');
  const squads = [...document.querySelectorAll('.squads .squad')].filter(shown);
  const corner = [...document.querySelectorAll('.corner-buttons > *')].filter(shown);
  const chips = [...document.querySelectorAll('.topbar > *')].filter(shown);
  const all = [...squads, ...corner, ...chips];
  const clash = [];
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
    const a = all[i].getBoundingClientRect(), b = all[j].getBoundingClientRect();
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) clash.push(`${named(all[i])} on ${named(all[j])}`);
  }
  const strip = document.querySelector('[data-testid="hud-perks"]');
  return {
    // The button that folds the row on a phone is in the row and is no squad's plate.
    squads: squads.filter((el) => el.dataset.testid !== 'squads-fold').length, clash,
    off: all.filter((el) => { const r = el.getBoundingClientRect(); return r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5; }).map(named),
    rows: new Set(squads.map((el) => Math.round(el.getBoundingClientRect().top))).size,
    squadRowTop: squads.length ? Math.round(Math.min(...squads.map((el) => el.getBoundingClientRect().top))) : null,
    strip: strip ? { w: Math.round(strip.getBoundingClientRect().width), icons: [...strip.querySelectorAll('.hud-perk')].filter(shown).length, badge: [...strip.querySelectorAll('[data-testid="hud-mutations-badge"]')].filter(shown).map((e) => e.textContent)[0] ?? null } : null,
    phase: window.__oplot.state.phase,
    // The line of keys at the foot and the buttons beside it.
    keysOn: (() => { const k = document.querySelector('.keys'); if (!k || !shown(k)) return []; const a = k.getBoundingClientRect(); return [...document.querySelectorAll('.actions button')].filter(shown).filter((b) => { const q = b.getBoundingClientRect(); return a.left < q.right - 0.5 && q.left < a.right - 0.5 && a.top < q.bottom - 0.5 && q.top < a.bottom - 0.5; }).map(named); })(),
  };
});

async function open(browser, url, device, tag) {
  const context = await browser.newContext(device);
  const page = await openPage(context, `crowd-${tag}`);
  await page.goto(`${url}/?dev=1&seed=${SEED}&perks=order,banner,farming,unbreakable&mutations=horde,hardened,swift`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  const play = '[data-testid="land-greenford"] [data-testid="play"]';
  await (device.hasTouch ? page.tap(play) : page.click(play));
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);
  const built = await page.evaluate((houses) => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(3000);
    for (const [spotId, variantId] of houses) b.act({ type: 'build', spotId, variantId });
    b.closeCard();
    return { squads: Object.keys(o.state.squads).length, perks: o.state.loadout.perks.length, mutations: o.state.loadout.mutations.length };
  }, HOUSES);
  await page.waitForTimeout(700);
  return { context, page, built };
}

function judge(s, where) {
  if (s.keysOn.length > 0) check(false, `${where}: the line of keys lies on ${s.keysOn.join(', ')}`);
  check(s.squads === 9 && s.clash.length === 0 && s.off.length === 0,
    `${where}: eight squads and «Все» (${s.squads} plates in ${s.rows} row${s.rows > 1 ? 's' : ''}), the strip of ${s.strip?.icons} icons${s.strip?.badge ? ` with «${s.strip.badge}»` : ''} (${s.strip?.w} points) — nothing lies on anything, nothing is off the screen${s.clash.length ? `: ${s.clash.join('; ')}` : ''}${s.off.length ? `; off: ${s.off.join(', ')}` : ''}`);
}

async function topRow(browser, url) {
  console.log('\nthe top row with eight squads, four perks and three mutations');
  const { context, page, built } = await open(browser, url, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'desk');
  check(built.squads === 8 && built.perks === 4 && built.mutations === 3, `the battle has ${built.squads} squads, ${built.perks} perks and ${built.mutations} mutations`);
  for (const [w, h] of DESKS) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    judge(await row(page), `by day at ${w}×${h}`);
    if (w === 1280 || w === 1920) await page.screenshot({ path: `${SHOTS}/crowd-desk-day-${w}.png` });
  }
  // By night the row holds more: the surge and the count of enemies.
  await page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
  await page.waitForTimeout(1500);
  for (const [w, h] of DESKS) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const s = await row(page);
    judge(s, `by night at ${w}×${h}`);
    if (w === 1280 || w === 1440) await page.screenshot({ path: `${SHOTS}/crowd-desk-night-${w}.png` });
  }
  await context.close();
  for (const [w, h] of PHONES) {
    const phone = await open(browser, url, { ...PHONE, viewport: { width: w, height: h }, deviceScaleFactor: w === 667 ? 2 : 3 }, `phone-${w}`);
    await phone.page.waitForTimeout(600);
    let s = await row(phone.page);
    judge(s, `a phone of ${w}×${h} by day`);
    check(s.strip?.badge !== null, `there the strip is the one button with the multiplier on it («${s.strip?.badge}»)`);
    await phone.page.screenshot({ path: `${SHOTS}/crowd-phone-${w}-day.png` });
    await phone.page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
    await phone.page.waitForTimeout(1500);
    s = await row(phone.page);
    judge(s, `a phone of ${w}×${h} by night`);
    await phone.page.screenshot({ path: `${SHOTS}/crowd-phone-${w}-night.png` });
    await phone.context.close();
  }
}

/** The plates of the frame and the words on them, in points of the screen. */
const plates = (page) => page.evaluate(() => {
  const o = window.__oplot, v = o.game.battle.scene, cam = v.camera;
  const words = v.labels.slice(0, v.labelsUsed).filter((t) => t.visible && (/^×\d+$/.test(t.text) || /^\+?\d*\s?\d+ с$/.test(t.text) || /^\+\d+$/.test(t.text))).map((t) => {
    const b = t.getBounds();
    const a = cam.worldToScreen(b.x / 64, b.y / 48), c = cam.worldToScreen((b.x + b.width) / 64, (b.y + b.height) / 48);
    return { text: t.text, x0: a.x, x1: c.x, y: (a.y + c.y) / 2 };
  });
  const size = cam.cellSize();
  const feet = o.state.units.filter((u) => u.hp > 0).map((u) => cam.worldToScreen(u.x, u.y));
  return v.platesShown.map((p) => {
    const mine = words.filter((w) => w.y > p.y0 && w.y < p.y0 + p.h && w.x1 > p.x0 && w.x0 < p.x0 + p.w).sort((a, b) => a.x0 - b.x0);
    const gaps = mine.slice(1).map((w, i) => w.x0 - mine[i].x1);
    return {
      x0: p.x0, y0: p.y0, w: p.w, h: p.h, tail: p.tail, faded: p.faded, words: mine.map((w) => w.text),
      // The least room between two neighbours on the plate, and whether every word is inside it.
      apart: gaps.length ? Math.min(...gaps) : null,
      inside: mine.every((w) => w.x0 >= p.x0 - 1 && w.x1 <= p.x0 + p.w + 1),
      under: feet.filter((f) => f.x + size.w * 0.45 > p.x0 && f.x - size.w * 0.45 < p.x0 + p.w && f.y + 4 > p.y0 && f.y - size.h * 1.2 < p.y0 + p.h).length,
    };
  });
});

async function gatePlate(browser, url, device, tag) {
  console.log(`\na gate's plate of the coming surge (${tag})`);
  const { context, page } = await open(browser, url, device, `plate-${tag}`);
  // A late night under the horde: several kinds at a gate, numbers of two figures.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.jumpToDay(8);
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.setInvulnerable(true);
    b.speed = 0;
    b.session.dispatch({ type: 'startNight' });
    window.__clock = 9_000_000;
    o.stepShown(0, window.__clock);
  });
  const stepOn = (n) => page.evaluate(async (steps) => {
    const o = window.__oplot;
    for (let i = 0; i < steps; i += 1) { window.__clock += 1000 / 30; o.stepShown(1, window.__clock); if (i % 3 === 2) await new Promise((r) => requestAnimationFrame(() => r())); }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  }, n);
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await stepOn(45);
  await page.waitForTimeout(1200);
  await stepOn(2);
  let list = await plates(page);
  const timed = list.filter((p) => / с$/.test(p.tail));
  check(timed.length > 0, `the night's first surge has its plates with the seconds on them (${timed.map((p) => `«${p.words.join(' ')}»`).join(', ')})`);
  const tight = list.filter((p) => p.words.length > 1 && (p.apart === null || p.apart < 3 || !p.inside));
  check(list.every((p) => p.words.length > 0) && tight.length === 0,
    `on every plate each number and the seconds stand apart, inside the plate (the least room between two: ${Math.min(...list.filter((p) => p.apart !== null).map((p) => Math.round(p.apart)))} points)${tight.length ? ` — run together: ${tight.map((p) => `«${p.words.join('|')}» ${p.apart}`).join('; ')}` : ''}`);
  await page.screenshot({ path: `${SHOTS}/crowd-${tag}-plate.png` });

  // Men put where a plate stands: it steps aside, or — with no free place — lets them show through.
  const moved = await page.evaluate(() => {
    const o = window.__oplot, v = o.game.battle.scene, cam = v.camera;
    const p = v.platesShown.find((x) => / с$/.test(x.tail));
    if (!p) return null;
    const size = cam.cellSize();
    const men = o.state.units.filter((u) => u.soldier && u.hp > 0).slice(0, 3);
    men.forEach((u, i) => { const c = cam.screenToWorld(p.x0 + p.w * (0.25 + 0.25 * i), p.y0 + p.h / 2 + size.h * 0.5); u.x = c.x; u.y = c.y; });
    return { y0: p.y0, x0: p.x0, tail: p.tail, men: men.length };
  });
  check(moved !== null && moved.men > 0, 'three soldiers are put where a plate stands');
  await stepOn(1);
  await page.waitForTimeout(900);
  await stepOn(1);
  list = await plates(page);
  const now = list.filter((p) => / с$/.test(p.tail)).sort((a, b) => Math.abs(a.x0 - moved.x0) - Math.abs(b.x0 - moved.x0))[0];
  check(now && (now.under === 0 || now.faded), now ? `the plate ${now.under === 0 ? `has stepped aside (${Math.round(now.y0 - moved.y0)} points) and lies on nobody` : 'has no free place near and lets the figures show through'}` : 'the plate is gone');
  check(list.every((p) => p.under === 0 || p.faded), 'no plate lies on a figure at its full strength');
  await page.screenshot({ path: `${SHOTS}/crowd-${tag}-plate-aside.png` });
  await context.close();
}

export async function crowd(browser, url) {
  await topRow(browser, url);
  await gatePlate(browser, url, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'desk');
  await gatePlate(browser, url, { ...PHONE, viewport: { width: 844, height: 390 } }, 'phone');
}
