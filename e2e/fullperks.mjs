// Whole battles with perks, watched: ten nights on Greenford through the game's own loop at ×4, on a
// desk and on a phone. The purchases and the king's hand are a bot's of the balance run, given as
// commands; every screen is opened through the UI once a battle. Asked for by name: it is long.
import { SHOTS, check, load, openPage, stateOf, stored } from './lib.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

const BATTLES = {
  a: { title: 'the default loadout, spearmen where the hounds come', perks: null, bot: 'ownermixed', third: [] },
  b: {
    title: '«Хозяйство», «Королевский лук», «Армия», «Укрепления»: every third variant',
    perks: { economy: 'farming', king: 'royalBow', army: 'army', fort: 'fortifications' },
    bot: 'sensible+bakery+deepmine+infiltrators+knights+tartower',
    third: ['bakery', 'deepmine', 'infiltrators', 'knights', 'tartower'],
    // The bot's purchases keep the castle standing; what the perks open is raised to the third level besides,
    // with gold the check adds for it (said in the log): the deep mine on day 3, the second levels by day 6, the third by day 8.
    extra: { 3: [['R2', 'deepmine']], 5: [['castle', 2]], 6: [['third', 2]], 7: [['castle', 3]], 8: [['third', 3]], 9: [['third', 3]], 10: [['third', 3]] },
  },
};

// Plan 25: the land of the march, with the default perks and the row of towers the land is tuned by.
BATTLES.serpentine = { title: '«Змеиная тропа»: the default loadout, towers by their places', land: 'serpentine', perks: null, bot: 'towers-mix', third: [] };

// Plan 27: the perk «Орден» in place of the fort perk of the default loadout; the bot builds houses where it would build towers.
BATTLES.order = { title: '«Орден»: houses of mages and clerics on the tower spots', perks: { fort: 'order' }, bot: 'sensible+order', third: [] };

// Plan 26: three mutations over the default perks. The battle need not be won: it must come to its result.
BATTLES.mutations = { title: '«Орда», «Закалённые», «Скороходы» over the default loadout', perks: null, mutations: ['horde', 'hardened', 'swift'], bot: 'sensible', third: [] };

const NIGHT_LIMIT_MS = 420_000;
const median = (xs) => { const s = [...xs].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** Chooses the perks on the screen of the loadout, as a player would, and goes into battle. */
async function choose(page, touch, perks, land = 'greenford', mutations = []) {
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await press(`[data-testid="land-${land}"] [data-testid="play"], [data-testid="land-${land}"] [data-testid="new-battle"]`);
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  for (const [group, id] of Object.entries(perks ?? {})) {
    if (touch) { await press(`[data-testid="tab-${group}"]`); await page.waitForTimeout(120); }
    if (await page.locator(`[data-testid="perk-${id}"]`).getAttribute('aria-checked') !== 'true') await press(`[data-testid="perk-${id}"]`);
    await page.waitForTimeout(80);
  }
  if (mutations.length > 0 && touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  for (const id of mutations) {
    if (await page.locator(`[data-testid="mutation-${id}"]`).getAttribute('aria-checked') !== 'true') await press(`[data-testid="mutation-${id}"]`);
    await page.waitForTimeout(80);
  }
  if (mutations.length > 0) await page.screenshot({ path: `${SHOTS}/full-mutations-${touch ? 'phone' : 'desk'}-d00-loadout.png` });
  await press('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(700);
}

/** Holds «Начать ночь» as a player does. */
async function holdNight(page, touch) {
  const box = await page.locator('[data-testid="start-night"]').boundingBox();
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: at.x, y: at.y }] });
    await page.waitForTimeout(900);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.waitForTimeout(900);
    await page.mouse.up();
  }
  await page.waitForTimeout(200);
}

/** The bot, the counters of frames and of what happened, set on the battle of the page. */
const arm = (page, record, bow) => page.evaluate(([rec, withBow]) => {
  const o = window.__oplot;
  o.setSpeed(4);
  const seen = { kingShots: 0, volleys: 0, abilities: 0, fired: {}, leaps: 0, returned: 0 };
  window.__full = { frames: [], seen, bot: o.bot(rec), added: 0 };
  o.game.battle.session.onEvents((events) => {
    for (const e of events) {
      if (e.type === 'unitShot' && e.unitId === 0) seen.kingShots += 1;
      if (e.type === 'abilityUsed') { seen.abilities += 1; if (e.ability === 'volley') seen.volleys += 1; }
      if (e.type === 'modTriggered') seen.fired[e.modId] = (seen.fired[e.modId] ?? 0) + 1;
      if (e.type === 'unitLeapt') seen.leaps += 1;
      if (e.type === 'soldierReturned') seen.returned += 1;
    }
  });
  let last = performance.now();
  const frame = (now) => { window.__full.frames.push(now - last); last = now; window.__full.raf = requestAnimationFrame(frame); };
  window.__full.raf = requestAnimationFrame(frame);
  window.__full.timer = setInterval(() => {
    const st = o.state;
    if (o.game.battle.store.state.paused) return;
    window.__full.bot.step();
    // The king with the bow looses his volley when there is someone before him.
    if (withBow && st.phase === 'night' && st.king.abilityCooldown <= 0) {
      const k = st.units.find((u) => u.id === 0);
      if (k && st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - k.x, u.y - k.y) < 4.5)) o.game.battle.session.dispatch({ type: 'ability' });
    }
  }, 40);
}, [record, bow]);

async function play(browser, url, which, touch) {
  const battle = BATTLES[which];
  const tag = `${which}-${touch ? 'phone' : 'desk'}`;
  console.log(`\na whole battle with perks (${tag}): ${battle.title}`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `fullperks-${tag}`);
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'warning' && !/Service Worker registration blocked/.test(m.text())) warnings.push(m.text()); });
  await load(page, url, 'full', '&loadout=1');
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/full-${tag}-${name}.png` });
  await choose(page, touch, battle.perks, battle.land, battle.mutations ?? []);
  let s = await stateOf(page);
  if (battle.land) check(await page.evaluate(() => window.__oplot.state.landId) === battle.land, `the battle is on ${battle.land}`);
  check(s.screen === 'battle' && s.loadout.perks.length === 4 && !s.dev, `the battle starts from the screen of the perks with ${s.loadout.perks.join(', ')}; it may set a record`);
  if (battle.mutations) check(s.loadout.mutations.join() === battle.mutations.join(), `with the mutations ${s.loadout.mutations.join(', ')}`);
  await arm(page, battle.bot, which === 'b');

  const rows = [];
  let opened = { build: false, card: false, scout: false, pause: false, night: false };
  for (let day = 1; day <= 10; day += 1) {
    s = await stateOf(page);
    if (s.phase !== 'day') break;
    const made = await page.evaluate(([extra, third]) => {
      const o = window.__oplot;
      const made = window.__full.bot.buy();
      // Beyond the bot's own purse: gold is added coin by coin until the purchase goes through, or it is clear that gold is not what it lacks.
      const pay = (cmd, name) => {
        for (let coins = 0; coins < 60; coins += 1) {
          if (o.game.battle.session.dispatch(cmd).ok) { made.push(name); window.__full.added += coins; return true; }
          o.state.gold += 1;
        }
        o.state.gold -= 60;
        return false;
      };
      for (const [what, arg] of extra ?? []) {
        if (what === 'castle') { if (o.state.buildings.castle.level < arg) pay({ type: 'upgrade', spotId: 'castle' }, 'castle+*'); }
        else if (what === 'third') { for (const b of Object.values(o.state.buildings)) if (third.includes(b.variantId) && !b.ruined && b.level < arg) pay({ type: 'upgrade', spotId: b.spotId }, `${b.spotId}+*`); }
        else if (!o.state.buildings[what]) pay({ type: 'build', spotId: what, variantId: arg }, `${what}=${arg}*`);
      }
      window.__full.bot.post();
      return made;
    }, [battle.extra?.[day] ?? null, battle.third]);
    console.log(`  day ${day}: ${made.join(' ') || 'nothing bought'} (gold left ${(await stateOf(page)).gold})`);

    if (day === 1) {
      // Every screen of the day through the UI: a card of an empty spot, a card of a building, the scouts, the pause.
      await page.evaluate(() => window.__oplot.game.battle.overview());
      await page.waitForTimeout(1500);
      const spots = await page.evaluate(() => {
        const o = window.__oplot;
        const all = o.game.battle.world.land.spots;
        return { empty: all.find((sp) => !o.state.buildings[sp.id])?.id ?? null, built: all.find((sp) => o.state.buildings[sp.id])?.id ?? null };
      });
      for (const [what, id] of [['build', spots.empty], ['card', spots.built]]) {
        if (!id) continue;
        const at = await page.evaluate((spot) => window.__oplot.screenOfSpot(spot), id);
        if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
        opened[what] = await page.waitForSelector(`[data-testid="card"][data-spot="${id}"]`, { timeout: 3000 }).then(() => true).catch(() => false);
        await page.waitForTimeout(400);
        await shot(`d01-${what}`);
        await page.evaluate(() => window.__oplot.game.battle.closeCard());
        await page.waitForTimeout(200);
      }
      if (await page.locator('[data-testid="scout"]').count() === 0) { await press('[data-testid="scout-toggle"]'); await page.waitForTimeout(300); }
      opened.scout = await page.locator('[data-testid="scout"]').count() === 1;
      await shot('d01-scout');
      if (touch) await press('[data-testid="scout-toggle"]');
      await press('[data-testid="pause-button"]');
      opened.pause = await page.waitForSelector('[data-testid="pause"]', { timeout: 3000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(300);
      await shot('d01-pause');
      await press('[data-testid="resume"]');
      await page.waitForTimeout(300);
      await page.evaluate(() => window.__oplot.game.battle.toKing());
    }
    // The squads walk to their posts and the king to his station.
    await page.waitForTimeout(day === 1 ? 2500 : 5000);

    const before = await page.evaluate(() => window.__oplot.census());
    if (day === 1) {
      await holdNight(page, touch);
      opened.night = (await stateOf(page)).phase === 'night';
    }
    await page.evaluate(() => { const o = window.__oplot; if (o.state.phase === 'day') o.game.battle.session.dispatch({ type: 'startNight' }); window.__full.frames.length = 0; });
    const t0 = Date.now();
    let shown = false, peak = 0;
    for (;;) {
      await page.waitForTimeout(500);
      const now = await page.evaluate(() => {
        const st = window.__oplot.state;
        const foes = st.units.filter((u) => u.side === 'enemy' && u.hp > 0);
        const ours = st.units.filter((u) => u.side !== 'enemy' && u.hp > 0);
        const close = foes.filter((f) => ours.some((m) => Math.hypot(f.x - m.x, f.y - m.y) < 2.5)).length;
        return { phase: st.phase, day: st.day, foes: foes.length, close };
      });
      peak = Math.max(peak, now.foes);
      if (now.phase !== 'night' || now.day !== day) break;
      // The thick of the fight: several enemies at blows with ours; failing that, the middle of the night.
      if (!shown && Date.now() - t0 > 4000 && (now.close >= Math.max(4, Math.min(8, peak / 3)) || Date.now() - t0 > 9000)) {
        shown = true;
        await shot(`n${String(day).padStart(2, '0')}-fight`);
      }
      if (Date.now() - t0 > NIGHT_LIMIT_MS) break;
    }
    const realSec = (Date.now() - t0) / 1000;
    await page.waitForTimeout(1100);
    s = await stateOf(page);
    const after = await page.evaluate(() => ({ census: window.__oplot.census(), frames: window.__full.frames.slice(), seen: JSON.parse(JSON.stringify(window.__full.seen)) }));
    const plaque = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="morning"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, whole: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, perks: [...el.querySelectorAll('[data-testid="morning-perk"]')].map((p) => p.textContent.trim()) };
    });
    if (s.phase === 'day') await shot(`n${String(day).padStart(2, '0')}-morning`);
    rows.push({
      night: day, ended: s.phase !== 'night', realSec, frames: after.frames.length, median: median(after.frames), worst: Math.max(0, ...after.frames),
      before, after: after.census, plaque, phase: s.phase, score: s.scores[day - 1] ?? null,
    });
    const r = rows.at(-1);
    console.log(`  night ${day}: ${realSec.toFixed(0)} s, frames ${r.frames}, median ${r.median.toFixed(1)} ms, worst ${r.worst.toFixed(0)} ms; objects ${before.objects} → ${after.census.objects}, dom ${before.dom} → ${after.census.dom}; ${plaque ? `plaque «${plaque.perks.join(' ') || 'no perk line'}»${plaque.whole ? '' : ' NOT WHOLE'}` : s.phase}`);
    if (s.phase !== 'day') break;
  }

  s = await stateOf(page);
  const seen = await page.evaluate(() => { clearInterval(window.__full.timer); cancelAnimationFrame(window.__full.raf); return window.__full.seen; });
  const nights = rows.length;
  check(rows.every((r) => r.ended), `every night ended (${nights} played)`);
  check(s.phase === 'won' || s.phase === 'lost', `the battle came to its end: ${s.phase} after night ${nights} (scores ${s.scores.join(', ')})`);
  // Under three mutations the bot may lose early: the battle is to come to its result, not to be won.
  if (battle.mutations) check(nights >= 1, `the battle was played to its end: ${nights} nights`);
  else check(nights === 10, `all ten nights were played (${nights})`);
  check(Object.values(opened).every(Boolean), `the card of a spot, the card of a building, the scouts, the pause and the night's button were used through the UI (${JSON.stringify(opened)})`);
  check(warnings.length === 0, `no warning in the console over the battle${warnings.length ? `: ${[...new Set(warnings)].slice(0, 4).join(' | ')}` : ''}`);
  const mornings = rows.filter((r) => r.plaque);
  check(mornings.every((r) => r.plaque.whole), `the plaque of every morning is whole on the screen (${mornings.length} mornings)`);

  // The frames: numbers, and a flag for a night twice as slow as the first.
  const first = rows[0]?.median ?? 0;
  console.log(`  frames (${tag}), ms: night | median | worst | real s | frames`);
  for (const r of rows) console.log(`    ${String(r.night).padStart(2)} | ${r.median.toFixed(1).padStart(6)} | ${r.worst.toFixed(0).padStart(5)} | ${r.realSec.toFixed(0).padStart(4)} | ${r.frames}${r.median > first * 2 ? '  SLOW: over twice night 1' : ''}`);
  const slow = rows.filter((r) => r.median > first * 2).map((r) => r.night);
  // Told, not judged: the frames of a container drawn in software, beside other containers, say little of a night by themselves.
  console.log(`  ${slow.length === 0 ? 'no night' : `FLAG: nights ${slow.join(', ')}`} with a median frame over twice that of night 1 (${first.toFixed(1)} ms)`);

  // What is left behind: the scene and the page at the end of each night against its start.
  const keys = ['objects', 'tweens', 'textures', 'effects', 'floats', 'fading', 'stamps', 'labels', 'rings', 'shadows', 'nightFigs', 'dom'];
  console.log(`  left behind (${tag}), at the morning: night | ${keys.join(' | ')}`);
  for (const r of rows) console.log(`    ${String(r.night).padStart(2)} | ${keys.map((k) => r.after[k]).join(' | ')}`);
  const late = rows.filter((r) => r.phase === 'day');
  if (late.length >= 4) {
    const base = late[1].after, end = late.at(-1).after;
    // The pools of pictures grow to the largest crowd seen and stay; what may not grow are the things made anew for each event.
    const grew = ['tweens', 'effects', 'floats', 'fading'].filter((k) => end[k] > base[k] + 12);
    check(grew.length === 0, `nothing made for a moment is left behind between night 2 and night ${late.at(-1).night}${grew.length ? `: ${grew.map((k) => `${k} ${base[k]} → ${end[k]}`).join(', ')}` : ''}`);
    check(end.dom <= base.dom * 1.25 + 40, `the page does not grow: ${base.dom} elements after night 2, ${end.dom} after night ${late.at(-1).night}`);
    check(end.objects <= base.objects * 3 + 200, `the scene holds ${base.objects} things after night 2 and ${end.objects} after night ${late.at(-1).night}`);
  }

  // The result.
  const result = await page.waitForSelector('[data-testid="result"]', { timeout: 8000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(900);
  if (result) {
    const res = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="result"] .panel, [data-testid="result"] > *');
      const r = el.getBoundingClientRect();
      const again = document.querySelector('[data-testid="again"]').getBoundingClientRect();
      return { whole: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && again.bottom <= innerHeight - 4 && el.scrollHeight <= el.clientHeight + 1, set: document.querySelector('[data-testid="battle-set"]')?.textContent ?? '', icons: document.querySelectorAll('[data-testid="battle-set"] [data-testid="set-icon"]').length };
    });
    check(res.set.length > 0 && res.icons === 4, `the result names the four perks with their icons: «${res.set}»`);
    check(res.whole, 'the result is whole on the screen with its buttons, without a scroll');
    const line = await page.evaluate(() => {
      // The names in sight: on a phone a battle with mutations counts its perks and names none.
      const perks = [...document.querySelectorAll('[data-testid="battle-set"] .set-perk')].map((p) => p.getClientRects()).filter((r) => r.length > 0);
      const note = document.querySelector('.result-note').getBoundingClientRect();
      const top = perks.length > 0 ? perks[0][0].top : document.querySelector('[data-testid="battle-set"]').getBoundingClientRect().top;
      return { whole: perks.every((r) => [...r].every((b) => Math.abs(b.top - r[0].top) < 2)), apart: top >= note.bottom - 2 };
    });
    check(line.whole && line.apart, 'the perks stand on a line of their own under the note, no name broken in two');
    await shot('result');
  }
  check(result, 'the result is shown');
  if (which === 'b') {
    const built = await page.evaluate((third) => Object.fromEntries(third.map((v) => [v, Object.values(window.__oplot.state.buildings).filter((b) => b.variantId === v).map((b) => b.level)])), battle.third);
    check(battle.third.every((v) => built[v].length > 0), `every third variant was built: ${JSON.stringify(built)}`);
    check(battle.third.every((v) => built[v].includes(3)), `and one of each stands at the third level by the end: ${JSON.stringify(built)}`);
    console.log(`  levels reached by what the perks opened: ${JSON.stringify(built)}; gold added by the check for it (marked * above): ${await page.evaluate(() => window.__full.added)}`);
    check(seen.kingShots > 0 && seen.volleys > 0, `the king shot (${seen.kingShots}) and loosed the volley (${seen.volleys}); the infiltrators leapt ${seen.leaps} times`);
  } else {
    console.log(`  the perks at work over the battle: ${JSON.stringify(seen.fired)}; abilities ${seen.abilities}`);
  }

  // «Ещё раз»: the screen remembers the loadout; one perk changed; a night; the page loaded anew by day.
  if (which === 'a' && !touch && result) {
    // «Ещё раз» opens the screen of the perks with the loadout of the battle picked.
    await press('[data-testid="again"]');
    await page.waitForSelector('[data-testid="loadout"]');
    await page.waitForTimeout(300);
    const kept = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="perk-"][aria-checked="true"]')].map((c) => c.dataset.testid.slice(5)).sort());
    check(kept.join() === [...s.loadout.perks].sort().join(), `«Ещё раз» opens the screen of the perks with the loadout of the battle picked: ${kept.join(', ')}`);
    await press('[data-testid="perk-reserve"]');
    await page.waitForTimeout(150);
    await press('[data-testid="loadout-start"]');
    await page.waitForFunction(() => window.__oplot.game.screen === 'battle' && window.__oplot.state.day === 1);
    await page.waitForTimeout(600);
    const fresh = (await stateOf(page)).loadout.perks;
    check(fresh.includes('reserve') && !fresh.includes('banner') && fresh.length === 4, `the new battle has «Резерв» in place of «Знамя»: ${fresh.join(', ')}`);
    await arm(page, battle.bot, false);
    await page.evaluate(() => { window.__full.bot.buy(); });
    await page.waitForTimeout(2500);
    await holdNight(page, touch);
    await page.waitForFunction(() => window.__oplot.state.phase !== 'night', null, { timeout: NIGHT_LIMIT_MS });
    await page.evaluate(() => { clearInterval(window.__full.timer); cancelAnimationFrame(window.__full.raf); window.__full.bot.buy(); });
    await page.waitForTimeout(1500);
    const mid = await stateOf(page);
    const saved = JSON.parse((await stored(page)).battle ?? 'null');
    check(mid.phase === 'day' && mid.day === 2 && saved !== null, `night 1 is played; day 2 is saved (${mid.buildings.length} buildings, ${mid.gold} gold)`);
    await load(page, url, 'full', '&loadout=1');
    const waits = await page.locator('[data-testid="land-greenford"] [data-testid="continue"]').count();
    check(waits === 1, 'the page loaded anew offers «Продолжить»');
    if (waits === 1) {
      await press('[data-testid="land-greenford"] [data-testid="continue"]');
      await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
      await page.waitForTimeout(600);
      const back = await stateOf(page);
      check(back.day === 2 && back.phase === 'day' && back.loadout.perks.join() === fresh.join() && back.buildings.join() === mid.buildings.join() && back.gold === mid.gold,
        `«Продолжить» restores the battle with its loadout: day ${back.day}, ${back.loadout.perks.join(', ')}, ${back.buildings.length} buildings, ${back.gold} gold`);
      await press('[data-testid="pause-button"]');
      await page.waitForSelector('[data-testid="pause"]');
      const line = await page.locator('[data-testid="battle-set"]').textContent();
      check(/Резерв/.test(line), `and its pause names the perks: «${line}»`);
      await shot('continued-pause');
    }
  }
  await context.close();
}

export const fullSerpentineDesk = (browser, url) => play(browser, url, 'serpentine', false);
export const fullSerpentinePhone = (browser, url) => play(browser, url, 'serpentine', true);
export const fullperksADesk = (browser, url) => play(browser, url, 'a', false);
export const fullperksAPhone = (browser, url) => play(browser, url, 'a', true);
export const fullperksBDesk = (browser, url) => play(browser, url, 'b', false);
export const fullperksBPhone = (browser, url) => play(browser, url, 'b', true);
export const fullOrderDesk = (browser, url) => play(browser, url, 'order', false);
export const fullOrderPhone = (browser, url) => play(browser, url, 'order', true);
export const fullMutationsDesk = (browser, url) => play(browser, url, 'mutations', false);
export const fullMutationsPhone = (browser, url) => play(browser, url, 'mutations', true);
