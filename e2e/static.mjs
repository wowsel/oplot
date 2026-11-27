// The build for a public static host (`npm run build:static`, into dist-static/), by name: served under
// a path of its own, as a host serves a project under its name, it loads, shows its lands and plays the
// first one — with no file it asks for missing, nothing asked outside its path, nothing sent to /api,
// and no word on any screen about sending records. On a desk and on a phone.
import { existsSync } from 'node:fs';
import { check, openPage } from './lib.mjs';
import { serve } from './server.mjs';

const PREFIX = '/oplot/';
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

async function one(browser, base, opts, tag) {
  console.log(`\nthe static build under ${PREFIX} (${tag})`);
  const touch = opts.hasTouch === true;
  const context = await browser.newContext(opts);
  const page = await openPage(context, `static-${tag}`);
  const asked = [], missing = [];
  page.on('request', (r) => asked.push(new URL(r.url())));
  page.on('response', (r) => { if (r.status() >= 400) missing.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on('requestfailed', (r) => missing.push(`failed ${new URL(r.url()).pathname}`));
  await page.goto(`${base}${PREFIX}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const lands = await page.locator('section[data-testid^="land-"]').count();
  check(lands >= 3, `the first screen shows its ${lands} lands`);
  const sel = '[data-testid="land-greenford"] [data-testid="play"]';
  await (touch ? page.tap(sel) : page.click(sel));
  if (await page.waitForSelector('[data-testid="loadout"]', { timeout: 3000 }).then(() => true).catch(() => false)) await (touch ? page.tap('[data-testid="loadout-start"]') : page.click('[data-testid="loadout-start"]'));
  const playing = await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 }).then(() => true).catch(() => false);
  // The battle is given a while: its art, its sounds, its first lesson.
  await page.waitForTimeout(4000);
  check(playing, 'the first land is played');
  const own = asked.filter((u) => u.origin === base);
  const outside = own.filter((u) => !u.pathname.startsWith(PREFIX)).map((u) => u.pathname);
  const api = asked.filter((u) => u.pathname.includes('/api')).map((u) => u.href);
  check(missing.length === 0, `no file asked for is missing (${own.length} asked)${missing.length ? `: ${missing.slice(0, 6).join(', ')}` : ''}`);
  check(outside.length === 0, `nothing is asked outside ${PREFIX}${outside.length ? `: ${[...new Set(outside)].slice(0, 6).join(', ')}` : ''}`);
  check(api.length === 0, `nothing is sent to /api${api.length ? `: ${api.join(', ')}` : ''}`);
  // Back on the first screen: no settings of records, no word of sending them.
  await page.evaluate(() => window.scrollTo(0, 0));
  const words = await page.evaluate(() => document.body.innerText);
  check(!/автор|записи парт/i.test(words), 'no screen speaks of sending records');
  await context.close();
}

export async function statichost(browser) {
  if (!existsSync('dist-static/index.html')) { check(false, 'dist-static/ is not built: `npm run build:static` (e2e/docker.sh builds it when `static` is asked for)'); return; }
  const { url, close } = await serve('dist-static', { prefix: PREFIX, api: (req, res) => { req.resume(); res.writeHead(500); res.end(); } });
  try {
    await one(browser, url, DESK, 'desk');
    await one(browser, url, PHONE, 'phone');
  } finally {
    await close();
  }
}
