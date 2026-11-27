// Plan 26: the mutations. `mutations` — on the player's own page the row is closed until a victory and
// open after it (the storage is seeded, nobody plays ten nights for it); on the screen of the loadout
// three are taken and a fourth refused, the multiplier stands in the button «В бой», in the pause and on
// the result, where every night's score is the night's points times it; «Ещё раз» remembers them; the
// record's mutations are on the land's card; the land of the march offers only those that bite there.
// On a desk and on a phone, the desk also at 1280×720 and 1330×700 without a scroll.
// `ruins` — «Цена ошибки»: a building that fell by night lies in ruins in the morning, its card offers
// to raise it and nothing else, and a press raises it for half of what was put into it.
import { SHOTS, check, count, load, openPage, spotOn, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
const PLAY = '[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]';
const times = (pct) => `×${String(Math.round(100 + pct) / 100).replace('.', ',')}`;

/** What the screen of the loadout shows of its mutations, and whether all of it is in sight and none of its words cut. */
const seenRow = (page) => page.evaluate(() => {
  const inside = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
  const shown = (el) => el !== null && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
  const row = document.querySelector('[data-testid="mutations"]');
  const tiles = [...document.querySelectorAll('[data-testid^="mutation-"][role="checkbox"]')];
  const groups = document.querySelector('.lo-groups');
  const start = document.querySelector('[data-testid="loadout-start"]');
  const texts = row ? [...row.querySelectorAll('b, small, p, h2')].filter(shown) : [];
  return {
    row: row !== null && shown(row), closed: document.querySelector('[data-testid="mutations-closed"]')?.textContent ?? null,
    tab: document.querySelector('[data-testid="tab-mutations"] small')?.textContent ?? null,
    ids: tiles.map((t) => t.getAttribute('data-testid').slice(9)), on: tiles.filter((t) => t.getAttribute('aria-checked') === 'true').map((t) => t.getAttribute('data-testid').slice(9)),
    names: tiles.map((t) => t.querySelector('.lo-mut-name').textContent), pcts: tiles.map((t) => t.querySelector('[data-testid="mutation-pct"]').textContent),
    icons: tiles.every((t) => { const i = t.querySelector('img'); return i && i.complete && i.naturalWidth > 0 && /mutation\./.test(i.src); }),
    whole: (!row || !shown(row) || inside(row)) && tiles.filter(shown).every(inside) && inside(start),
    tap: Math.min(1e9, ...tiles.filter(shown).map((t) => Math.min(t.getBoundingClientRect().width, t.getBoundingClientRect().height))),
    small: texts.filter((e) => Number.parseFloat(getComputedStyle(e).fontSize) < 13).length,
    cut: texts.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent.slice(0, 20)),
    clash: (() => { const r = tiles.filter(shown).map((t) => t.getBoundingClientRect()); let n = 0; for (let i = 0; i < r.length; i += 1) for (let j = i + 1; j < r.length; j += 1) if (r[i].left < r[j].right - 0.5 && r[j].left < r[i].right - 0.5 && r[i].top < r[j].bottom - 0.5 && r[j].top < r[i].bottom - 0.5) n += 1; return n; })(),
    scrolls: shown(groups) && groups.scrollHeight > groups.clientHeight + 1, page: document.scrollingElement.scrollHeight <= innerHeight + 1,
    // The words of a mutation: at a desk in the foot of the panel, on a phone under the tiles.
    desc: ([...document.querySelectorAll('[data-testid="mutation-told"], [data-testid="mutation-desc"]')].find((e) => shown(e)))?.textContent ?? '', descShown: [...document.querySelectorAll('[data-testid="mutation-told"], [data-testid="mutation-desc"]')].some((e) => shown(e)),
    times: document.querySelector('[data-testid="loadout-times"]')?.textContent ?? '', refused: document.querySelector('[data-testid="mutations-refused"]')?.textContent ?? '',
  };
});

/** The player's own page: closed before a victory, open after it; the record's mutations on the land's card. */
async function opening(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe mutations open with a victory, the player's page (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `mutations-opening-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/mutations-${tag}-${name}.png` });
  const open = async (meta) => {
    await page.goto(`${url}/`);
    await page.evaluate((m) => localStorage.setItem('oplot.meta', JSON.stringify(m)), meta);
    await page.goto(`${url}/`);
    await page.waitForSelector('[data-testid="lands"]', { timeout: 20_000 });
    await page.waitForTimeout(500);
  };
  // No victory yet: the lessons are behind, a battle was lost.
  await open({ version: 2, records: { greenford: 3200 }, settings: { tutorialDone: true }, lastLoadout: { perks: [], mutations: ['horde', 'swift'] } });
  await press(PLAY);
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  let s = await seenRow(page);
  check(s.row && s.ids.length === 0 && /после первой победы/.test(s.closed ?? ''), `before a victory there is one line in their place: «${s.closed}»`);
  if (touch) check(/после победы/.test(s.tab ?? ''), `and the tab says so: «${s.tab}»`);
  check(s.whole && s.small === 0 && s.cut.length === 0 && !s.scrolls && s.page, 'the line is whole on the screen, nothing scrolls');
  await shot('01-closed');
  await press('[data-testid="loadout-start"]');
  await page.waitForSelector('[data-testid="hud"], [data-testid="pause-button"]', { timeout: 15_000 });
  await page.waitForTimeout(500);
  check(await count(page, 'hud-mutation') === 0 && await count(page, 'hud-mutations-badge') === 0, 'the mutations stored from elsewhere are not taken into the battle while the row is closed');

  // A victory, and a record set with two mutations.
  await open({ version: 2, records: { greenford: 12400, stonepass: 5000 }, recordMutations: { greenford: ['horde', 'poverty'] }, won: { greenford: true }, settings: { tutorialDone: true } });
  const card = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="land-greenford"] [data-testid="record-mutations"]');
    const other = document.querySelector('[data-testid="land-stonepass"] [data-testid="record-mutations"]');
    const inside = (e) => { const r = e.getBoundingClientRect(); const c = e.closest('section').getBoundingClientRect(); return r.width > 0 && r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom; };
    return el ? { ids: [...el.querySelectorAll('[data-mutation]')].map((i) => i.getAttribute('data-mutation')), pics: [...el.querySelectorAll('img')].every((i) => i.complete && i.naturalWidth > 0), inside: inside(el), other: other !== null, record: el.closest('p').textContent } : null;
  });
  check(card !== null && card.ids.join() === 'horde,poverty' && card.inside && !card.other, card ? `the land's card shows beside its record the mutations it was set with (${card.ids.join(', ')}; «${card.record}»), and none beside a record set without them` : 'the land\'s card shows no mutations beside the record');
  await shot('02-record-on-the-card');
  await press(PLAY);
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  s = await seenRow(page);
  check(s.closed === null && s.ids.length === 6 && s.on.length === 0 && s.icons, `after a victory the row is open: ${s.ids.join(', ')}; none taken, each with its painted sign`);
  check(s.pcts.every((p) => /^\+\d+% к счёту$/.test(p)), `each says what it adds to the score: ${s.names.map((n, i) => `${n} ${s.pcts[i]}`).join('; ')}`);
  await shot('03-open');
  await context.close();
}

/** The developer's page: three taken, the multiplier everywhere, the battle to its result, «Ещё раз». */
async function choosing(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthree mutations from the screen of the loadout to the result (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `mutations-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/mutations-${tag}-${name}.png` });
  await load(page, url, 'full', '&loadout=1');
  const data = await page.evaluate(() => {
    const c = window.__oplot.game.battle.world.content;
    const m = Object.values(c.mods).filter((x) => x.kind === 'mutation');
    return { ids: m.map((x) => x.id), pct: Object.fromEntries(m.map((x) => [x.id, c.lands[window.__oplot.game.battle.world.land.id]?.mutationScore?.[x.id] ?? x.scorePct ?? 0])), max: c.economy.loadoutLimits.mutations, onMarch: m.filter((x) => !x.notOnMarch).map((x) => x.id) };
  });
  await press(PLAY);
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  let s = await seenRow(page);
  check(s.ids.join() === data.ids.join() && s.ids.every((id, i) => s.pcts[i] === `+${data.pct[id]}% к счёту`), `the row holds the mutations of the game's data with their own numbers: ${s.ids.map((id) => `${id} +${data.pct[id]}%`).join(', ')}`);
  check(s.whole && s.clash === 0 && s.small === 0 && s.cut.length === 0 && s.page && !s.scrolls && s.tap >= 44,
    `the row is whole on the screen, no tile on another, no word cut or under 13 points, the smallest tile ${Math.round(s.tap)} points to press${s.cut.length ? `; cut: ${s.cut.join('; ')}` : ''}`);
  check(s.times === '', 'with none taken the button «В бой» names no multiplier');
  await shot('04-row');
  // Three are taken; the fourth is refused.
  const three = [data.ids[0], data.ids[1], data.ids[2]];
  const sum = three.reduce((a, id) => a + data.pct[id], 0);
  for (const id of three) { await press(`[data-testid="mutation-${id}"]`); await page.waitForTimeout(100); }
  s = await seenRow(page);
  check(s.on.join() === three.join() && s.times === `Счёт ${times(sum)}`, `three are taken (${s.on.join(', ')}), and the button says «${s.times}» — ${three.map((id) => `+${data.pct[id]}%`).join(' ')}`);
  check(/\S/.test(s.desc) && s.descShown && s.desc.includes(`+${data.pct[three[2]]}%`), `the one pressed last is told of in words: «${s.desc.slice(0, 70)}…»`);
  await press(`[data-testid="mutation-${data.ids[3]}"]`);
  await page.waitForTimeout(150);
  s = await seenRow(page);
  check(s.on.join() === three.join() && /нельзя/.test(s.refused), `the fourth is not taken, and the screen says why: «${s.refused}»`);
  check(s.whole && s.small === 0 && s.cut.length === 0 && !s.scrolls, 'with three taken everything is still whole and uncut');
  await shot('05-three-taken');
  if (!touch) {
    // The keys: down from a group's last perk into the row, along it, Enter takes and lets go.
    await page.waitForTimeout(2500);
    const before = (await seenRow(page)).on.length;
    for (let i = 0; i < 12; i += 1) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40); if (await page.evaluate(() => document.querySelector('[data-testid^="mutation-"][data-cursor="true"]') !== null)) break; }
    const at = await page.evaluate(() => document.querySelector('[data-testid^="mutation-"][data-cursor="true"]')?.getAttribute('data-testid').slice(9) ?? null);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
    const after = await seenRow(page);
    check(at !== null && after.on.length === before - 1 && !after.on.includes(at), `the arrows reach the row (${at}) and Enter lets that mutation go`);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
    check((await seenRow(page)).on.join() === three.join(), 'and Enter again takes it back');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(80);
    check(await page.evaluate(() => document.querySelector('[data-testid="loadout-start"]').getAttribute('data-cursor') === 'true'), 'one more step down is «В бой»');
  }
  await press('[data-testid="loadout-start"]');
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(900);
  let st = await stateOf(page);
  check(st.loadout.mutations.join() === three.join() && !st.dev, `the battle begins with ${st.loadout.mutations.join(', ')}; it may set a record`);
  // In the battle: ringed icons beside the perks (a phone: a red mark with the multiplier), and the list names them.
  const hud = await page.evaluate(() => {
    const shown = (el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    const b = document.querySelector('[data-testid="hud-perks"]').getBoundingClientRect();
    return { icons: [...document.querySelectorAll('[data-testid="hud-mutation"]')].filter(shown).map((e) => e.getAttribute('data-mutation')), badge: [...document.querySelectorAll('[data-testid="hud-mutations-badge"]')].filter(shown).map((e) => e.textContent).join(), right: b.right, w: innerWidth, top: b.top };
  });
  if (touch) check(hud.badge === times(sum) && hud.icons.length === 0, `on a phone the button of the perks wears a red mark with the multiplier: «${hud.badge}»`);
  else check(hud.icons.join() === three.join(), `on a desk their icons stand beside the perks' (${hud.icons.join(', ')})`);
  check(hud.right <= hud.w + 0.5 && hud.top >= -0.5, 'the button is whole on the screen');
  await press('[data-testid="hud-perks"]');
  await page.waitForSelector('[data-testid="hud-perks-list"]');
  const list = await page.evaluate(() => { const l = document.querySelector('[data-testid="hud-perks-list"]'); const r = l.getBoundingClientRect(); return { head: l.querySelector('[data-testid="hud-mutations-head"]')?.textContent ?? '', rows: [...l.querySelectorAll('.hud-perk-row.is-mutation')].map((e) => e.getAttribute('data-mutation')), whole: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; });
  check(list.rows.join() === three.join() && list.head.includes(times(sum)) && list.whole, `the list names them with what each does, under «${list.head}»`);
  await shot('06-battle-list');
  await press('[data-testid="hud-perks"]');
  // The pause.
  await press('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="pause"]');
  await page.waitForTimeout(300);
  const pause = await page.evaluate(() => { const p = document.querySelector('[data-testid="pause"] .panel, [data-testid="pause"] > *'); return { set: document.querySelector('[data-testid="set-mutations"]')?.textContent ?? '', times: document.querySelector('[data-testid="set-times"]')?.textContent ?? '', fits: p.scrollHeight <= p.clientHeight + 1 && p.getBoundingClientRect().bottom <= innerHeight + 0.5 }; });
  check(/^Мутации: /.test(pause.set) && pause.times.includes(times(sum)) && pause.fits, `the pause names them and the multiplier, and still fits: «${pause.set}»`);
  await shot('07-pause');
  await press('[data-testid="resume"]');
  await page.waitForTimeout(200);

  // The battle to its end by the bot; every night's score is the night's points times the multiplier.
  const end = await page.evaluate(() => {
    const o = window.__oplot;
    const nights = [];
    o.game.battle.session.onEvents((events) => { for (const e of events) if (e.type === 'nightEnded') nights.push({ score: e.score, held: e.held, fall: e.fallPenalty, building: e.buildingPenalty }); });
    o.playBot('sensible');
    return { phase: o.state.phase, day: o.state.day, scores: o.state.nightScores, nights };
  });
  const expected = end.nights.map((n) => Math.round((Math.max(0, n.held - n.fall - n.building) * (100 + sum)) / 100));
  check((end.phase === 'won' || end.phase === 'lost') && end.nights.length > 0 && end.nights.every((n, i) => n.score === expected[i] && end.scores[i] === n.score),
    `the bot plays to the end (${end.phase} on day ${end.day}); every night's score is its points times ${times(sum)}: ${end.nights.map((n) => `${n.held}−${n.fall + n.building}→${n.score}`).join(', ')}`);
  await page.waitForSelector('[data-testid="result"]', { timeout: 8000 });
  await page.waitForTimeout(600);
  const res = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="result"] .panel, [data-testid="result"] > *');
    const r = el.getBoundingClientRect(), again = document.querySelector('[data-testid="again"]').getBoundingClientRect();
    return {
      total: Number(document.querySelector('[data-testid="total-score"]').textContent), parts: document.querySelector('[data-testid="total-parts"]')?.textContent ?? '', times: document.querySelector('[data-testid="total-times"]')?.textContent ?? '',
      set: document.querySelector('[data-testid="set-mutations"]')?.textContent ?? '', losses: [...document.querySelectorAll('[data-testid="night-loss"] .loss-long')].map((e) => e.textContent),
      short: [...document.querySelectorAll('[data-testid="night-loss"] .loss-short')].map((e) => e.textContent),
      whole: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && again.bottom <= innerHeight - 4 && el.scrollHeight <= el.clientHeight + 1,
    };
  });
  const lossy = end.nights.filter((n) => n.fall + n.building > 0);
  check(res.total === end.scores.reduce((a, b) => a + b, 0) && res.times.includes(`${times(sum)} за мутации`), `the result: «Всего» ${res.total} is the sum of the nights, and under it «${res.parts}»`);
  check(/^Мутации: /.test(res.set) && res.set.includes(times(sum)), `it names the mutations and the multiplier: «${res.set}»`);
  check(res.losses.length === lossy.length && res.losses.every((l) => l.includes(times(sum))) && res.short.every((t, i) => t === `−${lossy[i].fall + lossy[i].building}`),
    `a night that lost points says what it lost — its penalties, not «held − score» — and the multiplier (${res.losses.length} such nights${res.losses[0] ? `: «${res.losses[0]}»` : ''})`);
  check(res.whole, 'the result is whole on the screen with its buttons, without a scroll');
  await shot('08-result');
  // «Ещё раз» remembers.
  await press('[data-testid="again"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  s = await seenRow(page);
  check(s.on.join() === three.join() && s.times === `Счёт ${times(sum)}`, `«Ещё раз» opens the screen with the same mutations taken: ${s.on.join(', ')}`);
  // «Начальный набор» lets them go.
  if (await count(page, 'loadout-initial') > 0) {
    await press('[data-testid="loadout-initial"]');
    await page.waitForTimeout(150);
    check((await seenRow(page)).on.length === 0, '«Начальный набор» lets them all go');
    for (const id of three) { await press(`[data-testid="mutation-${id}"]`); await page.waitForTimeout(60); }
  }
  // The land of the march: only those that bite there, and one chosen elsewhere that does not is dropped.
  const offered = await page.evaluate((ids) => {
    const g = window.__oplot.game;
    g.storage.setLastLoadout({ perks: [], mutations: ids });
    return true;
  }, [data.ids[0], 'fragileKing', 'costOfError']);
  await press('[data-testid="loadout-back"]');
  await page.waitForSelector('[data-testid="lands"]');
  await page.evaluate(() => { window.__oplot.game.picked = null; });
  await press('[data-testid="land-serpentine"] [data-testid="play"], [data-testid="land-serpentine"] [data-testid="new-battle"]');
  await page.waitForSelector('[data-testid="loadout"]');
  await page.waitForTimeout(300);
  if (touch) { await press('[data-testid="tab-mutations"]'); await page.waitForTimeout(150); }
  s = await seenRow(page);
  check(offered && s.ids.join() === data.onMarch.join() && s.on.join() === data.ids[0], `on the land of the march the row holds only what bites there (${s.ids.join(', ')}); of «${data.ids[0]}, fragileKing, costOfError» chosen elsewhere only ${s.on.join(', ') || 'nothing'} stays`);
  await shot('09-on-the-march');
  await context.close();
}

/** The screen at the sizes of a small desk: nothing scrolls, nothing is cut. */
async function sizes(browser, url) {
  console.log('\nthe row of mutations on small desks');
  for (const [w, h] of [[1280, 720], [1330, 700], [1330, 800]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await openPage(context, `mutations-${w}x${h}`);
    await load(page, url, 'full', '&loadout=1');
    await page.click(PLAY);
    await page.waitForSelector('[data-testid="loadout"]');
    await page.waitForTimeout(300);
    const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="mutation-"][role="checkbox"]')].map((t) => t.getAttribute('data-testid')));
    for (const id of ids.slice(0, 3)) await page.click(`[data-testid="${id}"]`);
    const before = await page.evaluate(() => { const g = document.querySelector('.lo-groups'); return { over: g.scrollHeight - g.clientHeight, foot: Math.round(document.querySelector('.lo-foot').getBoundingClientRect().height) }; });
    await page.hover(`[data-testid="${ids[5]}"]`);
    await page.waitForTimeout(200);
    const s = await seenRow(page);
    const after = await page.evaluate(() => { const g = document.querySelector('.lo-groups'); return { over: g.scrollHeight - g.clientHeight, foot: Math.round(document.querySelector('.lo-foot').getBoundingClientRect().height) }; });
    const bubble = await page.evaluate(() => { const d = document.querySelector('[data-testid="mutation-told"]'); if (!d) return { shown: false, inside: false, text: '', clear: false }; const r = d.getBoundingClientRect(); const p = document.querySelector('.loadout').getBoundingClientRect(); const row = document.querySelector('.lo-groups').getBoundingClientRect(); return { shown: getComputedStyle(d).display !== 'none' && r.height > 0, inside: r.top >= p.top && r.left >= p.left && r.right <= p.right && r.bottom <= p.bottom, clear: r.top >= row.bottom - 0.5, text: d.textContent }; });
    check(s.whole && !s.scrolls && s.page && s.clash === 0 && s.small === 0 && s.cut.length === 0 && s.tap >= 44, `${w}×${h}: the perks and the row are in sight without a scroll, no word cut or under 13 points, tiles ${Math.round(s.tap)} points${s.cut.length ? `; cut: ${s.cut.join('; ')}` : ''}${s.scrolls ? `; THE GROUPS SCROLL (over by ${before.over} with a foot of ${before.foot}, by ${after.over} with ${after.foot} under the pointer)` : ''}`);
    check(bubble.shown && bubble.inside && bubble.clear && bubble.text.length > 20, `${w}×${h}: the mutation under the pointer is told of in the foot of the panel, on no card`);
    await page.screenshot({ path: `${SHOTS}/mutations-desk-${w}x${h}.png` });
    await context.close();
  }
}

/** «Хрупкий король»: fallen, he is not counted back — he comes with the morning, and his ability waits with him. */
async function fragile(browser, url) {
  console.log('\n«Хрупкий король»: the fallen king waits for the morning (desk)');
  const context = await browser.newContext(DESK);
  const page = await openPage(context, 'mutations-fragile');
  await load(page, url, 'full', '&mutations=fragileKing');
  await page.click(PLAY);
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(500);
  const fell = await page.evaluate(() => {
    const o = window.__oplot;
    let falls = 0;
    o.game.battle.session.onEvents((events) => { for (const e of events) if (e.type === 'kingFell') falls += 1; });
    o.game.battle.session.dispatch({ type: 'startNight' });
    o.runUntil((s) => { const k = s.units.find((u) => u.id === 0); if (k && k.hp > 1 && s.units.some((u) => u.side === 'enemy' && Math.hypot(u.x - k.x, u.y - k.y) < 6)) k.hp = 1; return falls > 0 || s.phase !== 'night'; }, 6000);
    o.runUntil(() => false, 30);
    return { falls, phase: o.state.phase, onField: o.state.king.onField, loadout: o.state.loadout.mutations };
  });
  await page.waitForTimeout(700);
  const seen = await page.evaluate(() => ({ down: document.querySelector('[data-testid="king-down"]')?.textContent ?? '', ability: document.querySelector('[data-testid="ability"]')?.disabled ?? null }));
  check(fell.loadout.join() === 'fragileKing' && fell.falls === 1 && fell.phase === 'night' && !fell.onField, `the king falls by night (${fell.falls} fall, the night goes on)`);
  check(/вернётся утром/.test(seen.down) && !/\d\s*с/.test(seen.down), `no count of seconds: «${seen.down.trim()}»`);
  check(seen.ability === true, 'his ability cannot be pressed meanwhile');
  await page.screenshot({ path: `${SHOTS}/mutations-desk-10-fragile-king.png` });
  await context.close();
}

export async function mutations(browser, url) {
  await fragile(browser, url);
  await opening(browser, url, false);
  await opening(browser, url, true);
  await choosing(browser, url, false);
  await choosing(browser, url, true);
  await sizes(browser, url);
}

/** «Цена ошибки»: a mine falls to the hounds, lies in ruins in the morning, and is raised from its card. */
async function ruin(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\n«Цена ошибки»: a ruin and its card (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  const page = await openPage(context, `ruins-${tag}`);
  const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const tapAt = (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
  const shot = (name) => page.screenshot({ path: `${SHOTS}/ruins-${tag}-${name}.png` });
  await load(page, url, 'full', '&mutations=costOfError');
  await press(PLAY);
  await page.waitForFunction(() => window.__oplot.game.screen === 'battle');
  await page.waitForTimeout(600);
  const night = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle, land = b.world.land;
    const first = land.nights.findIndex((n) => n.some((w) => w.units.some((u) => u.enemy === 'hound'))) + 1;
    if (first > 1) o.jumpToDay(first);
    o.giveGold(300);
    const made = [];
    for (const sp of land.spots) {
      if (sp.kind === 'mine' && b.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'goldmine' }).ok) made.push(sp.id);
      if (sp.kind === 'wall' && b.session.dispatch({ type: 'build', spotId: sp.id, variantId: land ? b.world.content.buildings.wall.variants[0].id : 'wall' }).ok) made.push(sp.id);
    }
    const mine = land.spots.find((sp) => sp.kind === 'mine').id;
    b.session.dispatch({ type: 'upgrade', spotId: 'castle' });
    b.session.dispatch({ type: 'upgrade', spotId: mine });
    const lost = [];
    b.session.onEvents((events) => { for (const e of events) if (e.type === 'buildingDestroyed') lost.push(e.spotId); });
    window.__ruins = { lost };
    b.session.dispatch({ type: 'startNight' });
    o.setInvulnerable(true);
    // What the hounds and the others strike falls at a blow: the check is of the morning after, not of the fight.
    // The king alone does not clear a night: a bot of the balance run leads him to the morning.
    o.playBot('sensible', (s) => { for (const x of Object.values(s.buildings)) if (x.spotId !== 'castle' && x.hp > 3 && !x.ruined) x.hp = 3; return s.phase !== 'night'; }, 90_000);
    const s = o.state;
    return {
      loadout: s.loadout.mutations, phase: s.phase, day: s.day, made, lost: [...new Set(lost)],
      ruined: Object.values(s.buildings).filter((x) => x.ruined).map((x) => x.spotId), walls: Object.values(s.buildings).filter((x) => x.kind === 'wall').map((x) => ({ id: x.spotId, ruined: x.ruined })),
      levels: Object.fromEntries(Object.values(s.buildings).map((x) => [x.spotId, x.level])), gold: s.gold,
    };
  });
  const mines = night.ruined.filter((id) => /^R/.test(id));
  check(night.loadout.join() === 'costOfError' && night.phase === 'day', `a battle with «Цена ошибки»; the night passes (${night.phase}, day ${night.day}); fallen: ${night.lost.join(', ') || 'nothing'}`);
  check(mines.length > 0, `in the morning what fell lies in ruins: ${night.ruined.join(', ') || 'nothing'}`);
  check(night.walls.every((w) => !w.ruined), `a wall that fell is no ruin: it stands again (${night.walls.map((w) => `${w.id} ${w.ruined ? 'RUINED' : 'stands'}`).join(', ') || 'no walls'})`);
  if (mines.length === 0) { await context.close(); return; }
  const spot = mines[0];
  await page.evaluate(() => window.__oplot.game.battle.overview());
  await page.waitForTimeout(1600);
  await page.evaluate(() => document.querySelector('[data-testid="morning"]')?.click());
  await page.waitForTimeout(300);
  await shot('01-morning-ruins');
  // Its card: one offer, to raise it, at half of what was put into it.
  const cost = await page.evaluate((id) => { const o = window.__oplot; const b = o.state.buildings[id]; const c = o.game.battle.world.content.buildings[b.kind]; const costs = c.variants.find((v) => v.id === b.variantId)?.costs ?? c.costs; let put = 0; for (let l = 1; l <= b.level; l += 1) put += costs[l - 1]; return { level: b.level, half: Math.ceil(put / 2), put }; }, spot);
  await page.evaluate(() => { window.__oplot.state.gold = 0; window.__oplot.game.saveNow?.(); });
  await tapAt(await spotOn(page, spot));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(350);
  const read = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid="card"]');
    const r = c.getBoundingClientRect(), btn = c.querySelector('[data-testid="repair"]');
    return { line: c.querySelector('[data-testid="ruin-line"]')?.textContent ?? '', note: c.querySelector('[data-testid="ruin-note"]')?.textContent ?? '', buttons: [...c.querySelectorAll('.offers button')].map((x) => x.getAttribute('data-testid')), price: btn ? Number(btn.querySelector('.price').textContent) : null, disabled: btn ? btn.disabled : null, why: c.querySelector('.offer-why')?.textContent ?? '', whole: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, action: btn?.textContent ?? '' };
  });
  let card = await read();
  check(/в руинах/.test(card.line) && card.buttons.join() === 'repair' && /Поднять/.test(card.action), `the card of the ruin says so («${card.line}») and offers one thing: «${card.action}»; no upgrade`);
  check(card.price === cost.half, `the price is half of what was put into it: ${card.price} of ${cost.put} (level ${cost.level})`);
  check(card.disabled === true && card.why.length > 0 && card.whole, `without gold the button waits and says why: «${card.why}»; the card is whole on the screen`);
  // Gold put straight into the purse: the developer's gift of gold would load the battle anew and close the card.
  await page.evaluate((n) => { const o = window.__oplot; o.state.gold = n + 5; o.game.battle.store.bump(); }, cost.half);
  await page.waitForTimeout(250);
  card = await read();
  check(card.disabled === false, 'with gold it can be pressed');
  await shot('02-card-of-a-ruin');
  await press('[data-testid="repair"]');
  await page.waitForTimeout(500);
  const after = await page.evaluate((id) => { const o = window.__oplot; const b = o.state.buildings[id]; return { ruined: b.ruined, level: b.level, hp: b.hp, gold: o.state.gold, card: document.querySelectorAll('[data-testid="card"]').length }; }, spot);
  check(!after.ruined && after.level === cost.level && after.hp > 3 && after.gold === 5 && after.card === 0, `a press raises it: it stands at level ${after.level} with its health, ${cost.half} gold is paid, the card closes`);
  await tapAt(await spotOn(page, spot));
  await page.waitForSelector('[data-testid="card"]');
  await page.waitForTimeout(300);
  check(await count(page, 'repair') === 0 && await count(page, 'ruin-line') === 0, 'its card is that of a building again');
  await shot('03-raised');
  await context.close();
}

export async function ruins(browser, url) {
  await ruin(browser, url, false);
  await ruin(browser, url, true);
}
