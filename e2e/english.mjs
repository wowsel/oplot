// The game in English: a browser that does not ask for Russian gets the English tables — the first
// screen, «Как играть», the perks, a card, the night's banner, the result, a lesson — with nothing left
// in Russian but the name of the other language on its switch; the switch changes the language and it
// is remembered. On a desk and on two phones; every screen is probed for Russian letters, for small
// print and for anything that sticks out of the screen.
import { SEED, SHOTS, check, openPage, toTheEnd } from './lib.mjs';

const UA = 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
export const FORMS = {
  desk: { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA },
  small: { viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA },
};

/** What is wrong with the words now on the screen: Russian letters, print under 13 points, panels out of the screen. */
export const probe = (page, within) => page.evaluate((sel) => {
  const root = sel ? document.querySelector(sel) : document.body;
  if (!root) return { missing: true, russian: [], small: [], out: [], wide: false };
  const seen = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && Number(st.opacity) > 0.05; };
  const russian = [], small = [], out = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement, t = n.textContent.trim();
    if (!t || !el || !seen(el) || el.closest('[data-testid="lang"], [data-testid="pause-lang"], [data-testid="dev"], .dev, [data-testid="dev-badge"], [data-testid="dev-mark"]')) continue;
    // The small lead over a perk's buildings is the same size in Russian: the checks of the perks' screen let it be.
    const lead = el.closest('.lo-opens-lead') !== null;
    if (/[А-Яа-яЁё«»]/.test(t)) russian.push(t.slice(0, 60));
    if (!lead && Number.parseFloat(getComputedStyle(el).fontSize) < 12.95) small.push(`${t.slice(0, 30)} (${getComputedStyle(el).fontSize})`);
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) {
      // What a panel scrolls out of sight is not out of the screen: only what no scroll brings back.
      let scrolls = false;
      for (let p = el; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) scrolls = true; }
      if (!scrolls) out.push(t.slice(0, 40));
    }
  }
  return { missing: false, russian: [...new Set(russian)], small: [...new Set(small)], out: [...new Set(out)], wide: document.documentElement.scrollWidth > innerWidth + 1 };
}, within ?? null);

async function play(browser, url, tag) {
  console.log(`\nthe game in English (${tag})`);
  const touch = tag !== 'desk';
  // A browser of another language: neither Russian nor English is asked for by the address.
  const context = await browser.newContext({ ...FORMS[tag], locale: tag === 'small' ? 'de-DE' : 'en-US' });
  const page = await openPage(context, `english-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/english-${tag}-${name}.png` });
  const look = async (what, within, opts = {}) => {
    const p = await probe(page, within);
    check(!p.missing, `${what}: on the screen`);
    check(p.russian.length === 0, `${what}: no Russian left${p.russian.length ? `: ${p.russian.slice(0, 6).map((t) => `«${t}»`).join(' ')}` : ''}`);
    if (!opts.anySize) check(p.small.length === 0, `${what}: no print under 13 points${p.small.length ? `: ${p.small.slice(0, 6).join('; ')}` : ''}`);
    check(p.out.length === 0 && !p.wide, `${what}: nothing out of the screen${p.out.length ? `: ${p.out.slice(0, 6).map((t) => `“${t}”`).join(' ')}` : ''}${p.wide ? ' (THE PAGE SCROLLS SIDEWAYS)' : ''}`);
  };
  const open = async (extra = '') => {
    await page.goto(`${url}/?dev=1&seed=${SEED}${extra}`);
    await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
    await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
    await page.evaluate(() => window.__oplot.setQuality('full'));
    await page.waitForTimeout(500);
  };

  // The first screen.
  await open();
  const first = await page.evaluate(() => ({ title: document.title, lang: document.documentElement.lang, h1: document.querySelector('[data-testid="lands"] h1')?.textContent, sw: document.querySelector('[data-testid="lang"]')?.textContent.trim(), manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') }));
  check(first.title === 'Dawnhold' && first.lang === 'en' && first.h1 === 'Dawnhold', `a browser that asks for no Russian gets English: the page is «${first.title}» (${first.lang}), the screen is headed «${first.h1}»`);
  check(first.sw === 'Русский' && /manifest\.en\./.test(first.manifest ?? ''), `the switch names the other language in its own letters («${first.sw}»); the page is installed by its English name (${first.manifest})`);
  const reach = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="lang"]'), r = b.getBoundingClientRect();
    const hit = (x, y) => { const el = document.elementFromPoint(x, y); return el === b || b.contains(el); };
    // Nothing of the screen lies over it or under it: not the castle of the first screen, not another button.
    // (The title by its letters, not by its box, which is as wide as the screen.)
    const letters = document.createRange();
    letters.selectNodeContents(document.querySelector('[data-testid="lands"] h1'));
    const others = [...[...document.querySelectorAll('[data-testid="lands"] button, [data-testid="lands"] img')].filter((el) => el !== b && !b.contains(el)).map((el) => el.getBoundingClientRect()), letters.getBoundingClientRect()]
      .filter((o) => o.width > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top).length;
    return { clear: hit(r.left + 4, r.top + 4) && hit(r.right - 4, r.bottom - 4) && hit(r.left + r.width / 2, r.top + r.height / 2), others, w: Math.round(r.width), h: Math.round(r.height) };
  });
  check(reach.clear && reach.others === 0 && reach.h >= 40, `the switch of the language lies clear of everything else on the screen (${reach.w}×${reach.h}; ${reach.others} thing(s) across it)`);
  await look('the first screen', '[data-testid="lands"]');
  await shot('01-lands');

  // The switch, there and back: remembered across a load.
  if (tag !== 'small') {
    await press('[data-testid="lang"]');
    await page.waitForFunction(() => document.title === 'Оплот' && document.querySelector('[data-testid="lands"] h1')?.textContent === 'Оплот', null, { timeout: 30_000 }).catch(() => {});
    let now = await page.evaluate(() => ({ title: document.title, kept: localStorage.getItem('oplot.lang'), sw: document.querySelector('[data-testid="lang"]')?.textContent.trim() }));
    check(now.title === 'Оплот' && now.kept === 'ru' && now.sw === 'English', `a press on the switch: the page comes anew in Russian («${now.title}»), the choice is kept (${now.kept}), the switch now says «${now.sw}»`);
    await open();
    check(await page.evaluate(() => document.title) === 'Оплот', 'loaded anew, the page is Russian still: the choice outweighs the browser');
    await press('[data-testid="lang"]');
    await page.waitForFunction(() => document.title === 'Dawnhold', null, { timeout: 30_000 }).catch(() => {});
    now = await page.evaluate(() => ({ title: document.title, kept: localStorage.getItem('oplot.lang') }));
    check(now.title === 'Dawnhold' && now.kept === 'en', `and back: «${now.title}» (${now.kept})`);
    await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  }

  // «Как играть».
  await press('[data-testid="help-open"]');
  await page.waitForSelector('[data-testid="help"]');
  await page.waitForTimeout(500);
  await look('How to play', '[data-testid="help"]');
  await shot('02-help');
  await page.evaluate(() => { const b = document.querySelector('[data-testid="help-body"]'); if (b) b.scrollTop = b.scrollHeight; });
  await page.waitForTimeout(300);
  await shot('03-help-end');
  await press(touch ? '[data-testid="help-close"]' : '[data-testid="help-done"]');

  // The perks.
  await open('&loadout=1');
  await press('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(600);
  await look('the perks', '[data-testid="loadout"]');
  const groups = await page.evaluate(() => [...document.querySelectorAll('[data-testid="loadout"] .lo-groups, [data-testid="loadout"] .lo-cards')].some((el) => el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible'));
  check(!groups || touch, 'the perks are in sight without a scroll inside the panel');
  await shot('04-loadout');
  if (touch) {
    for (const tab of ['army', 'fort']) {
      await press(`[data-testid="tab-${tab}"]`);
      await page.waitForTimeout(250);
      await look(`the perks, the tab «${tab}»`, '[data-testid="loadout"]');
    }
    await shot('05-loadout-fort');
  }
  await press('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(900);
  await look('the day', null);
  await shot('06-day');

  // A card of a spot, and the scouts.
  await page.evaluate(() => { const o = window.__oplot; o.state.gold += 40; o.game.battle.store.bump(); o.game.battle.overview(); });
  await page.waitForTimeout(1300);
  for (const [spot, name] of [['T3', 'tower'], ['BI2', 'infantry']]) {
    const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), spot);
    if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(500);
    await look(`the card of a ${name} spot`, '[data-testid="card"]');
    await shot(`07-card-${name}`);
    await press('[data-testid="card-close"]');
    await page.waitForTimeout(300);
  }
  if (await page.locator('[data-testid="scout"]').count() === 0) await press('[data-testid="scout-toggle"]');
  await page.waitForTimeout(300);
  await look('the scouts', '[data-testid="scout"]');
  await shot('08-scouts');

  // The night: its banner, the bar, the pause.
  await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'startNight' }));
  await page.waitForSelector('[data-testid="night-banner"]', { timeout: 10_000 });
  await page.waitForTimeout(400);
  const banner = await page.locator('[data-testid="night-banner"]').innerText();
  check(/Night 1/.test(banner), `the night's banner: «${banner.replace(/\n/g, ' · ')}»`);
  await look('the night', null);
  await shot('09-night-banner');
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await page.waitForTimeout(300);
  await look('the pause', '[data-testid="pause"]');
  check(await page.locator('[data-testid="pause-lang"]').innerText() === 'Русский', 'the pause has the switch of the language');
  await shot('10-pause');
  await press('[data-testid="resume"]');

  // The result.
  await toTheEnd(page);
  await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
  await page.waitForTimeout(900);
  await look('the result', '[data-testid="result"]');
  await shot('11-result');

  // A lesson of the first battle.
  await open('&tutorial=1');
  await press('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="tutorial"]', { timeout: 15_000 });
  await page.waitForTimeout(900);
  const lesson = (await page.locator('[data-testid="tutorial"]').innerText()).replace(/\n/g, ' ');
  check(/Enemies will come from the/.test(lesson) && /Skip/.test(lesson), `the first lesson: «${lesson}»`);
  await look('a lesson', null);
  await shot('12-lesson');
  await context.close();
}

export async function english(browser, url) {
  for (const tag of Object.keys(FORMS)) await play(browser, url, tag);
}
