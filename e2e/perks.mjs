// Every perk of the game taken into a short battle: started, what the perk needs built, one night
// played and shown, no error on the page, and the perk's own sign seen where one night can show it.
// Every third variant of a building is built once with its perk. Then the pictures of the new things:
// the leap of the infiltrators, the ring of the tar tower, the knights behind the king, the mornings.
import { SHOTS, check, load, openPage, stateOf } from './lib.mjs';

const DESK = { viewport: { width: 1330, height: 800 }, deviceScaleFactor: 1 };
const PHONE = {
  viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; CPH2653) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};

/**
 * What each perk needs built (a kind of spot and a variant; the westmost spot of the kind — the first
 * night comes from the west), and its sign in what was seen. A sign of null: one night cannot show it.
 */
const TABLE = {
  loan: { sign: (s) => s.goldAtStart > s.plainGold && s.income.loan < 0, says: 'more gold at the start, and the morning takes its share' },
  trophies: { king: true, sign: (s) => s.modState.includes('trophies'), says: 'the kills of the king are counted' },
  farming: { build: [['mill', 'bakery'], ['mine', 'deepmine']], sign: (s) => s.built.length === 2, says: 'the bakery and the deep mine are built' },
  royalBow: { king: true, ability: true, sign: (s) => s.ability === 'volley' && s.kingShots > 0 && s.kingSlowed, says: 'the king shoots, is slowed by his shot, and has the volley' },
  whirlwind: { king: true, ability: true, sign: (s) => s.abilityUsed > 0 && s.cooldownSeen > 0 && s.cooldownSeen < s.plainCooldown, says: 'the ability comes back sooner' },
  unbreakable: { king: true, hurtKing: true, sign: (s) => s.fired.includes('unbreakable'), says: 'the king rises instead of falling' },
  banner: { build: [['infantry', null]], hold: 'infantry', king: true, sign: null, says: 'soldiers by the king strike harder (no sign of its own)' },
  reserve: { build: [['infantry', null]], sign: null, says: 'a soldier comes back after his wait (longer than the first night)' },
  lastStand: { sign: null, says: 'the castle holds once (not on the first night)' },
  army: { build: [['archers', 'infiltrators'], ['infantry', 'knights']], hold: 'archers', sign: (s) => s.built.length === 2 && s.leaps > 0 && s.follows, says: 'infiltrators leap (a leap kills a marauder of the first night outright, so its poison is not asked for here), knights follow the king from the start' },
  masons: { build: [['wall', null]], king: true, sign: (s) => s.wallHp > s.plainWallHp, says: 'the wall has more health' },
  stakes: { build: [['wall', null]], sign: (s) => s.byMod.includes('stakes'), says: 'who strikes the wall is hurt' },
  order: { build: [['tower', 'mages'], ['tower', 'clerics'], ['infantry', 'berserkers']], sign: (s) => s.built.length === 3, says: 'a house of mages and a house of clerics are built on tower spots, a barracks of berserkers on an infantry spot' },
  fortifications: { build: [['tower', 'tartower']], sign: (s) => s.built.length === 1 && s.burning && s.aura, says: 'the tar tower slows and burns' },
};

/** Starts a battle with the perk, builds what it needs and sets the listeners. */
async function setUp(page, url, perk, row) {
  await load(page, url, 'full', `&perks=${perk}`);
  // The pages of one context share their storage: a battle of the perk before may be waiting there.
  // A phone is pressed with a finger: a click of a mouse would bring the hints of the keyboard onto its screen.
  const finger = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const first = '[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]';
  await (finger ? page.tap(first) : page.click(first));
  await page.waitForTimeout(500);
  return page.evaluate(([builds, hold]) => {
    const o = window.__oplot;
    const c = o.game.battle.world.content;
    const goldAtStart = o.state.gold;
    o.giveGold(400);
    const b = o.game.battle;
    const land = b.world.land;
    const d = (cmd) => b.session.dispatch(cmd).ok;
    const built = [];
    const spots = {};
    for (const [kind, variant] of builds) {
      // The first spot of the kind with nothing on it yet: a perk may want two buildings of one kind.
      const spot = land.spots.filter((sp) => sp.kind === kind && !o.state.buildings[sp.id]).sort((p, q) => p.x - q.x)[0];
      const id = variant ?? c.buildings[kind].variants[0].id;
      if (d({ type: 'build', spotId: spot.id, variantId: id })) built.push(id);
      spots[kind] = spot.id;
    }
    // A squad that must have the enemy within its reach holds by the west road.
    if (hold && spots[hold]) d({ type: 'squadHold', squads: [spots[hold]], x: 9.5, y: 8.5 });
    const seen = {
      goldAtStart, plainGold: c.economy.startGold, built, spots, fired: [], byMod: [], leaps: 0, kingShots: 0, abilityUsed: 0, ability: null, income: {},
      burning: false, poisoned: false, kingSlowed: false, cooldownSeen: 0, plainCooldown: (c.king?.ability.cooldownSec ?? 0) * 30,
      follows: Object.values(o.state.squads).some((q) => q.mode === 'follow'),
      wallHp: spots.wall ? o.state.buildings[spots.wall]?.hp ?? 0 : 0, plainWallHp: c.buildings.wall.hp[0],
      aura: false, modState: Object.keys(o.state.modState),
    };
    window.__seen = seen;
    b.session.onEvents((events) => {
      for (const e of events) {
        if (e.type === 'modTriggered') seen.fired.push(e.modId);
        if ((e.type === 'unitHit' || e.type === 'unitDied') && e.source?.modId && !seen.byMod.includes(e.source.modId)) seen.byMod.push(e.source.modId);
        if (e.type === 'unitLeapt') { seen.leaps += 1; const me = o.state.units.find((u) => u.id === e.unitId); seen.lastLeap = { from: me ? { x: me.x, y: me.y } : null, to: { x: e.x, y: e.y } }; }
        if (e.type === 'unitShot' && e.unitId === 0) seen.kingShots += 1;
        if (e.type === 'abilityUsed') { seen.abilityUsed += 1; seen.ability = e.ability; }
        if (e.type === 'income' && e.modId) seen.income[e.modId] = (seen.income[e.modId] ?? 0) + e.amount;
      }
    });
    return seen;
  }, [row.build ?? [], row.hold ?? null]);
}

/** The moment each perk shows itself on the field, as a function of the page in text; `may`: one night may not bring it. */
const MOMENTS = {
  banner: { says: 'a ring round the king and pennants over the soldiers within it', look: 'king', until: `(st) => { const k = st.units.find((u) => u.id === 0); return !!k && st.units.some((u) => u.soldier && u.side !== 'enemy' && u.hp > 0 && Math.hypot(u.x - k.x, u.y - k.y) < 3.5) && st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - k.x, u.y - k.y) < 5); }` },
  reserve: { says: 'a dial over the barracks while a soldier is on his way back', prep: `(o) => { const q = Object.keys(o.state.squads)[0]; o.game.battle.session.dispatch({ type: 'squadHold', squads: [q], x: 9.5, y: 8.5 }); o.game.battle.session.dispatch({ type: 'startNight' }); for (const u of o.state.units) if (u.soldier) u.hp = 1; }`, until: `(st) => st.timers.some((t) => t.modId === 'reserve' && t.ticksLeft < 1100)` },
  lastStand: { says: 'a rim of red and gold on the bar of the castle under half', castle: 0.4, look: 'king', until: `(st) => st.tick > 60` },
  stakes: { says: 'spikes through the one who strikes the wall', until: `(st, seen) => seen.byMod.includes('stakes')` },
  masons: { says: 'a green cross by the bar of a wall that mends', look: 'king', may: true, until: `(st) => { const s = (st.modState.masons && st.modState.masons.struck) || {}; return Object.keys(s).some((id) => st.tick - s[id] >= 95 && st.buildings[id] && st.buildings[id].hp > 0); }` },
  trophies: { says: 'a coin rises at the king on his twelfth kill', prep: `(o) => { o.state.modState.trophies.kills = 10; }`, until: `(st) => ((st.modState.trophies && st.modState.trophies.kills) || 0) >= 12` },
};

/**
 * Plays the battle on, shown, until `until` (a function of the page, as text) says so, the morning
 * comes or the battle ends. The king, when asked, goes for the nearest enemy and uses his ability.
 */
const playNight = (page, opts) => page.evaluate(async ({ king, ability, hurtKing, until, steps }) => {
  const o = window.__oplot;
  const b = o.game.battle;
  const seen = window.__seen;
  const stop = until ? new Function(`return (${until})`)() : () => false;
  const day0 = o.state.day;
  if (o.state.phase === 'day') b.session.dispatch({ type: 'startNight' });
  let hurt = false;
  let stopped = false;
  for (let i = 0; i < 3000; i += 1) {
    const st = o.state;
    if (st.phase !== 'night' || st.day !== day0) break;
    if (stop(st, seen)) { stopped = true; break; }
    const me = st.units.find((u) => u.id === 0);
    const foes = st.units.filter((u) => u.side === 'enemy' && u.hp > 0);
    if (me && king) {
      const near = foes.sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
      if (near) {
        const dist = Math.hypot(near.x - me.x, near.y - me.y);
        b.session.dispatch({ type: 'move', x: dist > 1.2 ? (near.x - me.x) / dist : 0, y: dist > 1.2 ? (near.y - me.y) / dist : 0 });
        if (ability && dist < 3 && st.king.abilityCooldown <= 0) b.session.dispatch({ type: 'ability' });
        // For the perk that saves the king: he is brought to the brink once, among the enemy.
        if (hurtKing && !hurt && dist < 1.5) { me.hp = 1; hurt = true; }
      }
    }
    o.stepShown(steps, null);
    await new Promise((r) => requestAnimationFrame(() => r()));
    for (const u of o.state.units) {
      for (const e of u.effects) {
        if (e.kind === 'burn') seen.burning = true;
        if (e.kind === 'poison') seen.poisoned = true;
        if (e.kind === 'slow' && u.id === 0) seen.kingSlowed = true;
      }
    }
    if (o.state.king.abilityCooldown > seen.cooldownSeen) seen.cooldownSeen = o.state.king.abilityCooldown;
  }
  seen.modState = Object.keys(o.state.modState);
  return { ...seen, phase: o.state.phase, day: o.state.day, stopped };
}, { king: false, ability: false, hurtKing: false, until: null, steps: 6, ...opts });

async function smoke(browser, url, half) {
  console.log(`\nevery perk in a short battle (half ${half + 1} of 2)`);
  const context = await browser.newContext(DESK);
  const probe = await openPage(context, 'perks-list');
  await load(probe, url);
  const perks = await probe.evaluate(() => { const m = window.__oplot.game.battle.world.content.mods; return Object.keys(m).filter((id) => m[id].kind === 'perk' && !window.__oplot.hiddenPerks.includes(id)); });
  const locked = await probe.evaluate(() => Object.values(window.__oplot.game.battle.world.content.buildings).flatMap((b) => b.variants.filter((v) => v.locked).map((v) => v.id)));
  // The perks are played in two halves, each in a container of its own: every other one of the game's list.
  const mine = perks.filter((_, i) => i % 2 === half);
  const opened = await probe.evaluate((ids) => { const m = window.__oplot.game.battle.world.content.mods; return ids.flatMap((id) => (m[id].flags ?? []).filter((f) => f.startsWith('unlock.')).map((f) => f.slice(7))); }, mine);
  await probe.close();
  const missing = perks.filter((id) => !Object.hasOwn(TABLE, id));
  check(missing.length === 0, `every perk of the game is in the table of this check (${perks.length} perks${missing.length ? `; not in it: ${missing.join()}` : ''})`);
  const builtThird = new Set();
  for (const perk of mine) {
    const row = TABLE[perk] ?? { sign: null, says: 'not in the table' };
    const page = await openPage(context, `perk-${perk}`);
    const start = await setUp(page, url, perk, row);
    const wanted = (row.build ?? []).filter(([, v]) => v !== null).map(([, v]) => v);
    for (const v of start.built) if (locked.includes(v)) builtThird.add(v);
    // The tar tower: its ring is on the field while its card is open.
    if (perk === 'fortifications' && start.spots.tower) {
      await page.evaluate(() => window.__oplot.game.battle.overview());
      await page.waitForTimeout(1500);
      const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), start.spots.tower);
      await page.mouse.click(at.x, at.y);
      await page.waitForSelector('[data-testid="aura"]');
      const aura = await page.locator('[data-testid="aura"]').textContent();
      const facts = await page.locator('.facts').textContent();
      await page.evaluate(() => { window.__seen.aura = true; });
      check(/Радиус \d/.test(aura) && !/урон 0|Урон: 0/.test(facts), `the tar tower's card tells of its ring, the slowing and the burning, and of no shot: «${aura}»`);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/perks-desk-01-tar-tower-ring.png` });
      await page.keyboard.press('Escape');
    }
    // The moment the perk is seen at work on the field: the night stops there for a picture.
    const moment = MOMENTS[perk];
    if (moment) {
      if (moment.castle) await page.evaluate((share) => { const c = window.__oplot.state.buildings.castle; c.hp = Math.floor(c.hp * share); }, moment.castle);
      if (moment.prep) await page.evaluate((code) => new Function(`return (${code})`)()(window.__oplot), moment.prep);
      const at = await playNight(page, { king: row.king ?? false, ability: row.ability ?? false, until: moment.until, steps: 2 });
      if (moment.look) await page.evaluate((look) => { const b = window.__oplot.game.battle; if (look === 'king') b.toKing(); else b.overview(); window.__oplot.stepShown(1, null); }, moment.look);
      await page.waitForTimeout(moment.look ? 900 : 120);
      check(at.stopped || moment.may, `${perk}: ${at.stopped ? 'the moment came' : 'THE MOMENT DID NOT COME (allowed)'} — ${moment.says}`);
      if (at.stopped) await page.screenshot({ path: `${SHOTS}/perks-sign-${perk}.png` });
    }
    const s = await playNight(page, { king: row.king ?? false, ability: row.ability ?? false, hurtKing: row.hurtKing ?? false });
    // The morning that follows, for the perks whose sign is in it.
    if (s.phase === 'night') await page.evaluate(() => window.__oplot.runUntil((st) => st.phase !== 'night'));
    const end = await page.evaluate(() => ({ ...window.__seen, phase: window.__oplot.state.phase, day: window.__oplot.state.day }));
    const okBuilt = wanted.every((v) => end.built.includes(v));
    const sign = row.sign ? row.sign(end) : null;
    check(okBuilt && sign !== false && (end.phase === 'day' || end.phase === 'lost' || end.phase === 'won'),
      `${perk}: a night played${wanted.length ? `, ${wanted.join(' and ')} built` : ''}; ${sign === null ? `no sign to see in one night — ${row.says}` : sign ? `its sign seen — ${row.says}` : `ITS SIGN NOT SEEN — ${row.says}: ${JSON.stringify({ ...end, spots: undefined })}`}`);
    await page.close();
  }
  check(opened.every((v) => builtThird.has(v)), `every third variant these perks open was built once: ${[...builtThird].join(', ') || 'none in this half'} (opened by ${mine.join(', ')}: ${opened.join(', ') || 'nothing'}; locked in the data: ${locked.join(', ')})`);
  await context.close();
}

/** The texts in sight smaller than 13 points, and what stands under the cut-out edges of a phone held sideways. */
const smallTexts = (page) => page.evaluate(() => {
  const out = [], older = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent.trim() || el.closest('[data-testid="dev-mark"], .dev, script, style')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || el.offsetParent === null) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
    const size = parseFloat(st.fontSize);
    // What the perks brought to the screen must hold the line; the rest, older than the perks, is told and not judged here.
    const ofPerks = el.closest('[data-testid="morning-perk"], .battle-set, .offer-perk, .record-set, .loadout') !== null;
    if (size < 12.95) (ofPerks ? out : older).push(`«${n.textContent.trim().slice(0, 24)}» ${size}`);
  }
  if (older.length > 0) console.log(`texts under 13 points, older than the perks: ${[...new Set(older)].join('; ')}`);
  return [...new Set(out)];
});

/** A sheet of pictures side by side. */
async function sheet(browser, title, frames, file, width) {
  const cols = 4;
  const page = await browser.newPage({ viewport: { width: cols * (width + 6) + 12, height: 400 } });
  const cells = frames.map((f) => `<figure><img width="${width}" src="data:image/png;base64,${f.png}"><figcaption>${f.label}</figcaption></figure>`).join('');
  await page.setContent(`<html><body style="margin:0;background:#1c1c1c;color:#eee;font:13px sans-serif">
    <div style="padding:6px 10px">${title}</div>
    <div style="display:grid;grid-template-columns:repeat(${cols},auto);gap:6px;padding:0 6px 6px;justify-content:start">${cells}</div>
    <style>figure{margin:0}img{display:block}figcaption{text-align:center;padding:1px;color:#bbb}</style></body></html>`);
  await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
  await page.close();
}

/** The pictures: the leap frame by frame, the knights behind the king, the mornings, on a desk and on a phone. */
async function pictures(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthe new things in pictures (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);

  // «Армия»: the knights walk behind the king from the first moment; the infiltrators leap.
  {
    const page = await openPage(context, `perks-army-${tag}`);
    const start = await setUp(page, url, 'army', TABLE.army);
    // The king walks west along the road; the knights go with him.
    await page.evaluate(async () => {
      const o = window.__oplot;
      for (let i = 0; i < 70; i += 1) {
        o.game.battle.session.dispatch({ type: 'move', x: -1, y: 0 });
        o.stepShown(3, null);
        await new Promise((r) => requestAnimationFrame(() => r()));
      }
      o.game.battle.session.dispatch({ type: 'move', x: 0, y: 0 });
      o.game.battle.toKing();
    });
    await page.waitForTimeout(900);
    const near = await page.evaluate((spot) => {
      const st = window.__oplot.state;
      const king = st.units.find((u) => u.id === 0);
      const men = st.units.filter((u) => u.soldier && u.soldier.squad === spot);
      return { mode: st.squads[spot]?.mode, far: Math.max(...men.map((u) => Math.hypot(u.x - king.x, u.y - king.y))), men: men.length, kingX: king.x };
    }, start.spots.infantry);
    check(near.mode === 'follow' && near.men > 0 && near.far < 4, `the knights follow the king from the start, with no order given: ${near.men} of them within ${near.far.toFixed(1)} cells of him`);
    await page.screenshot({ path: `${SHOTS}/perks-${tag}-02-knights-follow-the-king.png` });
    if (!touch) {
      // The leap, frame by frame: the night up to the first leap, then every step of the battle shown.
      await page.evaluate(async () => {
        const o = window.__oplot;
        o.game.battle.session.dispatch({ type: 'startNight' });
        const leaps = () => window.__seen.leaps;
        o.game.battle.runWith((st) => (st.phase !== 'night' || st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - 9.5, u.y - 8.5) < 8) ? null : []), 4000);
        void leaps;
      });
      await page.evaluate(() => {
        const o = window.__oplot;
        const cam = o.game.battle.scene.camera;
        const p = cam.worldToScreen(8, 9);
        cam.pan(665 - p.x, 400 - p.y);
        o.game.battle.speed = 0;
      });
      await page.waitForTimeout(1500);
      const frames = [];
      let clock = Math.ceil(await page.evaluate(() => performance.now()));
      let since = -1;
      const before = await page.evaluate(() => window.__seen.leaps);
      let mid = null;
      for (let i = 0; i < 500 && frames.length < 16; i += 1) {
        clock += 33;
        const now = await page.evaluate((ms) => { window.__oplot.stepShown(1, ms); return { leaps: window.__seen.leaps, last: window.__seen.lastLeap }; }, clock);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        if (since < 0 && now.leaps > before && now.last?.from) {
          since = 0;
          mid = { x: (now.last.from.x + now.last.to.x) / 2, y: (now.last.from.y + now.last.to.y) / 2 };
        }
        if (since >= 0) {
          const at = await page.evaluate((m) => window.__oplot.screenOfCell(m.x, m.y), mid);
          const clip = { x: Math.max(0, Math.min(1330 - 620, Math.round(at.x - 310))), y: Math.max(0, Math.min(800 - 300, Math.round(at.y - 170))), width: 620, height: 300 };
          frames.push({ png: (await page.screenshot({ clip })).toString('base64'), label: `${since * 33} ms` });
          since += 1;
        }
      }
      check(frames.length >= 12, `the leap of the infiltrators is drawn: ${frames.length} pictures from the first leap, one a step of the battle`);
      await sheet(browser, '<b>the infiltrators leap</b> — a picture every step of the battle (33 ms) from the first leap: out in a bound, the blow at the enemy, and home; the enemy struck is poisoned (green drops)', frames, 'perks-leap-sheet', 620);
      await page.evaluate(() => { window.__oplot.stepShown(0, null); window.__oplot.game.battle.speed = 1; });
    }
    await page.close();
  }

  // The mornings: «Ссуда −2», and «Трофеи +N» after a night the king fought through.
  for (const perk of ['loan', 'trophies']) {
    const page = await openPage(context, `perks-morning-${perk}-${tag}`);
    await setUp(page, url, perk, {});
    if (perk === 'loan') await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'day' && st.day === 2));
    else {
      // The king fights two nights through with a castle that cannot fall: by then he has his dozen.
      await page.evaluate(() => {
        const o = window.__oplot;
        o.setInvulnerable(true);
        const b = o.game.battle;
        for (let n = 0; n < 4 && !(window.__seen.income.trophies > 0); n += 1) {
          const from = o.state.day;
          b.runWith((st) => {
            if (st.phase !== 'day' && st.phase !== 'night') return null;
            if (st.phase === 'day') return st.day !== from ? null : [{ type: 'startNight' }];
            const me = st.units.find((u) => u.id === 0);
            const foe = me ? st.units.filter((u) => u.side === 'enemy' && u.hp > 0).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0] : null;
            if (!me || !foe) return [];
            const dist = Math.hypot(foe.x - me.x, foe.y - me.y);
            return [{ type: 'move', x: dist > 1.1 ? (foe.x - me.x) / dist : 0, y: dist > 1.1 ? (foe.y - me.y) / dist : 0 }];
          }, 9000);
        }
      });
    }
    await page.waitForSelector('[data-testid="morning"]', { timeout: 8000 });
    // The plaque slides in: it is looked at when it has come to rest.
    await page.waitForTimeout(900);
    const lines = await page.locator('[data-testid="morning-perk"]').allTextContents();
    const fits = await page.locator('[data-testid="morning"]').evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5; });
    const want = perk === 'loan' ? /^· Ссуда −\d+ \(ещё \d+ утр[ао]?\)$/ : /^· Трофеи \+\d+$/;
    check(lines.length === 1 && want.test(lines[0].trim()) && fits, `the morning with «${perk === 'loan' ? 'Ссуда' : 'Трофеи'}» says it in a line of its own, on the screen: «${lines.join(' / ')}»`);
    await page.screenshot({ path: `${SHOTS}/perks-${tag}-03-morning-${perk}.png` });
    if (touch) {
      const small = await smallTexts(page);
      check(small.length === 0, `the morning with «${perk}»: no text of the perks on the phone is under 13 points${small.length ? `: ${small.join('; ')}` : ''}`);
      // The night that follows, by touch: the plates, the ability and the squads' badges.
      await page.tap('[data-testid="start-night"]').catch(() => {});
      await page.evaluate(() => { const o = window.__oplot; if (o.state.phase === 'day') o.game.battle.session.dispatch({ type: 'startNight' }); o.stepShown(200, null); });
      await page.waitForTimeout(600);
      const night = await smallTexts(page);
      check(night.length === 0, `the night with «${perk}»: no text of the perks on the phone is under 13 points${night.length ? `: ${night.join('; ')}` : ''}`);
      await page.tap('[data-testid="pause-button"]');
      await page.waitForSelector('[data-testid="pause"]');
      const pause = await smallTexts(page);
      check(pause.length === 0, `the pause with «${perk}»: no text of the perks on the phone is under 13 points${pause.length ? `: ${pause.join('; ')}` : ''}`);
    }
    await page.close();
  }
  await context.close();
}

/** The cards with three variants that «Армия» and «Укрепления» open, and the tall and the wide building among what walks past. */
async function cards(browser, url, touch) {
  const tag = touch ? 'phone' : 'desk';
  console.log(`\nthree variants on a card; the new buildings among the units (${tag})`);
  const context = await browser.newContext(touch ? PHONE : DESK);
  for (const [perk, kinds] of [['army', ['archers', 'infantry']], ['fortifications', ['tower', 'castle']]]) {
    const page = await openPage(context, `perks-cards-${perk}-${tag}`);
    await load(page, url, 'full', `&perks=${perk}`);
    const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
    await press('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForTimeout(600);
    await page.evaluate(() => { window.__oplot.giveGold(300); window.__oplot.game.battle.overview(); });
    await page.waitForTimeout(1500);
    for (const kind of kinds) {
      const f = await page.evaluate(([k, perkId]) => {
        const b = window.__oplot.game.battle;
        const c = b.world.content.buildings[k];
        const spot = k === 'castle' ? 'castle' : b.world.land.spots.find((sp) => sp.kind === k).id;
        // What the card is to offer: the usual variants and those this perk opens; another perk's stay away.
        const flags = b.world.content.mods[perkId].flags ?? [];
        const locked = c.variants.filter((v) => v.locked && flags.includes(`unlock.${v.id}`)).map((v) => v.id);
        return { spot, all: c.variants.filter((v) => !v.locked).length + locked.length, locked };
      }, [kind, perk]);
      const at = await page.evaluate((id) => window.__oplot.screenOfSpot(id), f.spot);
      if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
      await page.waitForSelector(`[data-testid="card"][data-spot="${f.spot}"]`);
      await page.waitForTimeout(700);
      const card = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="card"]');
        const r = el.getBoundingClientRect();
        const offers = [...el.querySelectorAll('[data-testid^="build-"], [data-testid^="upgrade-"]')].map((o) => o.dataset.testid);
        return {
          offers, whole: r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && r.left >= -0.5,
          pics: [...el.querySelectorAll('.offer .pic img')].filter((i) => i.complete && i.naturalWidth > 0).length, badges: el.querySelectorAll('[data-testid="pic-badge"]').length,
          text: el.textContent, tags: [...el.querySelectorAll('[data-testid="offer-perk"]')].map((t) => t.textContent.trim()),
        };
      });
      if (kind === 'castle') {
        check(!/Арсенал/.test(card.text) && !card.offers.some((o) => o.includes('arsenal')), `the castle's card never offers the arsenal (${card.offers.join(', ')})`);
      } else {
        check(card.offers.length === f.all && card.whole, `${kind}: the card offers ${card.offers.length} variants (${card.offers.join(', ')}) and is whole on the screen`);
        check(card.tags.length === f.locked.length && card.tags.every((t) => /^перк «.+»$/.test(t)), `${kind}: the variant the perk opened says so (${card.tags.join(', ')})`);
        check(card.pics === f.all && card.badges === 0, `${kind}: every variant has its own picture (${card.pics}, borrowed ${card.badges})`);
        await page.screenshot({ path: `${SHOTS}/perks-${tag}-04-card-${kind}.png` });
        if (touch) {
          const small = await smallTexts(page);
          check(small.length === 0, `${kind}: by day with the card open no text of the perks on the phone is under 13 points${small.length ? `: ${small.join('; ')}` : ''}`);
        }
      }
      await page.evaluate(() => window.__oplot.game.battle.closeCard());
      await page.waitForTimeout(200);
    }
    await page.close();
  }

  // The tall deep mine and the wide bakery with the king passing behind and before them, and their health bars at night.
  {
    const page = await openPage(context, `perks-depth-${tag}`);
    await load(page, url, 'full', '&perks=farming');
    await (touch ? page.tap('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]') : page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]'));
    await page.waitForTimeout(600);
    const put = await page.evaluate(() => {
      const o = window.__oplot;
      o.giveGold(900);
      const b = o.game.battle;
      const d = (cmd) => b.session.dispatch(cmd).ok;
      const land = b.world.land;
      const west = (k) => land.spots.filter((sp) => sp.kind === k).sort((p, q) => p.x - q.x)[0];
      const mine = west('mine'), mill = west('mill');
      const ok = d({ type: 'build', spotId: mine.id, variantId: 'deepmine' }) && d({ type: 'build', spotId: mill.id, variantId: 'bakery' });
      // Hurt a little, so that their health bars are drawn.
      o.state.buildings[mine.id].hp -= 20;
      o.state.buildings[mill.id].hp -= 20;
      return { ok, mine: { x: mine.x, y: mine.y }, mill: { x: mill.x, y: mill.y } };
    });
    check(put.ok, 'a deep mine and a bakery are built in the west field');
    const walkTo = (x, y) => page.evaluate(async ([tx, ty]) => {
      const o = window.__oplot;
      for (let i = 0; i < 600; i += 1) {
        const me = o.state.units.find((u) => u.id === 0);
        const dist = Math.hypot(tx - me.x, ty - me.y);
        if (dist < 0.15) break;
        o.game.battle.session.dispatch({ type: 'move', x: (tx - me.x) / dist, y: (ty - me.y) / dist });
        o.stepShown(2, null);
        if (i % 6 === 0) await new Promise((r) => requestAnimationFrame(() => r()));
      }
      o.game.battle.session.dispatch({ type: 'move', x: 0, y: 0 });
      o.stepShown(1, null);
      o.game.battle.toKing();
    }, [x, y]);
    const shotAt = async (name) => {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${SHOTS}/perks-${tag}-05-${name}.png` });
    };
    await walkTo(put.mine.x + 0.5, put.mine.y - 0.25);
    await shotAt('king-behind-the-deep-mine');
    await walkTo(put.mine.x + 0.3, put.mine.y + 1.25);
    await shotAt('king-before-the-deep-mine');
    if (!touch) {
      await walkTo(put.mill.x + 0.5, put.mill.y - 0.25);
      await shotAt('king-behind-the-bakery');
      // The badge of the upgrade under the wide bakery: its card opens by a press on the building.
      const at = await page.evaluate((m) => window.__oplot.screenOfCell(m.x + 0.5, m.y + 0.5), put.mill);
      await page.mouse.click(at.x, at.y);
      const opened = await page.waitForSelector('[data-testid="card"]', { timeout: 3000 }).then(() => true).catch(() => false);
      check(opened, 'a press on the bakery opens its card');
    }
    await page.close();
  }
  // The king with the bow: other pictures by day, the sheet of the shot on a shot and on the volley.
  if (!touch) {
    const page = await openPage(context, 'perks-kingbow');
    await load(page, url, 'full', '&perks=royalBow');
    await page.click('[data-testid="land-greenford"] [data-testid="play"], [data-testid="land-greenford"] [data-testid="new-battle"]');
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const o = window.__oplot;
      o.setInvulnerable(true);
      const b = o.game.battle;
      window.__bow = { shots: 0, volleys: 0 };
      b.session.onEvents((events) => {
        for (const e of events) {
          if (e.type === 'unitShot' && e.unitId === 0) window.__bow.shots += 1;
          if (e.type === 'abilityUsed') window.__bow.volleys += 1;
        }
      });
      b.toKing();
    });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/perks-desk-06-king-with-the-bow.png`, clip: { x: 465, y: 250, width: 400, height: 300 } });
    await page.evaluate(() => {
      const o = window.__oplot;
      o.game.battle.session.dispatch({ type: 'startNight' });
      o.game.battle.runWith((st) => {
        const king = st.units.find((u) => u.id === 0);
        return st.phase !== 'night' || st.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - king.x, u.y - king.y) < 6.5) ? null : [{ type: 'move', x: -1, y: 0 }];
      }, 4000);
      o.game.battle.session.dispatch({ type: 'move', x: 0, y: 0 });
      o.game.battle.toKing();
      o.game.battle.speed = 0;
    });
    await page.waitForTimeout(1200);
    for (const what of ['shot', 'volley']) {
      const frames = [];
      let clock = Math.ceil(await page.evaluate(() => performance.now()));
      let since = -1;
      const before = await page.evaluate(() => ({ ...window.__bow }));
      if (what === 'volley') await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'ability' }));
      for (let i = 0; i < 400 && frames.length < 12; i += 1) {
        clock += 33;
        const now = await page.evaluate((ms) => { window.__oplot.stepShown(1, ms); window.__oplot.game.battle.toKing(); return { ...window.__bow }; }, clock);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        if (since < 0 && (what === 'shot' ? now.shots > before.shots : now.volleys > before.volleys)) since = 0;
        if (since >= 0) {
          const at = await page.evaluate(() => { const k = window.__oplot.state.units.find((u) => u.id === 0); return window.__oplot.screenOfCell(k.x, k.y); });
          const clip = { x: Math.max(0, Math.min(1330 - 420, Math.round(at.x - 210))), y: Math.max(0, Math.min(800 - 240, Math.round(at.y - 150))), width: 420, height: 240 };
          frames.push({ png: (await page.screenshot({ clip })).toString('base64'), label: `${since * 33} ms` });
          since += 1;
        }
      }
      check(frames.length >= 10, `the king with the bow, the ${what}: ${frames.length} pictures from the moment it is loosed`);
      await sheet(browser, `<b>the king with the bow — the ${what}</b>: a picture every step of the battle (33 ms) from the moment the arrow leaves`, frames, `perks-kingbow-${what}-sheet`, 420);
    }
    // Walking, he does not shoot: no shot is loosed, no picture of a shot is shown, nothing slows him. Standing again, he shoots.
    {
      const frames = [];
      let clock = Math.ceil(await page.evaluate(() => performance.now()));
      const seen = { shots: 0, strike: 0, slow: 0, near: 0, steps: 0, moved: 0 };
      const stepOnce = async (dir) => {
        clock += 33;
        const now = await page.evaluate(([ms, d]) => {
          const o = window.__oplot, b = o.game.battle;
          b.session.dispatch({ type: 'move', x: d, y: 0 });
          const k0 = o.state.units.find((u) => u.id === 0);
          const x0 = k0.x;
          o.stepShown(1, ms);
          b.toKing();
          const k = o.state.units.find((u) => u.id === 0);
          return {
            shots: window.__bow.shots, x: k.x, dx: Math.abs(k.x - x0),
            slow: k.effects.some((e) => e.kind === 'slow'),
            near: o.state.units.some((u) => u.side === 'enemy' && u.hp > 0 && Math.hypot(u.x - k.x, u.y - k.y) < 5),
          };
        }, [clock, dir]);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        now.sheet = await page.evaluate(() => window.__oplot.game.battle.scene.figureStatus(0)?.sheet ?? 'none');
        return now;
      };
      // A lead-in: a shot loosed just before the walk may still hold his feet for its moment, and its picture plays out.
      let dir = 1;
      for (let i = 0; i < 45; i += 1) await stepOnce(dir);
      const before = (await page.evaluate(() => window.__bow.shots));
      for (let i = 0; i < 96; i += 1) {
        if (i % 24 === 0) dir = -dir;
        const now = await stepOnce(dir);
        seen.steps += 1;
        seen.shots = now.shots - before;
        if (now.sheet === 'strike') seen.strike += 1;
        if (now.slow) seen.slow += 1;
        if (now.near) seen.near += 1;
        if (now.dx > 0.01) seen.moved += 1;
        if (i % 8 === 0) {
          const at = await page.evaluate(() => { const k = window.__oplot.state.units.find((u) => u.id === 0); return window.__oplot.screenOfCell(k.x, k.y); });
          const clip = { x: Math.max(0, Math.min(1330 - 420, Math.round(at.x - 210))), y: Math.max(0, Math.min(800 - 240, Math.round(at.y - 150))), width: 420, height: 240 };
          frames.push({ png: (await page.screenshot({ clip })).toString('base64'), label: `walks, step ${i}${now.near ? ', enemy near' : ''}` });
        }
      }
      check(seen.moved > seen.steps * 0.8 && seen.near > seen.steps * 0.5, `the king with the bow walks among enemies: ${seen.moved} of ${seen.steps} steps moved, an enemy within 5 cells on ${seen.near}`);
      check(seen.shots === 0 && seen.strike === 0 && seen.slow === 0, `walking, he looses no arrow (${seen.shots}), shows no picture of a shot (${seen.strike} steps) and nothing slows him (${seen.slow} steps)`);
      // He stands: the bow speaks again.
      await page.evaluate(() => window.__oplot.game.battle.session.dispatch({ type: 'move', x: 0, y: 0 }));
      const stood = { shots: 0, strike: 0 };
      const from = await page.evaluate(() => window.__bow.shots);
      for (let i = 0; i < 90; i += 1) {
        clock += 33;
        const now = await page.evaluate((ms) => { const o = window.__oplot; o.stepShown(1, ms); o.game.battle.toKing(); return { shots: window.__bow.shots, sheet: o.game.battle.scene.figureStatus(0)?.sheet }; }, clock);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const sheetNow = await page.evaluate(() => window.__oplot.game.battle.scene.figureStatus(0)?.sheet);
        if (sheetNow === 'strike') stood.strike += 1;
        const fired = now.shots - from > stood.shots;
        stood.shots = now.shots - from;
        if (fired && frames.length < 16) {
          const at = await page.evaluate(() => { const k = window.__oplot.state.units.find((u) => u.id === 0); return window.__oplot.screenOfCell(k.x, k.y); });
          const clip = { x: Math.max(0, Math.min(1330 - 420, Math.round(at.x - 210))), y: Math.max(0, Math.min(800 - 240, Math.round(at.y - 150))), width: 420, height: 240 };
          frames.push({ png: (await page.screenshot({ clip })).toString('base64'), label: `stands, shot ${stood.shots}` });
        }
      }
      check(stood.shots > 0 && stood.strike > 0, `standing, he shoots again: ${stood.shots} arrows in 90 steps, the picture of a shot on ${stood.strike} of them`);
      await sheet(browser, '<b>the king with the bow — walking and standing</b>: every eighth step of a walk among enemies (no shot, no mark of a slow), then the moments he shoots once he stands', frames, 'perks-kingbow-walk-sheet', 420);
    }
    await page.close();
  }
  await context.close();
}

/** Every perk in a short battle of its own, and the moment each shows itself. */
export async function perks(browser, url) {
  await smoke(browser, url, 0);
}

export async function perksmore(browser, url) {
  await smoke(browser, url, 1);
}

/** What the perks look like: the cards with three variants, the new buildings and units, the sheets, the mornings. */
export async function perkshots(browser, url) {
  for (const touch of [false, true]) await cards(browser, url, touch);
  for (const touch of [false, true]) await pictures(browser, url, touch);
}
