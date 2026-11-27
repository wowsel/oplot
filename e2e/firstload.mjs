// The first load: what the first screen waits for, what comes behind it, and what a battle waits for.
//   sh e2e/docker.sh firstload
// A check with numbers in it. The first screen is the list of lands with the castle on its cards (the
// field is not seen behind it); everything else is sent for behind it, in the order a new player meets
// it. A battle asked for before its pictures are in waits for them under a veil with a count; a battle
// asked for when they are in — and a returning player's, whose pictures the worker kept — begins at once.
// Sizes are as the check's server sends them (not compressed), with no cache unless said otherwise.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const shotOf = (page) => (name) => page.screenshot({ path: `${SHOTS}/firstload-${name}.png` });

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const LANDS = ['greenford', 'stonepass', 'serpentine'];
/** The ceilings of the first screen: it must not creep back to fetching the battle's pictures. */
export const FIRST_SCREEN = { pictureMb: 1.2, pictures: 10, allMb: 3.6 };
const mb = (b) => (b / 1e6).toFixed(2);
const kindOf = (u) => (/\/audio\/music\//.test(u) ? 'music' : /\/audio\//.test(u) ? 'sounds' : /\.(png|webp|jpg|svg)/.test(u) ? 'pictures' : /\.js/.test(u) ? 'code' : 'other');

/** Every answer the page gets, with its size; `mark()` is the count so far. */
function watch(page) {
  const got = [], asked = [];
  page.on('request', (r) => asked.push(r.url()));
  page.on('response', (r) => {
    const item = { url: r.url(), bytes: 0, worker: r.fromServiceWorker() };
    got.push(item);
    const len = Number(r.headers()['content-length'] ?? 0);
    if (len > 0) item.bytes = len; else r.body().then((b) => { item.bytes = b.length; }).catch(() => {});
  });
  const part = (from, to) => got.slice(from, to ?? got.length);
  const bytes = (list) => list.reduce((a, x) => a + x.bytes, 0);
  const kinds = (list) => {
    const by = {};
    for (const x of list) by[kindOf(x.url)] = (by[kindOf(x.url)] ?? 0) + x.bytes;
    return Object.entries(by).map(([k, b]) => `${k} ${mb(b)}`).join(', ');
  };
  /**
   * What the first screen itself sends for: everything asked for before the ground of the field, which
   * is the first thing sent for behind that screen. (Counted by the order of asking, not by the clock:
   * from the same machine the answers come faster than the page is put together.)
   */
  const first = () => {
    const end = asked.findIndex((u) => /\/ground[^/]*\.(webp|png|jpg)/.test(u));
    const urls = new Set(asked.slice(0, end < 0 ? asked.length : end));
    return got.filter((x) => urls.has(x.url));
  };
  return {
    got, part, bytes, kinds, first, mark: () => got.length,
    sum: (from, to) => `${part(from, to).length} requests, ${mb(bytes(part(from, to)))} MB`,
    pictures: (from, to) => part(from, to).filter((x) => kindOf(x.url) === 'pictures'),
  };
}

/** Presses «В бой» on a land and waits for the battle's pictures; says how long it took and whether the veil was shown. */
async function begin(page, land) {
  await page.evaluate(() => {
    window.__veil = { seen: false, least: null };
    const look = () => {
      const el = document.querySelector('[data-testid="loading-land"]');
      if (el) { window.__veil.seen = true; window.__veil.text = el.textContent; }
    };
    window.__veilWatch = new MutationObserver(look);
    window.__veilWatch.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const t0 = Date.now();
  await page.click(`[data-testid="land-${land}"] [data-testid="play"]`);
  await page.waitForFunction(() => window.__oplot.art().battle.ready && document.querySelector('[data-testid="loading-land"]') === null
    && document.querySelector('[data-testid="pause-button"]') !== null, null, { timeout: 90_000 });
  const ms = Date.now() - t0;
  const veil = await page.evaluate(() => { window.__veilWatch.disconnect(); return window.__veil; });
  return { ms, veil };
}

async function cold(browser, url) {
  console.log('\nthe first screen, nothing kept');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'firstload');
  const w = watch(page);
  const t0 = Date.now();
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 60_000 });
  const listMs = Date.now() - t0;
  await page.waitForFunction(() => window.__oplot.art().front, null, { timeout: 60_000 });
  const frontMs = Date.now() - t0, atFront = w.mark();
  const art = await page.evaluate(() => window.__oplot.art());
  await shotOf(page)('01-first-screen');
  await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 120_000 });
  const settledMs = Date.now() - t0;
  await page.mouse.click(700, 40);
  await page.waitForTimeout(3000);
  const atAll = w.mark();
  const first = w.first(), pics = first.filter((x) => kindOf(x.url) === 'pictures');
  console.log(`  the first screen sends for ${first.length} requests, ${mb(w.bytes(first))} MB — ${w.kinds(first)}; pictures: ${pics.map((x) => x.url.split('/').pop().split('?')[0]).join(', ')}`);
  console.log(`  here the list of lands shows in ${listMs} ms and the castle of its cards is in at ${frontMs} ms; by then ${w.sum(0, atFront)} have come (the page is put together slower than this machine answers)`);
  console.log(`  behind it, by itself: ${atAll - first.length} requests, ${mb(w.bytes(w.part(0, atAll)) - w.bytes(first))} MB more; ${w.sum(0, atAll)} in all (${settledMs} ms to the last picture) — ${w.kinds(w.part(0, atAll))}`);
  check(first.length > 0 && w.got.length > first.length, `the ground of the field is sent for behind the first screen: ${first.length} of ${w.got.length} answers are that screen's own`);
  check(art.loaded < art.total / 4, `the first screen does not wait for the battle's pictures: ${art.loaded} of ${art.total} are in when it is whole`);
  check(pics.length <= FIRST_SCREEN.pictures && w.bytes(pics) <= FIRST_SCREEN.pictureMb * 1e6,
    `the first screen's pictures: ${pics.length} files, ${mb(w.bytes(pics))} MB (no more than ${FIRST_SCREEN.pictures} files and ${FIRST_SCREEN.pictureMb} MB)`);
  check(w.bytes(first) <= FIRST_SCREEN.allMb * 1e6, `the first screen in all: ${mb(w.bytes(first))} MB (no more than ${FIRST_SCREEN.allMb} MB: the sounds and the music wait for it)`);
  const after = await page.evaluate(() => window.__oplot.art());
  check(after.settled && after.failed.length === 0 && after.loaded === after.total, `behind the first screen every picture comes: ${after.loaded} of ${after.total}`);
  await context.close();
}

async function battles(browser, url) {
  console.log('\nthe first battle on each land, nothing kept');
  for (const land of LANDS) {
    // The patient player: «В бой» when the page has sent for everything it sends for by itself.
    {
      const context = await browser.newContext(DESK);
      const page = await openPage(context, 'firstload');
      const w = watch(page);
      await page.goto(`${url}/?dev=1&seed=${SEED}`);
      await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 120_000 });
      await page.mouse.click(700, 40);
      await page.waitForTimeout(3000);
      const before = w.mark();
      const { ms, veil } = await begin(page, land);
      await page.waitForTimeout(6000);
      console.log(`  ${land}, after everything came: the battle adds ${w.sum(before)} — ${w.kinds(w.part(before))}; on the field in ${ms} ms${veil.seen ? ', under the veil' : ', no veil'}`);
      if (land === 'greenford') check(!veil.seen, 'a battle asked for when its pictures are in begins with no veil');
      await context.close();
    }
    // The hasty one: «В бой» the moment the list shows.
    {
      const context = await browser.newContext(DESK);
      const page = await openPage(context, 'firstload');
      const w = watch(page);
      await page.goto(`${url}/?dev=1&seed=${SEED}`);
      await page.waitForSelector(`[data-testid="land-${land}"] [data-testid="play"]`, { timeout: 60_000 });
      const { ms, veil } = await begin(page, land);
      const at = w.mark();
      const art = await page.evaluate(() => window.__oplot.art());
      console.log(`  ${land}, at once: the battle's pictures are in ${ms} ms after «В бой»${veil.seen ? ` (veil: «${veil.text}»)` : ' (no veil)'}; from the opening of the page ${w.sum(0, at)} — ${w.kinds(w.part(0, at))}; ${art.loaded} of ${art.total} pictures in`);
      check(art.battle.ready && art.failed.length === 0, `${land}: the battle begins with its buildings, figures and ground in`);
      await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 120_000 });
      const all = await page.evaluate(() => window.__oplot.art());
      check(all.loaded === all.total, `${land}: the rest comes during the battle: ${all.loaded} of ${all.total}`);
      await context.close();
    }
  }
}

/** A slow line: the veil is shown with its count, and goes when the battle's pictures are in. */
async function slow(browser, url) {
  console.log('\na slow line (4 Mbit/s)');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'firstload');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 4e6 / 8, uploadThroughput: 1e6 / 8 });
  const t0 = Date.now();
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForSelector('[data-testid="lands"]', { timeout: 120_000 });
  const listMs = Date.now() - t0;
  await page.waitForFunction(() => window.__oplot.art().front, null, { timeout: 120_000 });
  const frontMs = Date.now() - t0;
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  const veil = await page.waitForSelector('[data-testid="loading-land"]', { timeout: 10_000 }).then(() => true).catch(() => false);
  check(veil, 'on a slow line the battle waits for its pictures under a veil');
  if (veil) {
    await page.waitForFunction(() => /[1-9]\d?%/.test(document.querySelector('[data-testid="loading-land"]')?.textContent ?? '') || document.querySelector('[data-testid="loading-land"]') === null, null, { timeout: 30_000 });
    const text = await page.locator('[data-testid="loading-land"]').textContent().catch(() => null);
    check(text === null || /\d+%/.test(text), `the veil counts: «${text}»`);
    await shotOf(page)('02-veil');
    const t1 = Date.now();
    const gone = await page.waitForSelector('[data-testid="loading-land"]', { state: 'detached', timeout: 120_000 }).then(() => true).catch(() => false);
    const art = await page.evaluate(() => window.__oplot.art());
    check(gone && art.battle.ready, `the veil goes when the battle's pictures are in (${Date.now() - t1} ms after the still; ${art.loaded} of ${art.total} pictures by then)`);
    await shotOf(page)('03-after-veil');
  }
  console.log(`  the list of lands in ${listMs} ms, the first screen whole in ${frontMs} ms`);
  await context.close();
}

/** A returning player: the worker kept everything; nothing is waited for. */
async function warm(browser, url) {
  console.log('\na returning player (the worker kept the game)');
  const context = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  const page = await openPage(context, 'firstload');
  await page.goto(`${url}/?dev=1&seed=${SEED}`);
  await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 60_000 });
  const ready = await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)).catch(() => false);
  check(ready, 'the worker is set');
  // Once under the worker, to the last picture: it keeps what is asked for.
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 120_000 });
  await page.mouse.click(700, 40);
  await page.waitForTimeout(3000);
  const w = watch(page);
  const t0 = Date.now();
  await page.reload();
  await page.waitForSelector('[data-testid="lands"]', { timeout: 60_000 });
  const listMs = Date.now() - t0;
  await page.waitForFunction(() => window.__oplot.art().front, null, { timeout: 60_000 });
  const frontMs = Date.now() - t0;
  await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 120_000 });
  const settledMs = Date.now() - t0;
  const net = w.got.filter((x) => !x.worker);
  console.log(`  the list of lands in ${listMs} ms, the first screen whole in ${frontMs} ms, the last picture in ${settledMs} ms; ${w.got.length} answers, ${net.length} of them not from the worker${net.length ? ` (${net.slice(0, 4).map((x) => x.url.split('/').pop()).join(', ')})` : ''}`);
  const pictures = net.filter((x) => kindOf(x.url) === 'pictures');
  check(pictures.length === 0, `no picture is fetched again: ${pictures.length} came past the worker`);
  // Asked for a moment after the list shows, as a person would: no step of loading.
  await page.reload();
  await page.waitForSelector('[data-testid="land-greenford"] [data-testid="play"]', { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const { ms, veil } = await begin(page, 'greenford');
  check(!veil.seen, `a returning player's battle begins with no veil (${ms} ms to the field)`);
  // And pressed at the very moment the list shows (the battle just begun is not to be gone back into).
  await page.addInitScript(() => { try { localStorage.removeItem('oplot.battle'); } catch { /* nothing kept */ } });
  await page.reload();
  await page.waitForSelector('[data-testid="land-greenford"] [data-testid="play"]', { timeout: 60_000 });
  const hasty = await begin(page, 'greenford');
  console.log(`  pressed the moment the list shows: on the field in ${hasty.ms} ms${hasty.veil.seen ? `, the veil was shown («${hasty.veil.text}»)` : ', no veil'}`);
  await context.close();
}

/** The numbers alone, for the notes on the ceiling. */
export async function loadNumbers(browser, url) {
  await cold(browser, url);
  await battles(browser, url);
  await warm(browser, url);
}

export async function firstload(browser, url) {
  await cold(browser, url);
  await battles(browser, url);
  await slow(browser, url);
  await warm(browser, url);
}
