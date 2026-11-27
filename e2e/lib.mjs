// What the scenarios of the browser check share.
export const SHOTS = 'e2e/shots';
/** A fixed seed, so that the check sees the same battles every time. */
export const SEED = 20261002;

export const problems = [];
export const check = (ok, what) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`);
  if (!ok) problems.push(what);
};

/** Opens a page that reports its errors: the check fails on a page error and on console.error. */
export async function openPage(context, name) {
  const page = await context.newPage();
  page.on('pageerror', (e) => { console.log(`  (page error) ${String(e.stack).split('\n').slice(0, 8).join(' | ')}`); problems.push(`${name}: page error: ${e.message}`); });
  // Anything the security policy of the page refuses is a fault of the game.
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`));
  });
  page.on('response', (r) => { if (r.status() >= 400) console.log(`  (${r.status()}) ${r.url()}`); });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`${name}: console.error: ${m.text()}`);
    else if (m.type() === 'warning') console.log(`  (console.warn) ${m.text()}`);
  });
  return page;
}

export async function load(page, url, quality = 'full', extra = '') {
  await page.goto(`${url}/?dev=1&seed=${SEED}${extra}`);
  await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
  await page.waitForSelector('[data-testid="lands"]', { timeout: 5000 });
  // The pictures come while the lands are shown; the check waits for them, as a player's eyes would.
  await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 30_000 });
  // On a busy machine the list of the pictures may not come in time, and the game then draws its stand-ins —
  // rightly, but the check looks at the painted game: the page is loaded anew until the list is read.
  for (let again = 0; again < 3 && await page.evaluate(() => window.__oplot.art().total === 0); again += 1) {
    console.log('  (the list of pictures did not come in time: the page is loaded anew)');
    await page.reload();
    await page.waitForFunction(() => window.__oplot !== undefined, null, { timeout: 20_000 });
    await page.waitForSelector('[data-testid="lands"]', { timeout: 5000 });
    await page.waitForFunction(() => window.__oplot.art().settled, null, { timeout: 30_000 });
  }
  // A container draws in software and is slow: left alone, the game would soon make its pictures
  // lighter. The check looks at the full picture, as on a machine with a video card.
  if (quality) await page.evaluate((q) => window.__oplot.setQuality(q), quality);
}

export const artOf = (page) => page.evaluate(() => window.__oplot.art());

export const stateOf = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const s = o.state;
  const king = s.units.find((u) => u.id === 0);
  return {
    screen: o.game.screen,
    phase: s.phase, day: s.day, gold: s.gold, tick: s.tick,
    buildings: Object.keys(s.buildings).sort(),
    king: king ? { x: king.x, y: king.y, hp: king.hp } : null,
    enemies: s.units.filter((u) => u.side === 'enemy').length,
    soldiers: s.units.filter((u) => u.soldier).length,
    shots: s.projectiles.length,
    cooldown: s.king.abilityCooldown,
    scores: s.nightScores,
    squads: s.squads,
    selection: o.game.battle.store.state.selection,
    paused: o.game.battle.store.state.paused,
    dev: o.game.battle.devBattle,
    loadout: s.loadout,
  };
});

export const spotOn = (page, id) => page.evaluate((spotId) => window.__oplot.screenOfSpot(spotId), id);
export const cellOn = (page, x, y) => page.evaluate(([cx, cy]) => window.__oplot.screenOfCell(cx, cy), [x, y]);
export const kingOn = (page) => page.evaluate(() => window.__oplot.screenOfKing());
export const count = (page, testId) => page.locator(`[data-testid="${testId}"]`).count();
export const stored = (page) => page.evaluate(() => ({ battle: localStorage.getItem('oplot.battle'), meta: localStorage.getItem('oplot.meta') }));

/** Plays on without drawing until the given day begins, or the battle ends. */
export const toDay = (page, day) => page.evaluate((d) => window.__oplot.runUntil((st) => st.phase === 'day' && st.day === d), day);
export const toTheEnd = (page) => page.evaluate(() => window.__oplot.runUntil(() => false));

/** Builds whatever of the list the gold allows, by commands. Returns the names built. */
export const buildWhatCan = (page, list) => page.evaluate((items) => {
  const o = window.__oplot;
  const built = [];
  for (const [spotId, variantId] of items) {
    if (Object.hasOwn(o.state.buildings, spotId)) continue;
    if (o.game.battle.session.dispatch({ type: 'build', spotId, variantId }).ok) built.push(variantId);
  }
  return built;
}, list);

/**
 * Writes down every morning the game announces, with the gold at the dusk before it and after it:
 * a night may end by itself on a slow machine before a check comes to look.
 */
export const watchMornings = (page) => page.evaluate(() => {
  const o = window.__oplot;
  const battle = o.game.battle;
  window.__mornings = [];
  // Called in a night already begun, the gold of its dusk is the gold of now: a night gives none.
  let dusk = o.state.phase === 'night' ? o.state.gold : null, last = null;
  battle.session.onEvents((events) => {
    for (const e of events) if (e.type === 'nightStarted') dusk = o.state.gold;
  });
  battle.subscribe(() => {
    const m = battle.store.state.morning;
    if (!m || m === last) return;
    last = m;
    window.__mornings.push({ night: m.night, score: m.score, income: m.income, goldAtDusk: dusk, goldAfter: o.state.gold, shown: false });
    // The plaque is drawn on the next frame.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.querySelector('[data-testid="morning"]');
      const row = window.__mornings.find((x) => x.night === m.night);
      if (el && row) row.shown = el.textContent.includes(`+${m.income}`);
    }));
  });
});
export const morningOf = (page, night) => page.evaluate((n) => (window.__mornings ?? []).find((m) => m.night === n) ?? null, night);
