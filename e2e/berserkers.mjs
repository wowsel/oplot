// Plan 30: the berserkers of the perk «Орден». On a desk and on a phone: the card of an infantry spot
// offers them under the perk only, with their own pictures and their words; by night the frenzy of one
// who fights on is drawn round him in three pictures as it grows, and is gone when he rests.
import { SEED, SHOTS, check, openPage } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

const lookAt = (page, x, y, zoom) => page.evaluate(([cx, cy, z]) => {
  const cam = window.__oplot.game.battle.scene.camera;
  cam.free();
  cam.zoom(z, innerWidth / 2, innerHeight / 2);
  const p = cam.worldToScreen(cx, cy);
  cam.pan(innerWidth / 2 - p.x, innerHeight / 2 - p.y);
}, [x, y, zoom]);

async function open(browser, url, touch, tag, perks) {
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `berserkers-${tag}`);
  await page.goto(`${url}/?dev=1&seed=${SEED}&perks=${perks}`);
  await page.waitForFunction(() => window.__oplot !== undefined && window.__oplot.art().settled, null, { timeout: 30_000 });
  await page.evaluate(() => window.__oplot.setQuality('full'));
  await (touch ? page.tap('[data-testid="land-greenford"] [data-testid="play"]') : page.click('[data-testid="land-greenford"] [data-testid="play"]'));
  await page.waitForSelector('[data-testid="pause-button"]');
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__oplot.giveGold(400); });
  await page.waitForTimeout(600);
  return { context, page };
}

/** The card of the first infantry spot, opened by a press on the field. */
async function infantryCard(page, touch) {
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1300);
  const at = await page.evaluate(() => window.__oplot.screenOfSpot('BI2'));
  if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const el = document.querySelector('[data-testid="card"]');
    const r = el.getBoundingClientRect();
    const offer = el.querySelector('[data-testid="build-berserkers"]')?.closest('.offer') ?? null;
    const img = offer?.querySelector('.pic img');
    return {
      builds: [...el.querySelectorAll('[data-testid^="build-"]')].map((b) => b.dataset.testid.slice(6)),
      whole: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && r.left >= -0.5,
      text: offer?.textContent ?? '', tag: offer?.querySelector('[data-testid="offer-perk"]')?.textContent.trim() ?? '',
      roles: [...(offer?.querySelectorAll('[data-testid="role-tags"] i') ?? [])].map((i) => i.textContent),
      pic: img && img.complete && img.naturalWidth > 0 ? new URL(img.src).pathname.split('/').pop() : null,
      small: [...(offer?.querySelectorAll('*') ?? [])].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getBoundingClientRect().height > 0 && Number.parseFloat(getComputedStyle(e).fontSize) < 12.95).length,
    };
  });
}

async function play(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe berserkers (${tag})`);
  const { context, page } = await open(browser, url, touch, tag, 'order');
  const shot = (name) => page.screenshot({ path: `${SHOTS}/berserkers-${tag}-${name}.png` });
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));

  const card = await infantryCard(page, touch);
  check(card.builds.includes('berserkers') && card.whole, `under «Орден» the card of an infantry spot offers them (${card.builds.join(', ')}) and is whole on the screen`);
  check(/Орден/.test(card.tag) && /клирик/i.test(card.text) && /building\.berserkers/.test(card.pic ?? ''), `with the perk that opened them, their own picture (${card.pic}) and their word: «${card.text.replace(/\s+/g, ' ').slice(0, 150)}»`);
  check(card.roles.length >= 1 && card.roles.length <= 2 && card.roles.some((r) => /ярост/.test(r)), `their tags of a role: ${card.roles.join(' + ')}`);
  if (touch) check(card.small === 0, 'no word of their offer is under 13 points on the phone');
  await shot('01-card');
  await press('[data-testid="build-berserkers"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const b = window.__oplot.game.battle;
    b.closeCard();
    for (const [spotId, variantId] of [['T1', 'clerics'], ['BI1', 'spearmen']]) b.act({ type: 'build', spotId, variantId });
    b.closeCard();
  });
  const built = await page.evaluate(() => { const st = window.__oplot.state; return { v: st.buildings.BI2?.variantId, men: st.units.filter((u) => u.kind === 'berserker').length, size: window.__oplot.game.battle.world.content.buildings.infantry.variants.find((x) => x.id === 'berserkers').squad.size }; });
  check(built.v === 'berserkers' && built.men === built.size, `a press builds their barracks; ${built.men} of them stand by it`);
  await page.evaluate(() => window.__oplot.game.battle.toKing());
  await page.waitForTimeout(700);
  const plate = await page.evaluate(() => { const el = document.querySelector('[data-testid="squad-BI2"]'); const i = el?.querySelector('img'); return el ? { roles: el.getAttribute('data-roles') ?? '', pic: i && i.complete && i.naturalWidth > 0 ? new URL(i.src).pathname.split('/').pop() : null } : null; });
  check(plate !== null && /unit\.berserker/.test(plate.pic ?? '') && plate.roles.length > 0, `their badge wears their picture and their role (${plate?.pic}; ${plate?.roles})`);
  const figure = await page.evaluate(() => {
    const o = window.__oplot, v = o.game.battle.scene, u = o.state.units.find((x) => x.kind === 'berserker'), f = u ? v.units.get(u.id) : null;
    const house = v.buildings?.get?.('BI2');
    return f ? { still: f.still.key, walk: f.walk?.key ?? null, strike: f.strike?.key ?? null, hit: f.strike?.hit ?? null, house: house?.skin?.key ?? null } : null;
  });
  check(figure !== null && /unit\.berserker$/.test(figure.still) && /unit\.berserker\.walk/.test(figure.walk ?? '') && /unit\.berserker\.strike/.test(figure.strike ?? ''), figure ? `they wear the pictures of the art: ${figure.still}, ${figure.walk}, ${figure.strike} (the blow on frame ${figure.hit}); their barracks: ${figure.house}` : 'no figure of a berserker');
  await lookAt(page, 19.5, 10.5, touch ? 1.6 : 2.2);
  await page.waitForTimeout(500);
  await shot('02-by-day');

  // The night, a step at a time with the clock held: the frenzy grows with the blows and is drawn in three pictures.
  await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.jumpToDay(3);
    o.setInvulnerable(true);
    b.speed = 0;
    window.__frenzy = { clock: 7_000_000, seen: {}, top: 0, rested: null };
    b.session.dispatch({ type: 'squadHold', squads: ['BI2'], x: 21.5, y: 9.5 });
    b.session.dispatch({ type: 'startNight' });
    o.stepShown(0, window.__frenzy.clock);
  });
  const watch = (want, max) => page.evaluate(async ([look, steps]) => {
    const o = window.__oplot, v = o.game.battle.scene, w = window.__frenzy;
    const lookOf = (s) => (s <= 0 ? 0 : s <= 3 ? 1 : s <= 6 ? 2 : 3);
    const keys = ['art.fx.frenzy', 'art.fx.frenzy.2', 'art.fx.frenzy.3'];
    for (let i = 0; i < steps && o.state.phase === 'night'; i += 1) {
      w.clock += 1000 / 30;
      o.stepShown(1, w.clock);
      await new Promise((r) => requestAnimationFrame(() => r()));
      for (const u of o.state.units) {
        if (u.kind !== 'berserker') continue;
        const stage = u.soldier?.frenzy ?? 0;
        w.top = Math.max(w.top, stage);
        const l = lookOf(stage);
        if (l === 0) continue;
        const f = v.units.get(u.id);
        const glows = v.stamps.filter((st) => st.visible && st.texture.key === keys[l - 1] && f && Math.abs(st.x - f.img.x) < 30 && Math.abs(st.y - f.img.y) < 80);
        if (!w.seen[l] && glows.length > 0) w.seen[l] = { id: u.id, stage, x: u.x, y: u.y, key: glows[0].texture.key, w: Math.round(glows[0].displayWidth), tick: o.state.tick };
      }
      if (w.seen[look]) break;
    }
    return { seen: w.seen, top: w.top, tick: o.state.tick, phase: o.state.phase, art: keys.filter((k) => v.scene.textures.exists(k)).length };
  }, [want, max]);
  let w = await watch(1, 2400);
  check(w.art === 3, `the three pictures of the frenzy are in the art (${w.art})`);
  check(w.seen[1] !== undefined, w.seen[1] ? `a berserker who has struck (stage ${w.seen[1].stage}) wears the first glow (${w.seen[1].key}, ${w.seen[1].w} points)` : `no frenzy was seen (top stage ${w.top} by step ${w.tick})`);
  w = await watch(3, 2400);
  const top = await page.evaluate(() => window.__oplot.game.battle.world.content.units.berserker.attack.frenzy.max);
  check(w.seen[2] !== undefined && w.seen[3] !== undefined && w.seen[2].w < w.seen[3].w && w.seen[1].w < w.seen[2].w,
    w.seen[3] ? `fighting on, he wears the second (stage ${w.seen[2].stage}, ${w.seen[2].w} points) and the third (stage ${w.seen[3].stage}, ${w.seen[3].w} points; the top is ${top}): each larger than the last` : `the frenzy did not reach its third picture (top stage ${w.top} of ${top} by step ${w.tick})`);
  if (w.seen[3]) {
    const at = await page.evaluate((id) => { const u = window.__oplot.state.units.find((x) => x.id === id); return u ? { x: u.x, y: u.y } : null; }, w.seen[3].id);
    if (at) await lookAt(page, at.x, at.y, touch ? 1.8 : 2.6);
    await page.evaluate(async () => { for (let i = 0; i < 3; i += 1) await new Promise((r) => requestAnimationFrame(() => r())); });
    await shot('03-full-frenzy');
  }
  // The morning takes the frenzy away, and its glow with it.
  const calm = await page.evaluate(async () => {
    const o = window.__oplot, v = o.game.battle.scene;
    o.stepShown(0, null);
    o.game.battle.speed = 1;
    o.runUntil((st) => st.phase !== 'night');
    await new Promise((r) => setTimeout(r, 700));
    return { phase: o.state.phase, stages: o.state.units.filter((u) => u.kind === 'berserker').map((u) => u.soldier?.frenzy ?? 0), glows: v.stamps.filter((st) => st.visible && /fx\.frenzy/.test(st.texture.key)).length };
  });
  check(calm.phase === 'day' && calm.stages.every((s) => s === 0) && calm.glows === 0, `by the morning nobody is in a frenzy and no glow is drawn (${calm.phase}; stages ${calm.stages.join(' ')}; glows ${calm.glows})`);
  await context.close();

  // Without the perk the card does not offer them.
  const plain = await open(browser, url, touch, `${tag}-plain`, 'army');
  const other = await infantryCard(plain.page, touch);
  check(!other.builds.includes('berserkers') && other.builds.length > 0, `without «Орден» the card of an infantry spot does not offer them (${other.builds.join(', ')})`);
  await plain.context.close();
}

export async function berserkers(browser, url) {
  await play(browser, url, false);
  await play(browser, url, true);
}
