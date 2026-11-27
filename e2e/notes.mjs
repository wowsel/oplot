// The notes over every building at once: held by Alt on a desk, switched by a button by day on a
// phone. Name and variant, level, the price of the next level (grey when it cannot be bought, «макс.»
// at the top), a squad's men, a mill's income; none lies on another; read by day and by night.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

const BUILT = [['T1', 'arrowtower'], ['T2', 'arrowtower'], ['BI1', 'spearmen'], ['BA1', 'bowmen'], ['M1', 'windmill'], ['M2', 'windmill'], ['W1', 'wall'], ['W2', 'wall']];

const seen = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const pills = [...document.querySelectorAll('[data-testid="pill"]')].map((el) => {
    const r = el.getBoundingClientRect();
    const price = el.querySelector('[data-testid="pill-price"]');
    return {
      spot: el.dataset.spot, text: el.textContent.replace(/\s+/g, ' ').trim(), name: el.querySelector('b').textContent,
      x0: r.left, x1: r.right, y0: r.top, y1: r.bottom,
      price: price ? Number(price.textContent.replace(/\D/g, '')) : null, short: price ? price.dataset.short === 'true' : null,
      max: el.querySelector('[data-testid="pill-max"]') !== null,
      cut: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      small: Math.min(...[...el.querySelectorAll('b, span')].map((e) => Number.parseFloat(getComputedStyle(e).fontSize))),
      // How far the note is from the top of its building.
      off: (() => { const p = o.game.battle.placeOf(el.dataset.spot); return Math.hypot((r.left + r.right) / 2 - p.x, r.bottom - p.y); })(),
    };
  });
  const clash = [];
  for (let i = 0; i < pills.length; i += 1) for (let j = i + 1; j < pills.length; j += 1) {
    const a = pills[i], b = pills[j];
    if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) clash.push(`${a.spot} on ${b.spot}`);
  }
  const st = o.state;
  return {
    pills, clash, on: o.game.battle.store.state.info, gold: st.gold, phase: st.phase,
    buildings: Object.keys(st.buildings),
    out: pills.filter((p) => p.x0 < -0.5 || p.y0 < -0.5 || p.x1 > innerWidth + 0.5 || p.y1 > innerHeight + 0.5).map((p) => p.spot),
    keys: document.querySelector('.keys')?.textContent ?? null,
  };
});

async function open(browser, url, touch, tag) {
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `notes-${tag}`);
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await (touch ? page.tap('[data-testid="land-greenford"] [data-testid="play"]') : page.click('[data-testid="land-greenford"] [data-testid="play"]'));
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);
  await page.evaluate((built) => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(900);
    for (const [spotId, variantId] of built) b.act({ type: 'build', spotId, variantId });
    b.closeCard();
    // One at the top level, and gold enough for some of the next levels and not for others.
    o.state.buildings.M1.level = 3;
    o.state.gold = 5;
    b.store.bump();
    b.overview();
  }, BUILT);
  await page.waitForTimeout(1500);
  return { context, page };
}

function judge(s, where, touch) {
  const by = Object.fromEntries(s.pills.map((p) => [p.spot, p]));
  check(s.pills.length === s.buildings.length && s.buildings.every((id) => by[id]), `${where}: a note over every building (${s.pills.length} of ${s.buildings.length})`);
  check(s.clash.length === 0, `none lies on another${s.clash.length ? `: ${s.clash.join('; ')}` : ''}`);
  check(s.out.length === 0 && s.pills.every((p) => !p.cut), `all are whole on the screen, no word cut${s.out.length ? `: off the screen ${s.out.join(', ')}` : ''}${s.pills.some((p) => p.cut) ? `: cut ${s.pills.filter((p) => p.cut).map((p) => p.spot).join(', ')}` : ''}`);
  const far = Math.max(...s.pills.map((p) => p.off));
  check(far < (touch ? 120 : 90), `each stands by its building (the farthest moved ${Math.round(far)} points from its place)`);
  check(Math.min(...s.pills.map((p) => p.small)) >= 11, `the words are ${Math.min(...s.pills.map((p) => p.small))} points at the least`);
  return by;
}

async function desk(browser, url) {
  console.log('\nthe notes over the buildings (desk)');
  const { context, page } = await open(browser, url, false, 'desk');
  const shot = (name) => page.screenshot({ path: `${SHOTS}/notes-desk-${name}.png` });
  let s = await seen(page);
  check(s.pills.length === 0 && !s.on, 'nothing is shown until the key is held');
  check(/Alt/.test(s.keys ?? ''), `the line of keys names it: «${(s.keys ?? '').match(/[^·]*Alt[^·]*/)?.[0].trim()}»`);
  // The browser's own answer to Alt (its menu) is taken away.
  await page.evaluate(() => { window.__alt = []; for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => { if (e.code === 'AltLeft') window.__alt.push(`${type}:${e.defaultPrevented}`); }); });
  await page.keyboard.down('Alt');
  await page.waitForTimeout(350);
  s = await seen(page);
  const by = judge(s, 'by day, Alt held', false);
  check(/Замок/.test(by.castle?.name ?? '') && /башня/i.test(by.T1?.name ?? '') && /ур\. 1\/3/.test(by.T1?.text ?? ''), `a note names the building and its level: «${by.T1?.text}», «${by.castle?.text}»`);
  check(/\d\/\d/.test(by.BI1?.text.replace(/ур\. \d\/\d/, '') ?? '') && /\+\d+/.test(by.M2?.text ?? ''), `a squad's house counts its men, a mill says what it brings: «${by.BI1?.text}», «${by.M2?.text}»`);
  check(by.M1?.max === true && by.M1.price === null, `at the top level it says so: «${by.M1?.text}»`);
  const priced = s.pills.filter((p) => p.price !== null);
  const wrong = priced.filter((p) => p.spot === 'castle' && p.short !== (p.price > s.gold));
  check(priced.length >= 5 && wrong.length === 0 && priced.every((p) => p.short), `the price of the next level is on the others (${priced.map((p) => `${p.spot} ${p.price}${p.short ? ' grey' : ''}`).join(', ')}; gold ${s.gold}: every one is out of reach)`);
  const castleShort = by.castle?.short;
  await shot('01-day');
  // Gold enough: the castle's price is no longer grey.
  await page.evaluate(() => { window.__oplot.state.gold = 5000; window.__oplot.game.battle.store.bump(); });
  await page.waitForTimeout(250);
  s = await seen(page);
  const rich = s.pills.filter((p) => p.price !== null);
  check(castleShort === true && rich.find((p) => p.spot === 'castle')?.short === false && rich.some((p) => p.short), `the castle's price is grey while gold is short and bright once it is enough; what waits for the castle's level stays grey (${rich.filter((p) => p.short).map((p) => p.spot).join(', ')})`);
  // The king still walks with Alt held, and the page is not left.
  const king0 = await page.evaluate(() => { const k = window.__oplot.state.units.find((u) => u.kind === 'king'); return k ? k.x : null; });
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowLeft');
  const king1 = await page.evaluate(() => { const k = window.__oplot.state.units.find((u) => u.kind === 'king'); return k ? k.x : null; });
  check(king0 !== null && king1 < king0 - 0.1 && await page.evaluate(() => window.__oplot !== undefined && document.querySelector('[data-testid="pause-button"]') !== null), `with Alt held the arrows still lead the king (${king0?.toFixed(1)} → ${king1?.toFixed(1)}), and the page stays`);
  await page.keyboard.up('Alt');
  await page.waitForTimeout(250);
  s = await seen(page);
  const alt = await page.evaluate(() => window.__alt);
  check(s.pills.length === 0 && !s.on, 'let go, the notes are gone');
  check(alt.length >= 2 && alt.every((x) => x.endsWith(':true')), `the browser's own answer to Alt is taken away (${alt.join(', ')})`);
  // A window that loses the keyboard with Alt held never hears it let go.
  await page.keyboard.down('Alt');
  await page.waitForTimeout(250);
  const held = (await seen(page)).pills.length;
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(250);
  s = await seen(page);
  check(held > 0 && s.pills.length === 0, 'the window losing the keyboard puts them away');
  await page.keyboard.up('Alt');
  // (A window that loses the keyboard also stops the battle: the check lets it go on.)
  if (await page.locator('[data-testid="resume"]').count() > 0) await page.click('[data-testid="resume"]');
  await page.waitForTimeout(200);

  // By night: the same notes without prices, over the dark.
  await page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1600);
  await page.keyboard.down('Alt');
  await page.waitForTimeout(350);
  s = await seen(page);
  judge(s, 'by night, Alt held', false);
  check(s.phase === 'night' && s.pills.every((p) => p.price === null && !p.max), 'by night no price is named: nothing is bought then');
  check(/Alt/.test(s.keys ?? ''), 'the night\'s line of keys names it too');
  await shot('02-night');
  await page.keyboard.up('Alt');

  // «Как играть» tells of it.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="pause"]');
  await page.click('[data-testid="pause-help"]');
  await page.waitForSelector('[data-testid="help"]');
  const help = await page.evaluate(() => document.querySelector('[data-testid="help"]').textContent);
  check(/Alt/.test(help) && /сведения/i.test(help) && /Нажатие на бойца/.test(help), '«Как играть» names Alt and the press on a soldier');
  await context.close();
}

async function phone(browser, url) {
  console.log('\nthe notes over the buildings (phone)');
  const { context, page } = await open(browser, url, true, 'phone');
  const shot = (name) => page.screenshot({ path: `${SHOTS}/notes-phone-${name}.png` });
  const button = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="info-toggle"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const others = [...document.querySelectorAll('.actions button, .top button, [data-testid="pause-button"]')].filter((b) => b !== el && b.getBoundingClientRect().width > 0);
    return {
      w: r.width, h: r.height, whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      on: others.filter((b) => { const q = b.getBoundingClientRect(); return r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5; }).map((b) => b.dataset.testid),
      text: el.textContent.trim(), font: Number.parseFloat(getComputedStyle(el).fontSize),
    };
  });
  check(button !== null && button.whole && button.on.length === 0 && button.h >= 40 && button.w >= 44, button ? `by day a button «${button.text}» stands by «Вся карта»: ${Math.round(button.w)}×${Math.round(button.h)} points, on no other button${button.on.length ? ` (on ${button.on.join(', ')})` : ''}` : 'there is no button for the notes');
  await shot('01-day-off');
  await page.tap('[data-testid="info-toggle"]');
  await page.waitForTimeout(400);
  let s = await seen(page);
  judge(s, 'by day, the button on', true);
  check(await page.getAttribute('[data-testid="info-toggle"]', 'aria-pressed') === 'true', 'the button shows that it is on');
  await shot('02-day-on');
  // The field still answers under the notes: a press on a spot opens its card.
  const at = await page.evaluate(() => window.__oplot.screenOfSpot('T3'));
  await page.touchscreen.tap(at.x, at.y);
  await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__oplot.game.battle.store.state.card) === 'T3', 'a press on the field goes through the notes: the card of a spot opens');
  await page.evaluate(() => window.__oplot.game.battle.closeCard());
  await page.tap('[data-testid="info-toggle"]');
  await page.waitForTimeout(300);
  s = await seen(page);
  check(s.pills.length === 0 && !s.on, 'a second press puts them away');
  // The night: no button, and notes left on go with the day.
  await page.tap('[data-testid="info-toggle"]');
  await page.waitForTimeout(200);
  await page.evaluate(() => { const o = window.__oplot; o.setInvulnerable(true); o.game.battle.session.dispatch({ type: 'startNight' }); });
  await page.waitForTimeout(1200);
  s = await seen(page);
  check(s.phase === 'night' && s.pills.length === 0 && await page.locator('[data-testid="info-toggle"]').count() === 0, 'by night there is no button, and the notes left on are gone with the day');
  await shot('03-night');
  await context.close();
}

export async function notes(browser, url) {
  await desk(browser, url);
  await phone(browser, url);
}
