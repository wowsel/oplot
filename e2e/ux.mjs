// The small things of the interface a first-time player meets: the perks of the battle in sight in
// the fight, the keys on the screen of perks, the sign of the king's bow; and the road of a newcomer
// from the first screen to the result, on a desk and on a phone — pictures of every stop, the texts
// too small for a phone (checked), and what is too small to press or does not fit (listed).
import { SEED, SHOTS, check, count, load, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));
const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** Every text in the page smaller than 13 points, with where it stands; what the developer's page adds is left out. */
export const smallTexts = (page) => page.evaluate(() => {
  const out = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent.trim() || el.closest('[data-testid="dev-mark"], .dev, script, style')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || el.offsetParent === null) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
    const size = parseFloat(st.fontSize);
    if (size >= 12.95) continue;
    const where = el.closest('[class]');
    out.set(`${size} .${[...(where?.classList ?? [])].join('.')} «${n.textContent.trim().slice(0, 28)}»`, true);
  }
  return [...out.keys()];
});

/** What can be pressed and is smaller than 40 points on a side (a finger on a phone); and what is cut by its box or by the screen. */
export const awkward = (page) => page.evaluate(() => {
  const small = [], cut = [];
  for (const el of document.querySelectorAll('button, [role="radio"], [role="tab"], input, a')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || el.closest('.dev, [data-testid="dev-mark"]')) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.pointerEvents === 'none') continue;
    const name = el.dataset.testid ?? el.className;
    if (Math.min(r.width, r.height) < 39.5) small.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1) {
      // What a panel scrolls into sight is not cut.
      let scroller = el.parentElement;
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (!scroller) cut.push(`${name} off the screen`);
    }
  }
  for (const el of document.querySelectorAll('.hud *')) {
    if (el.children.length > 0 || !el.textContent.trim() || el.closest('.dev, [data-testid="dev-mark"]')) continue;
    const st = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && st.overflow !== 'visible' && el.clientWidth > 0) cut.push(`«${el.textContent.trim().slice(0, 24)}» cut in .${el.className}`);
  }
  return { small: [...new Set(small)], cut: [...new Set(cut)] };
});

/** Holds the night's key or button until the night begins. */
async function startNight(page, touch) {
  if (touch) {
    const b = await page.locator('[data-testid="start-night"]').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const at = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1, radiusX: 8, radiusY: 8, force: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await page.waitForFunction(() => window.__oplot.state.phase === 'night', null, { timeout: 4000 }).catch(() => {});
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => window.__oplot.state.phase === 'night', null, { timeout: 4000 }).catch(() => {});
    await page.keyboard.up('Enter');
  }
}

/* ---------- the perks of the battle in the corner ---------- */

async function hudPerks(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe perks of the battle in sight in the fight (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `ux-hud-${tag}`);
  const size = (touch ? PHONE : DESK).viewport;
  // A battle without perks has no such button.
  await load(page, url, 'full', '&perks=');
  await press(page, '[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  const none = await page.evaluate(() => window.__oplot.state.loadout.perks.length);
  check(none > 0 || await count(page, 'hud-perks') === 0, `a battle with no perks (${none}) shows no button of perks`);
  await load(page, url, 'full', '&perks=farming,royalBow,army,fortifications');
  await press(page, '[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]', touch);
  await page.waitForSelector('[data-testid="hud-perks"]');
  await page.waitForTimeout(700);
  const taken = await page.evaluate(() => window.__oplot.state.loadout.perks);
  for (const phase of ['day', 'night']) {
    if (phase === 'night') {
      await page.evaluate(() => { window.__oplot.setInvulnerable(true); window.__oplot.game.battle.session.dispatch({ type: 'startNight' }); });
      await page.waitForTimeout(3200);
    }
    const seen = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="hud-perks"]');
      const r = b.getBoundingClientRect();
      const icons = [...b.querySelectorAll('.hud-perk')].map((i) => { const q = i.getBoundingClientRect(); return { id: i.dataset.perk, w: q.width, h: q.height, inside: q.left >= r.left - 1 && q.right <= r.right + 1 && q.top >= r.top - 1 && q.bottom <= r.bottom + 1 }; });
      const others = [...document.querySelectorAll('.topbar .chip, .squads > *, .corner-buttons > button, [data-testid="start-night"], [data-testid="ability"], [data-testid="whole-map"], [data-testid="to-king"], .notices > *')]
        .map((el) => ({ el, q: el.getBoundingClientRect() })).filter(({ q }) => q.width > 0)
        .filter(({ q }) => q.left < r.right - 1 && r.left < q.right - 1 && q.top < r.bottom - 1 && r.top < q.bottom - 1).map(({ el }) => el.dataset.testid ?? el.className);
      return { r: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right }, icons, others, list: document.querySelectorAll('[data-testid="hud-perks-list"]').length };
    });
    check(seen.icons.length === taken.length && seen.icons.every((i) => i.inside && i.w >= 18 && i.h >= 18),
      `${phase}: the button shows an icon for each of the ${taken.length} perks (${seen.icons.map((i) => `${i.id} ${Math.round(i.w)}`).join(', ')})`);
    check(seen.r.w >= 40 && seen.r.h >= 40 && seen.r.right <= size.width && seen.r.y >= 0 && seen.others.length === 0,
      `${phase}: it is ${Math.round(seen.r.w)}x${Math.round(seen.r.h)}, on the screen, over nothing else of the top${seen.others.length ? ` — over ${seen.others.join(', ')}` : ''}`);
    check(seen.list === 0, `${phase}: the list is closed until asked for: the field is free`);
    if (touch) check(seen.r.w * seen.r.h <= 0.02 * size.width * size.height, `${phase}: on the phone the button takes ${(100 * seen.r.w * seen.r.h / (size.width * size.height)).toFixed(1)}% of the screen`);
    await page.screenshot({ path: `${SHOTS}/ux-${tag}-hud-perks-${phase}.png` });
    // Asked for: a press on a phone, the pointer over it on a desk.
    if (touch) await page.tap('[data-testid="hud-perks"]'); else await page.hover('[data-testid="hud-perks"]');
    await page.waitForSelector('[data-testid="hud-perks-list"]', { timeout: 2000 }).catch(() => {});
    const list = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="hud-perks-list"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { rows: [...el.querySelectorAll('.hud-perk-row')].map((row) => ({ id: row.dataset.perk, name: row.querySelector('b').textContent, text: row.querySelector('p').textContent.length })), fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, scrolls: el.scrollHeight > el.clientHeight + 1 };
    });
    check(list !== null && list.rows.length === taken.length && list.rows.every((r) => r.name.length > 2 && r.text > r.name.length + 10) && list.fits,
      `${phase}: ${touch ? 'a press' : 'the pointer'} opens the list: ${list?.rows.map((r) => `«${r.name}»`).join(', ')}, each with its words, on the screen${list?.scrolls ? ' (it scrolls)' : ''}`);
    if (touch) check((await smallTexts(page)).filter((t) => t.includes('hud-perk')).length === 0, `${phase}: no text of the list is under 13 points`);
    await page.screenshot({ path: `${SHOTS}/ux-${tag}-hud-perks-${phase}-list.png` });
    // Away: a press elsewhere on a phone, the pointer off on a desk.
    if (touch) await page.touchscreen.tap(size.width * 0.4, size.height * 0.62); else await page.mouse.move(size.width * 0.4, size.height * 0.6);
    await page.waitForTimeout(250);
    check(await count(page, 'hud-perks-list') === 0, `${phase}: ${touch ? 'a press elsewhere' : 'the pointer off it'} closes the list`);
    if (!touch) {
      // A press keeps it open under a pointer that went away; one more closes it.
      await page.click('[data-testid="hud-perks"]');
      await page.mouse.move(size.width * 0.4, size.height * 0.6);
      await page.waitForTimeout(150);
      const kept = await count(page, 'hud-perks-list') === 1;
      await page.click('[data-testid="hud-perks"]');
      await page.mouse.move(size.width * 0.4, size.height * 0.6);
      await page.waitForTimeout(150);
      check(kept && await count(page, 'hud-perks-list') === 0, `${phase}: a press keeps the list open, one more closes it`);
    }
    if (await count(page, 'card') > 0) await page.evaluate(() => window.__oplot.game.battle.closeCard());
  }
  await context.close();
}

/* ---------- the keys on the screen of perks ---------- */

async function keys(browser, url) {
  console.log('\nthe keys on the screen of perks');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'ux-keys');
  await load(page, url, 'full', '&loadout=1');
  await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  const at = () => page.evaluate(() => {
    const el = document.querySelector('[data-cursor="true"]');
    if (!el) return null;
    const o = getComputedStyle(el);
    return { id: el.dataset.testid, group: el.closest('[data-testid^="group-"]')?.dataset.testid ?? null, outlined: o.outlineStyle !== 'none' && parseFloat(o.outlineWidth) >= 2, on: el.getAttribute('aria-checked') };
  });
  const chosen = () => page.evaluate(() => [...document.querySelectorAll('.lo-card[aria-checked="true"]')].map((el) => el.dataset.testid).join());
  check(await at() === null && /Enter/.test(await page.locator('[data-testid="loadout-start"]').innerText()), 'no cursor until an arrow is pressed: Enter is «В бой», as the button says');
  const before = await chosen();
  await page.keyboard.press('ArrowRight');
  const first = await at();
  check(first !== null && first.outlined && first.group === 'group-economy', `the first arrow shows the cursor, framed, in the first group: ${first?.id}`);
  check(!/Enter/.test(await page.locator('[data-testid="loadout-start"]').innerText()) && /Enter/.test(await page.locator('[data-testid="loadout-keys"]').innerText()),
    `with the cursor on a perk the button no longer claims Enter; the foot says: «${await page.locator('[data-testid="loadout-keys"]').innerText()}»`);
  const walk = [first.group];
  for (let i = 0; i < 3; i += 1) { await page.keyboard.press('ArrowRight'); walk.push((await at()).group); }
  check(walk.join() === 'group-economy,group-king,group-army,group-fort', `→ walks the groups: ${walk.join(' → ')}`);
  await page.keyboard.press('ArrowRight');
  check((await at()).group === 'group-fort', 'and stops at the last');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  const king = await at();
  await page.keyboard.press('ArrowDown');
  const lower = await at();
  check(king.group === 'group-king' && lower.group === 'group-king' && lower.id !== king.id, `← ← and ↓: within «Король» from ${king.id} down to ${lower.id}`);
  await page.screenshot({ path: `${SHOTS}/ux-desk-keys-cursor.png` });
  check(await chosen() === before, 'walking the cursor takes nothing');
  // Enter takes the perk under the cursor, and once more lets it go.
  const was = lower.on;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const taken = await at();
  check(await count(page, 'loadout') === 1 && taken.id === lower.id && taken.on !== was && taken.on === 'true', `Enter takes ${lower.id} (the battle does not begin)`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  check((await at()).on === 'false', 'Enter again lets it go');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const want = await chosen();
  // Down to the button, and Enter there is «В бой».
  for (let i = 0; i < 8 && (await at())?.id !== 'loadout-start'; i += 1) await page.keyboard.press('ArrowDown');
  const foot = await at();
  check(foot?.id === 'loadout-start' && foot.outlined && /Enter/.test(await page.locator('[data-testid="loadout-start"]').innerText()), '↓ past the last perk stands on «В бой», framed, and the button claims Enter again');
  await page.screenshot({ path: `${SHOTS}/ux-desk-keys-start.png` });
  // Up from the button: through the row of mutations, where the page has it open, and back into the group.
  await page.keyboard.press('ArrowUp');
  if (await page.evaluate(() => document.querySelector('[data-testid^="mutation-"][data-cursor="true"]') !== null)) await page.keyboard.press('ArrowUp');
  check((await at())?.group === 'group-king', '↑ goes back into the group');
  // Esc goes back to the lands with nothing begun.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="lands"]');
  check(await count(page, 'loadout') === 0 && await page.evaluate(() => window.__oplot.game.screen) === 'lands', 'Esc goes back to the lands');
  // And the whole road by keys alone: Enter on the lands, arrows, Enter on a perk, down, Enter.
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 8 && (await at())?.id !== 'loadout-start'; i += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 5000 }).catch(() => {});
  check(await page.evaluate(() => window.__oplot.game.screen) === 'battle', `by keys alone into the battle (perks taken before: ${want.replaceAll('perk-', '')})`);
  await context.close();
}

/* ---------- the record on the result: whose perks ---------- */

async function recordLine(browser, url) {
  console.log('\nthe record on the result: its perks are not taken for this battle\'s');
  for (const [name, best] of [['another battle\'s record', 999_999], ['a record set now', 1]]) {
    const context = await browser.newContext(DESK);
    const page = await openPage(context, 'ux-record');
    await page.addInitScript((n) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('oplot.meta', JSON.stringify({ version: 2, records: { greenford: n }, recordPerks: { greenford: ['loan', 'royalBow', 'army', 'masons'] }, settings: {} }));
      }
    }, best);
    await load(page, url, 'full', '&loadout=1');
    const card = await page.locator('[data-testid="land-greenford"] [data-testid="record"]').innerText();
    check(/взят с перками: .*Королевский лук/.test(card) && !/другом/.test(card), `the land's card says with what its record was taken: «${card}»`);
    await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForSelector('[data-testid="loadout"]');
    // This battle is played with the whirlwind, not the bow of the record.
    await page.click('[data-testid="perk-whirlwind"]');
    await page.click('[data-testid="loadout-start"]');
    await page.waitForSelector('[data-testid="pause-button"]');
    await page.evaluate(() => window.__oplot.runUntil(() => false));
    await page.waitForSelector('[data-testid="result"]');
    await page.waitForTimeout(500);
    const own = await page.locator('[data-testid="battle-set"]').innerText();
    const line = await page.locator('[data-testid="result-record"]').innerText();
    const isNew = await count(page, 'new-record') === 1;
    if (best > 1) {
      check(!isNew && /Вихрь/.test(own) && /Рекорд: 999999 — взят в другом бою, с перками: .*Королевский лук/.test(line),
        `${name}: the battle's own line names its perks («${own}»), and the record is said to be another battle's: «${line}»`);
    } else {
      check(isNew && /Вихрь/.test(own) && await count(page, 'record-set') === 0 && !/перк/.test(line), `${name}: no perks are listed beside the record — the battle's own line has them: «${line}»`);
    }
    await page.screenshot({ path: `${SHOTS}/ux-desk-record-${best > 1 ? 'elsewhere' : 'new'}.png` });
    await context.close();
  }
}

/* ---------- the sign of the king's bow ---------- */

async function bowSign(browser, url) {
  console.log('\nthe king with the bow: the ring of his reach while he stands');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'ux-bow');
  await load(page, url, 'full', '&perks=royalBow');
  await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    o.game.battle.session.dispatch({ type: 'startNight' });
    o.game.battle.runWith((st) => {
      const king = st.units.find((u) => u.id === 0);
      return st.phase !== 'night' || st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - king.x, u.y - king.y) < 6) ? null : [{ type: 'move', x: -1, y: 0 }];
    }, 4000);
    o.game.battle.session.dispatch({ type: 'move', x: 0, y: 0 });
    o.game.battle.toKing();
    o.game.battle.speed = 0;
  });
  await page.waitForTimeout(800);
  let clock = Math.ceil(await page.evaluate(() => performance.now()));
  const stepWith = async (dir, n) => {
    for (let i = 0; i < n; i += 1) {
      clock += 33;
      await page.evaluate(([ms, d]) => { const o = window.__oplot; o.game.battle.session.dispatch({ type: 'move', x: d, y: 0 }); o.stepShown(1, ms); o.game.battle.toKing(); }, [clock, dir]);
      await frames(page);
    }
  };
  /** How blue the ring's place is: the picture is read at the ring's east and west points, where no figure stands. */
  const ringAt = async () => {
    const geo = await page.evaluate(() => {
      const o = window.__oplot, k = o.state.units.find((u) => u.id === 0);
      const w = o.game.battle.world, range = (w.content.mods.royalBow && 5);
      return { c: o.screenOfCell(k.x, k.y), e: o.screenOfCell(k.x + range, k.y), range };
    });
    return geo;
  };
  // The ring is ten cells across: the whole of it is in the picture.
  const clipOf = (c) => ({ x: Math.max(0, Math.min(1330 - 1000, Math.round(c.x - 500))), y: Math.max(0, Math.min(800 - 720, Math.round(c.y - 360))), width: 1000, height: 720 });
  await stepWith(0, 30);
  const stand = await ringAt();
  const standPng = await page.screenshot({ clip: clipOf(stand.c) });
  await stepWith(1, 20);
  const walk = await ringAt();
  const walkPng = await page.screenshot({ clip: clipOf(walk.c) });
  await stepWith(0, 20);
  const again = await ringAt();
  const againPng = await page.screenshot({ clip: clipOf(again.c) });
  const shown = await page.evaluate(() => window.__oplot.game.battle.scene.bowReady);
  // The view itself says how much of the ring is drawn.
  const levels = [];
  await stepWith(1, 20); levels.push(await page.evaluate(() => window.__oplot.game.battle.scene.bowReady));
  await stepWith(0, 20); levels.push(await page.evaluate(() => window.__oplot.game.battle.scene.bowReady));
  check(shown > 0.9 && levels[0] < 0.05 && levels[1] > 0.9, `the ring is drawn while he stands (${shown.toFixed(2)}), gone on the walk (${levels[0].toFixed(2)}), back when he stops (${levels[1].toFixed(2)})`);
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 3 * 568 + 8, height: 470 });
  const cell = (png, label) => `<figure style="margin:4px;display:inline-block"><img src="data:image/png;base64,${png.toString('base64')}" width="560"><figcaption>${label}</figcaption></figure>`;
  await sheet.setContent(`<html><body style="margin:0;background:#1c1c1c;color:#eee;font:13px sans-serif"><p style="margin:6px"><b>the king with the bow</b>: the pale ring of his bow's reach is drawn while he stands and shoots, and is gone while he walks</p>${cell(standPng, 'stands: the ring, he shoots')}${cell(walkPng, 'walks: no ring, no shot')}${cell(againPng, 'stands again: the ring is back')}</body></html>`);
  await sheet.screenshot({ path: `${SHOTS}/ux-desk-bow-sign.png`, fullPage: true });
  await sheet.close();
  await context.close();
}

/* ---------- the road of a newcomer ---------- */

async function road(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe road of a first-time player (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `ux-road-${tag}`);
  const size = (touch ? PHONE : DESK).viewport;
  const small = new Map();
  const tiny = new Map();
  let n = 0;
  /** A stop of the road: its picture, and what is small or cut there. */
  const stop = async (name) => {
    n += 1;
    const file = `ux-road-${tag}-${String(n).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: `${SHOTS}/${file}` });
    const texts = await smallTexts(page);
    for (const t of texts) if (!small.has(t)) small.set(t, name);
    const a = await awkward(page);
    for (const t of a.small) if (!tiny.has(t)) tiny.set(t, name);
    console.log(`  [${file}]${touch && a.small.length ? ` under 40: ${a.small.join(', ')}` : ''}${a.cut.length ? ` | cut: ${a.cut.join(', ')}` : ''}${touch && texts.length ? ` | under 13: ${texts.length}` : ''}`);
  };
  const tapAt = (at) => (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
  const tryTo = async (what, fn) => { try { await fn(); } catch (e) { console.log(`  (the road could not ${what}: ${String(e.message).split('\n')[0]})`); } };
  const openSpot = async (id) => {
    await page.evaluate(() => window.__oplot.game.battle.closeCard());
    await page.evaluate(() => window.__oplot.game.battle.overview());
    await page.waitForTimeout(1300);
    const at = await page.evaluate((s) => window.__oplot.screenOfSpot(s), id);
    await tapAt(at);
    await page.waitForSelector('[data-testid="card"]', { timeout: 3000 });
    await page.waitForTimeout(350);
  };
  const spotOf = (kind, empty = true) => page.evaluate(([k, e]) => { const o = window.__oplot; return o.game.battle.world.land.spots.find((sp) => sp.kind === k && (!e || !o.state.buildings[sp.id]))?.id ?? null; }, [kind, empty]);

  // The first screen.
  await page.goto(`${url}/?dev=1&seed=${SEED}&tutorial=1&loadout=1&replays=1&hints=1`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await page.waitForSelector('[data-testid="lands"]');
  await stop('first-screen');
  await tryTo('open the settings', async () => {
    await press(page, '[data-testid="settings-open"]', touch);
    await page.waitForSelector('[data-testid="settings"]');
    await page.waitForTimeout(500);
    await stop('settings');
    await press(page, '[data-testid="settings-close"]', touch);
  });
  await tryTo('open the help', async () => {
    await press(page, '[data-testid="help-open"]', touch);
    await page.waitForSelector('[data-testid="help"]');
    await page.waitForTimeout(600);
    await stop('help-top');
    await page.evaluate(() => { const b = document.querySelector('[data-testid="help-body"]'); b.scrollTop = b.scrollHeight; });
    await stop('help-bottom');
    await press(page, touch ? '[data-testid="help-close"]' : '[data-testid="help-done"]', touch);
  });

  // The battle of the lessons.
  const t0 = Date.now();
  await press(page, '[data-testid="land-greenford"] [data-testid="play"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(900);
  const lesson = async () => ({ step: await page.locator('[data-testid="tutorial"]').getAttribute('data-step', { timeout: 1500 }).catch(() => null), text: await page.locator('[data-testid="tutorial"]').innerText({ timeout: 1500 }).catch(() => '') });
  const said = [];
  const note = async () => { const l = await lesson(); if (l.step && !said.some((s) => s.step === l.step)) said.push({ ...l, atSec: Math.round((Date.now() - t0) / 1000), tick: await page.evaluate(() => window.__oplot.state.tick) }); return l; };
  check(await page.evaluate(() => window.__oplot.state.loadout.perks.length) === 0 && await count(page, 'hud-perks') === 0, 'the battle of the lessons has no perks, and no button of perks');
  await note();
  check(await count(page, 'scout-new') === 0, 'in the battle of the lessons no enemy is introduced in the scouts\' list: the lessons speak there');
  await stop('lesson-1-build');
  await tryTo('open the scouts in the lessons', async () => {
    if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
    await stop('lesson-scouts');
    await press(page, '[data-testid="scout-toggle"]', touch);
  });
  await tryTo('build the marked tower', async () => {
    const at = await page.evaluate(() => window.__oplot.screenOfSpot('T3'));
    await tapAt(at);
    await page.waitForSelector('[data-testid="card"]');
    await page.waitForTimeout(350);
    await stop('lesson-1-card');
    await press(page, '[data-testid="build-arrowtower"]', touch);
    if (await count(page, 'card') > 0) await press(page, '[data-testid="card-close"]', touch);
  });
  await page.waitForTimeout(500);
  await note();
  await stop('lesson-2-king');
  // The king is walked to the pass by the game's own command, as the keys or the stick would.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    const timer = setInterval(() => {
      const step = document.querySelector('[data-testid="tutorial"]')?.dataset.step;
      if (step !== 'king') { clearInterval(timer); b.session.dispatch({ type: 'move', x: 0, y: 0 }); return; }
      const k = o.state.units.find((u) => u.id === 0);
      const lane = b.world.land.lanes[0], spot = b.world.land.spots.find((s) => s.id === lane.wallSpotId);
      const to = { x: spot.x + (spot.w ?? 1) / 2, y: spot.y + (spot.h ?? 1) / 2 };
      const d = Math.hypot(to.x - k.x, to.y - k.y) || 1;
      b.session.dispatch({ type: 'move', x: (to.x - k.x) / d, y: (to.y - k.y) / d });
    }, 100);
  });
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial"]')?.dataset.step === 'night', null, { timeout: 20_000 }).catch(() => {});
  await note();
  await stop('lesson-3-night');
  // A short press on «Начать ночь» starts nothing, and the word «удерживайте» flashes.
  await press(page, '[data-testid="start-night"]', touch);
  await page.waitForTimeout(150);
  const nudged = await page.locator('[data-testid="start-night"]').getAttribute('data-nudged');
  check(nudged === 'true' && await page.evaluate(() => window.__oplot.state.phase) === 'day', 'a short press on «Начать ночь» starts no night, and «удерживайте» flashes');
  await stop('night-button-nudged');
  await page.waitForTimeout(1500);
  await startNight(page, touch);
  await page.waitForTimeout(900);
  await stop('lesson-night-banner');
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial"]')?.dataset.step === 'ability', null, { timeout: 8000 }).catch(() => {});
  await note();
  await stop('lesson-4-ability');
  // The night is lived through at the game's own pace, as a newcomer does: the king stands at the pass and strikes his rush once.
  const nightFrom = Date.now();
  await page.waitForTimeout(6000);
  if (touch) await page.tap('[data-testid="ability"]').catch(() => {}); else await page.keyboard.press('Space');
  await page.waitForTimeout(1500);
  await stop('lesson-night-1-fight');
  await page.waitForFunction(() => window.__oplot.state.phase !== 'night', null, { timeout: 240_000 }).catch(() => {});
  const nightSec = Math.round((Date.now() - nightFrom) / 1000);
  await page.waitForTimeout(1200);
  const l5 = await note();
  await stop('lesson-5-morning');
  const lessonsSec = Math.round((Date.now() - t0) / 1000);
  console.log(`  the lessons, as they were said (${tag}):`);
  for (const s of said) console.log(`    ${s.step}: «${s.text.replace(/\s*Пропустить\s*$/, '').replace(/\n/g, ' ')}»`);
  console.log(`  the morning's lesson (${l5.step}); night 1 took about ${nightSec + 3} s by the clock of this machine; from «В бой» to the morning ${lessonsSec} s with a check that does not stop to read`);
  // The lessons go on to the third morning (their own check: «lessons»). This road leaves them here, as a
  // player in a hurry does, and walks the second day with no line to lead it.
  // The plaque goes by itself after a while: a press on one that has gone would wait for it in vain while the next lesson passes.
  const plaque = await count(page, 'morning');
  if (plaque > 0) await press(page, '[data-testid="morning"]', touch).catch(() => {});
  else console.log('  (the morning\'s plaque had gone by itself before the check pressed it)');
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial"]')?.dataset.step === 'scouts', null, { timeout: 6000 }).catch(() => {});
  await note();
  await stop('lesson-6-scouts');
  check(said.at(-1)?.step === 'scouts', `after the morning the lessons of the second day begin: the scouts${said.at(-1)?.step === 'scouts' ? '' : ` (the last said: ${said.at(-1)?.step}; now: ${JSON.stringify(await page.evaluate(() => { const b = window.__oplot.game.battle; return { step: b.tutorial?.step ?? null, shown: document.querySelector('[data-testid="tutorial"]')?.dataset.step ?? null, card: b.store.state.card, sel: b.store.state.selection, banner: b.store.state.banner !== null, morning: b.store.state.morning !== null, day: b.state.day }; }))})`}`);
  await press(page, '[data-testid="tutorial-skip"]', touch);
  await page.waitForTimeout(400);
  check(await count(page, 'tutorial') === 0, '«Пропустить» on the second day ends the lessons: nothing more is said');
  await stop('day-2-after-lessons');

  // Day 2 of the lessons' battle: what a newcomer sees with no line to lead him.
  check(await count(page, 'scout-new') === 0, 'on day 2 of the battle of the lessons still no enemy is introduced, and no hint is spent');
  // The empty spots are named on the field: on a phone always, at a desk with the whole land in sight.
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1500);
  const named = await page.evaluate(() => (window.__oplot.game.battle.scene.labelText ?? []).filter((t) => /^[А-Я][а-я]+$/.test(t ?? '')));
  check(['Башня', 'Пехота', 'Стрелки', 'Мельница', 'Рудник', 'Стена'].filter((w) => named.includes(w)).length >= 5, `with the whole land in sight the empty spots are named on the field, each kind where a name has room (at least five of the six): ${[...new Set(named)].join(', ')}`);
  await stop('spot-names');
  for (const kind of ['infantry', 'archers', 'mill', 'mine', 'wall', 'tower']) {
    await tryTo(`open the card of an empty ${kind}`, async () => {
      const id = await spotOf(kind);
      if (!id) return;
      await openSpot(id);
      if (kind === 'infantry' || kind === 'archers') {
        const tags = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="build-"]')].map((b) => [...b.closest('.offer').querySelectorAll('[data-testid="role-tags"] i')].map((i) => i.textContent)));
        check(tags.length >= 2 && tags.every((t) => t.length >= 1 && t.length <= 2) && new Set(tags.map((t) => t.join())).size === tags.length, `every squad of the ${kind} card has its own tags of a role: ${tags.map((t) => t.join(' + ')).join(' | ')}`);
      }
      await stop(`card-${kind}`);
    });
  }
  await tryTo('open the castle', async () => {
    await openSpot('castle');
    const pays = await page.locator('[data-testid="payback-castle"]').allInnerTexts();
    check(pays.length > 0 && pays.every((t) => /^(Окупится: \+\d+ золота до конца боя|Не окупится доходом: \+\d+ золота до конца боя из \d+)$/.test(t)), `the castle's card says what its income gives back in one short line: ${pays.map((t) => `«${t}»`).join(', ')}`);
    await stop('card-castle');
  });
  await tryTo('open the built tower', async () => { await openSpot('T3'); await stop('card-built-tower'); });
  await page.evaluate(() => { window.__oplot.game.battle.closeCard(); window.__oplot.giveGold(30); });
  await page.waitForTimeout(600);
  check(await count(page, 'tutorial') === 0, 'the battle taken up anew after «Пропустить» does not begin the lessons again');
  // A barracks is built and its squad chosen: the order and its hint.
  await tryTo('build a barracks and choose its squad', async () => {
    const id = await spotOf('infantry');
    await openSpot(id);
    await press(page, '[data-testid^="build-"]', touch);
    await page.evaluate(() => { window.__oplot.game.battle.closeCard(); window.__oplot.game.battle.toKing(); });
    await page.waitForTimeout(900);
    await stop('squad-built');
    const plate = await page.locator('[data-testid="squads"] button').first().getAttribute('data-roles');
    await press(page, '[data-testid="squads"] button', touch);
    await page.waitForTimeout(400);
    const who = await page.locator('[data-testid="order-who"]').innerText({ timeout: 1500 }).catch(() => '');
    check((plate ?? '').length > 0 && /[А-Я]/.test(who) && await page.locator('[data-testid="order-who"] .role-tags i').count() >= 1, `a squad's plate carries its role, and the squad chosen is named with it: «${who.replace(/\n/g, ' · ')}»`);
    await stop('squad-chosen');
    await page.evaluate(() => window.__oplot.game.battle.setSelection([]));
  });
  await tryTo('look at the night', async () => {
    await startNight(page, touch);
    await page.waitForTimeout(3500);
    await stop('night-2');
    await press(page, '[data-testid="pause-button"]', touch);
    await page.waitForSelector('[data-testid="pause"]');
    await page.waitForTimeout(600);
    await stop('pause');
    await press(page, '[data-testid="resume"]', touch);
  });
  // To the end of the battle, by the bot: the result a newcomer most likely meets.
  await page.evaluate(() => window.__oplot.playBot('sensible'));
  await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
  await page.waitForTimeout(600);
  const lost = await page.locator('[data-testid="result"]').getAttribute('data-result') === 'lost';
  const advice = await page.locator('[data-testid="result-advice"]').innerText({ timeout: 800 }).catch(() => null);
  if (lost) check(advice !== null && /ворота|больше/.test(advice), `a battle lost by one who has never won ends with a word of advice: «${advice}»`);
  else check(advice === null, 'a battle won has no word of advice on losing');
  await stop('result-first');

  // «Ещё раз»: the screen of perks, seen for the first time.
  await press(page, '[data-testid="again"]', touch);
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(400);
  const intro = await page.locator('[data-testid="loadout-intro"]').innerText({ timeout: 800 }).catch(() => null);
  check(intro !== null && /можно сразу в бой/.test(intro), `the first sight of the perks says that what is picked may be played at once: «${intro}»`);
  if (touch) check(await count(page, 'tab-icon') === await page.locator('.lo-tab.has-pick').count() && await count(page, 'tab-icon') > 0, `every tab of a group with a perk taken shows that perk's icon (${await count(page, 'tab-icon')})`);
  await stop('perks-screen');
  if (touch) {
    for (const g of ['king', 'army', 'fort']) {
      await tryTo(`open the tab ${g}`, async () => { await page.tap(`[data-testid="tab-${g}"]`); await page.waitForTimeout(200); await stop(`perks-tab-${g}`); });
    }
  }
  await press(page, '[data-testid="loadout-start"]', touch);
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(900);

  // The first real battle: the scouts' list is open by itself, and says a word of the enemy met for the first time.
  const opened = await count(page, 'scout') === 1;
  const news = await page.locator('[data-testid="scout-new"]').allInnerTexts();
  check(opened && news.length >= 1 && news.every((t) => /^Новый враг — /.test(t.trim()) && t.length > 30), `on day 1 of the first battle after the lessons the scouts' list opens by itself and introduces the enemy: ${news.map((t) => `«${t.trim().slice(0, 60)}…»`).join(', ')}`);
  check(await count(page, 'scout-label') === 1, 'the eye is named «Разведка» while there is room');
  await stop('real-day-1');
  await tryTo('open the perks of the battle', async () => {
    if (touch) await page.tap('[data-testid="hud-perks"]'); else await page.hover('[data-testid="hud-perks"]');
    await page.waitForSelector('[data-testid="hud-perks-list"]');
    await stop('real-hud-perks');
    await tapAt({ x: size.width * 0.4, y: size.height * 0.62 });
    if (!touch) await page.mouse.move(size.width * 0.4, size.height * 0.6);
    await page.evaluate(() => window.__oplot.game.battle.closeCard());
  });
  await tryTo('open the scouts', async () => {
    if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
    await stop('real-scouts');
  });
  for (const kind of ['infantry', 'archers', 'mill', 'tower']) {
    await tryTo(`open the card of an empty ${kind} with perks`, async () => {
      const id = await spotOf(kind);
      await openSpot(id);
      await stop(`real-card-${kind}`);
      if (touch) {
        await page.evaluate(() => { const c = document.querySelector('[data-testid="card"]'); const s = [...c.querySelectorAll('*')].find((el) => el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) ?? c; s.scrollTop = s.scrollHeight; });
        await stop(`real-card-${kind}-scrolled`);
      }
    });
  }
  await page.evaluate(() => window.__oplot.game.battle.closeCard());
  // Days and nights of the battle at their busiest, by the bot.
  for (const day of [5, 9]) {
    await tryTo(`see day ${day}`, async () => {
      await page.evaluate((d) => window.__oplot.playBot('sensible', (st) => st.phase === 'day' && st.day === d), day);
      await page.waitForTimeout(600);
      if (await count(page, 'result') > 0) return;
      const fresh = await page.evaluate(() => window.__oplot.game.battle.fresh);
      const told = await page.evaluate(() => [...document.querySelectorAll('[data-testid="scout-new"]')].map((el) => el.dataset.enemy));
      check(fresh.length === 0 ? true : await count(page, 'scout') === 1 && fresh.every((k) => told.includes(k)), `day ${day}: the enemies new to the player (${fresh.join(', ') || 'none'}) are introduced in the scouts' list, open by itself`);
      if (await count(page, 'scout') === 0) await press(page, '[data-testid="scout-toggle"]', touch);
      await stop(`real-day-${day}-scouts`);
      await page.evaluate(() => window.__oplot.game.battle.toKing());
      await startNight(page, touch);
      await page.waitForTimeout(1200);
      const bosses = fresh.filter((k) => k === 'brute' || k === 'chief');
      const warn = await page.locator('[data-testid="night-banner-warn"]').allInnerTexts();
      check(warn.length === bosses.length, `night ${day}: the banner names ${bosses.length === 0 ? 'no boss' : `the boss met for the first time (${bosses.join(', ')}): «${warn.join(' / ')}»`}`);
      if (bosses.length > 0) await stop(`real-night-${day}-banner`);
      await page.waitForTimeout(5000);
      await stop(`real-night-${day}`);
    });
  }
  await page.evaluate(() => window.__oplot.playBot('sensible'));
  await page.waitForSelector('[data-testid="result"]', { timeout: 20_000 });
  await page.waitForTimeout(600);
  // A night of the result, asked what its score was made of.
  await tryTo('ask a night of the result', async () => {
    const lossy = page.locator('.scores li.has-loss').first();
    const any = (await lossy.count()) > 0 ? lossy : page.locator('.scores li').first();
    if (touch) await any.tap(); else await any.hover();
    const why = await page.locator('[data-testid="night-why"]').innerText({ timeout: 1500 }).catch(() => null);
    check(why !== null && /^Ночь \d+ · за замок \d+/.test(why), `a ${touch ? 'press on' : 'pointer over'} a night of the result says what its score was made of: «${why}»`);
  });
  await stop('result-real');

  if (touch) {
    const list = [...small.entries()];
    for (const [t, where] of list) console.log(`    under 13 points: ${t} (first at ${where})`);
    check(list.length === 0, `on the phone no text of the road is under 13 points (${list.length} found on ${n} stops)`);
    for (const [t, where] of tiny) console.log(`    under 40 points: ${t} (first at ${where})`);
    check(tiny.size === 0, `on the phone nothing that is pressed is under 40 points on a side (${tiny.size} found on ${n} stops)`);
  }
  await context.close();
}

/** The small things of the interface, and the road of a newcomer. */
export async function ux(browser, url) {
  await hudPerks(browser, url, false);
  await hudPerks(browser, url, true);
  await keys(browser, url);
  await bowSign(browser, url);
  await recordLine(browser, url);
  await road(browser, url, false);
  await road(browser, url, true);
}
