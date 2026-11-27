// A road that opens after the first night (on the serpentine, the short road): what the scouts' list
// shows by gate on the days around it, on a desk and on a phone; the line that says a new road opens
// tonight and that nothing built reaches it — in the scouts' list by day, and on the morning's plaque
// of the day before that night; and that the line lets go of its warning once a tower reaches the road.
// Which day and which gate is read from the game's data.
import { SHOTS, check, load, openPage } from './lib.mjs';

const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

async function one(browser, url, opts, tag) {
  console.log(`\na road that opens after the first night (${tag})`);
  const touch = opts.hasTouch === true;
  const context = await browser.newContext(opts);
  const page = await openPage(context, `roads-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  await load(page, url);
  await press('[data-testid="land-serpentine"] [data-testid="play"]');
  await page.waitForTimeout(500);
  // The day a gate comes into the nights for the first time, by the land's own nights.
  const plan = await page.evaluate(() => {
    const o = window.__oplot, land = o.game.battle.world.land;
    const seen = new Set(land.nights[0].map((w) => w.gateId));
    for (let d = 2; d <= land.nights.length; d += 1) {
      const fresh = [...new Set(land.nights[d - 1].map((w) => w.gateId))].filter((id) => !seen.has(id));
      if (fresh.length > 0) return { day: d, gates: fresh, first: [...seen] };
      for (const w of land.nights[d - 1]) seen.add(w.gateId);
    }
    return null;
  });
  check(plan !== null, plan ? `by the land's nights a new road opens on night ${plan.day}: ${plan.gates.join(', ')} (before it: ${plan.first.join(', ')})` : 'the land opens no road after its first night');
  if (!plan) { await context.close(); return; }
  const list = async () => {
    if (await page.locator('[data-testid="scout"]').count() === 0) { await press('[data-testid="scout-toggle"]'); await page.waitForTimeout(250); }
    return page.evaluate(() => ({
      gates: [...document.querySelectorAll('[data-testid="scout"] .scout-gate')].map((g) => ({ id: g.dataset.gate, text: g.textContent.replace(/\s+/g, ' ').trim() })),
      roads: [...document.querySelectorAll('[data-testid="scout-road"]')].map((p) => ({ gate: p.dataset.road, reached: p.dataset.reached, text: p.textContent.trim(), size: Number.parseFloat(getComputedStyle(p).fontSize) })),
      inside: (() => { const r = document.querySelector('[data-testid="scout"]').getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; })(),
    }));
  };
  // The first day: every road is new, nothing is said.
  let s = await list();
  check(s.roads.length === 0 && s.gates.length > 0, `day 1: the scouts name ${s.gates.map((g) => `«${g.text}»`).join('; ')} and say nothing of a new road`);
  // A phone keeps the list folded: it is folded again here, as the player would have it.
  if (touch) {
    await press('[data-testid="scout-toggle"]');
    await page.waitForTimeout(250);
    check(await page.locator('[data-testid="scout"]').count() === 0 && await page.locator('[data-testid="scout-mark"]').count() === 0, 'day 1, the list folded: its button carries no mark');
  }
  // The morning of the day before that night, reached as a player reaches it: through the night before.
  if (plan.day > 2) await page.evaluate((d) => window.__oplot.jumpToDay(d), plan.day - 1);
  const morning = await page.evaluate((day) => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    // Nothing is built, so that the morning finds no tower anywhere: the enemies of this night fall as they come.
    o.runUntil((st) => { for (const u of st.units) if (u.enemy && u.hp > 0) u.hp = 0; return st.phase === 'day' && st.day === day; }, 200_000);
    return { day: o.state.day, phase: o.state.phase };
  }, plan.day);
  await page.waitForTimeout(600);
  check(morning.day === plan.day && morning.phase === 'day', `the morning of day ${plan.day} has come`);
  const plaque = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="morning-road"]');
    const p = document.querySelector('[data-testid="morning"]');
    if (!el || !p) return { shown: !!p, text: '' };
    const r = p.getBoundingClientRect();
    return { shown: true, text: el.textContent.trim(), size: Number.parseFloat(getComputedStyle(el).fontSize), inside: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5 };
  });
  const names = await page.evaluate((ids) => ids.map((id) => window.__oplot.game.battle.gates.find((g) => g.gateId === id)?.name ?? id), plan.gates);
  check(plaque.shown && names.every((n) => plaque.text.includes(n)) && plaque.size >= 13 && plaque.inside, plaque.shown ? `the morning's plaque says it, whole on the screen: «${plaque.text}»` : 'the morning has no plaque');
  await page.screenshot({ path: `${SHOTS}/roads-${tag}-01-morning.png` });
  if (plaque.shown) { await press('[data-testid="morning"]'); await page.waitForTimeout(300); }
  // The plaque is gone and the list is folded: the mark on the scouts' button still says there is news, until the list is looked at.
  if (touch) {
    const mark = await page.evaluate(() => { const m = document.querySelector('[data-testid="scout-mark"]'); const b = document.querySelector('[data-testid="scout-toggle"]'); if (!m || !b) return null; const r = m.getBoundingClientRect(), q = b.getBoundingClientRect(); return { w: r.width, on: r.right > q.left && r.left < q.right + 8 && r.bottom > q.top - 8 && r.top < q.bottom, inside: r.right <= innerWidth + 0.5 && r.top >= -0.5, folded: document.querySelector('[data-testid="scout"]') === null }; });
    check(mark !== null && mark.folded && mark.w >= 10 && mark.on && mark.inside, mark ? `day ${plan.day}, the plaque gone and the list folded: the scouts' button carries a mark (${Math.round(mark.w)} points), on the screen` : `day ${plan.day}: the scouts' button carries no mark`);
    await page.screenshot({ path: `${SHOTS}/roads-${tag}-01b-mark.png` });
  }
  s = await list();
  check(s.roads.length === plan.gates.length && s.roads.every((r) => r.reached === 'false' && r.size >= 13) && names.every((n) => s.roads.some((r) => r.text.includes(n))) && s.inside,
    `day ${plan.day}: the scouts' list names the road by gate (${s.gates.map((g) => `«${g.text}»`).join('; ')}) and says «${s.roads[0]?.text ?? ''}»`);
  await page.screenshot({ path: `${SHOTS}/roads-${tag}-02-scouts.png` });
  if (touch) {
    await press('[data-testid="scout-toggle"]');
    await page.waitForTimeout(250);
    check(await page.locator('[data-testid="scout"]').count() === 0 && await page.locator('[data-testid="scout-mark"]').count() === 0, 'the list looked at and folded again: the mark is gone for the day');
  }
  // A tower that reaches the new road's own stretch: the warning goes, the news of the road stays.
  await list();
  const spots = await page.evaluate(() => { const o = window.__oplot; o.giveGold(2000); return o.game.battle.world.land.spots.filter((x) => x.kind === 'tower' && !o.state.buildings[x.id]).map((x) => x.id); });
  const blind = [];
  let seer = null;
  for (const id of spots) {
    await page.evaluate((spotId) => {
      const o = window.__oplot, world = o.game.battle.world;
      const variant = world.content.buildings.tower.variants.find((v) => !v.locked && v.attack)?.id;
      o.game.battle.session.dispatch({ type: 'build', spotId, variantId: variant });
      o.game.battle.store.bump();
    }, id);
    await page.waitForTimeout(150);
    const reached = await page.evaluate((gate) => document.querySelector(`[data-testid="scout-road"][data-road="${gate}"]`)?.dataset.reached ?? null, plan.gates[0]);
    if (reached === 'true') { seer = id; break; }
    blind.push(id);
  }
  s = await list();
  const mine = s.roads.find((r) => r.gate === plan.gates[0]);
  check(blind.length > 0 && seer !== null && mine?.reached === 'true' && mine.text.includes(names[0]) && !/не достают/.test(mine.text),
    `towers built one by one: those at ${blind.join(', ') || 'no spot'} do not reach the new road and the warning stays; the one at ${seer ?? 'no spot'} does, and the warning goes: «${mine?.text ?? ''}»`);
  await page.screenshot({ path: `${SHOTS}/roads-${tag}-03-reached.png` });
  // The days after: the road is known, nothing more is said of it; what the list shows by gate is printed for the eye.
  for (let d = plan.day + 1; d <= Math.min(plan.day + 2, 10); d += 1) {
    await page.evaluate((day) => { window.__oplot.jumpToDay(day); window.__oplot.game.battle.store.bump(); }, d);
    await page.waitForTimeout(250);
    s = await list();
    check(s.roads.length === 0 && s.gates.length > 0 && s.inside, `day ${d}: by gate ${s.gates.map((g) => `«${g.text}»`).join('; ')}; no road is new`);
    await page.screenshot({ path: `${SHOTS}/roads-${tag}-day-${d}.png` });
  }
  await context.close();
}

export async function roads(browser, url) {
  await one(browser, url, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, 'desk');
  await one(browser, url, PHONE, 'phone');
}
