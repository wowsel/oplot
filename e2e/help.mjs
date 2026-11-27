// «Как играть»: from the lands and from the pause, at a desk and on a phone.
import { SHOTS, check, count, load, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

async function one(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\n«Как играть» (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `help-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/help-${tag}-${name}.png` });
  await load(page, url);

  await press('[data-testid="help-open"]');
  await page.waitForSelector('[data-testid="help"]');
  await page.waitForTimeout(500);
  const buildings = await page.locator('[data-testid="help-buildings"] li').count();
  const enemies = await page.locator('[data-testid="help-enemies"] li').count();
  const pics = await page.evaluate(() => [...document.querySelectorAll('[data-testid="help"] .help-pic img')].filter((i) => i.complete && i.naturalWidth > 0).length);
  const kinds = await page.evaluate(() => { const u = window.__oplot.game.battle.world.content.units; return Object.values(u).filter((x) => x.side === 'enemy').length; });
  check(buildings === 7 && enemies === kinds && enemies >= 7, `the lands open «Как играть»: ${buildings} buildings, ${enemies} enemies`);
  check(pics >= 10, `each line has its picture (${pics} shown)`);
  const box = await page.locator('.help').boundingBox();
  const vp = page.viewportSize();
  check(box.y >= 0 && box.y + box.height <= vp.height + 0.5 && box.x >= 0 && box.x + box.width <= vp.width + 0.5, 'the panel fits the screen');
  const scroll = await page.locator('[data-testid="help-body"]').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  check(scroll.sh > scroll.ch, `the panel scrolls (${scroll.ch} of ${scroll.sh} points shown)`);
  await shot('01-from-lands');
  await page.locator('[data-testid="help-body"]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(200);
  await shot('02-scrolled');
  if (!touch) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    check((await stateOf(page)).screen === 'lands', 'Enter behind it does not start a battle');
    await page.keyboard.press('Escape');
  } else await press('[data-testid="help-done"]');
  await page.waitForTimeout(200);
  check(await count(page, 'help') === 0, `${touch ? '«Закрыть»' : 'Esc'} closes it`);

  // From the pause: the battle stays paused under it, and the pause is there after.
  await press('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(700);
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await press('[data-testid="pause-help"]');
  await page.waitForSelector('[data-testid="help"]');
  const t0 = (await stateOf(page)).tick;
  await page.waitForTimeout(1000);
  const s = await stateOf(page);
  check(s.paused && s.tick === t0, `the battle stays paused while it is open (tick ${t0} → ${s.tick})`);
  await shot('03-from-pause');
  if (touch) await press('[data-testid="help-close"]');
  else await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(await count(page, 'help') === 0 && await count(page, 'pause') === 1 && (await stateOf(page)).paused, 'closed, it leaves the pause as it was');
  await context.close();
}

export async function help(browser, url) {
  await one(browser, url, false);
  await one(browser, url, true);
}
