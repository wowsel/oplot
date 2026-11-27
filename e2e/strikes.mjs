// The blows of the hound, the ram and the armoured raider, whose sheets the art drew anew: the game
// takes the size of a frame and the frame of the blow from the list of the art, and the blow lands
// on that frame in play. For each: the figure in play at a building it strikes, held on the frames
// of its sheet in turn — one still at the frame of the blow, and a contact image of the sheet.
import { SHOTS, check, load, openPage } from './lib.mjs';

const VIEW = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

const CASES = [
  { kind: 'hound', at: ['mine'], name: 'the hound at a mine' },
  { kind: 'ram', at: ['wall', 'tower', 'archers', 'infantry', 'mill', 'mine', 'castle'], name: 'the ram at a building' },
  { kind: 'armored', at: ['wall', 'tower', 'archers', 'infantry', 'mill', 'mine', 'castle'], name: 'the armoured raider at a building' },
  // A soldier of the player's: his sheet is wider than his figure by the reach of the spear, and is played straight through.
  { kind: 'spearman', soldier: true, at: [], name: 'the spearman at an enemy' },
  // The king: the frames of his blow are far wider than he is, and he is the one the camera follows.
  { kind: 'king', soldier: true, king: true, at: [], name: 'the king at an enemy' },
];

async function one(browser, url, c) {
  const context = await browser.newContext(VIEW);
  const page = await openPage(context, `strikes-${c.kind}`);
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const listed = await page.evaluate(async (kind) => (await (await fetch('./assets/manifest.json')).json()).sprites[`unit.${kind}.strike`] ?? null, c.kind);
  // The bot plays until one of the kind is at blows with a building of the kinds named.
  const id = await page.evaluate(async ([kind, kinds, soldier]) => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    if (soldier && kind === 'king') {
      // He is sent at the nearest enemy of the first night until he strikes it; his enemies are kept on their feet.
      const b = o.game.battle, king = () => o.state.units.find((v) => v.id === 0);
      o.runUntil((st) => st.phase === 'night' && st.units.some((v) => v.side === 'enemy' && v.hp > 0), 20_000);
      for (let i = 0; i < 1500 && !king()?.attacking; i += 1) {
        const k = king();
        const foe = o.state.units.filter((v) => v.side === 'enemy' && v.hp > 0).sort((p, q) => Math.hypot(p.x - k.x, p.y - k.y) - Math.hypot(q.x - k.x, q.y - k.y))[0];
        if (!foe) break;
        for (const v of o.state.units) if (v.hp > 0) v.hp = v.maxHp;
        // The command is a direction: towards the enemy, and none once he is beside it.
        const far = Math.hypot(foe.x - k.x, foe.y - k.y);
        b.session.dispatch({ type: 'move', x: far > 0.7 ? foe.x - k.x : 0, y: far > 0.7 ? foe.y - k.y : 0 });
        let n = 0;
        o.runUntil((st) => (n += 1) > 4 || st.units.find((v) => v.id === 0)?.attacking === true, 6);
      }
      b.session.dispatch({ type: 'move', x: 0, y: 0 });
      window.__walk = [];
      return king()?.attacking ? 0 : null;
    }
    if (soldier) {
      // His house is built, the night begins, and the first of his kind at blows with an enemy is the one looked at.
      const b = o.game.battle, w = b.world;
      const variant = w.content.buildings.infantry.variants.find((v) => v.squad?.unit === kind)?.id;
      const spot = w.land.spots.find((sp) => sp.kind === 'infantry')?.id;
      o.giveGold(200);
      if (!variant || !spot || !b.session.dispatch({ type: 'build', spotId: spot, variantId: variant }).ok) return null;
      const mine = (st) => st.units.find((v) => v.kind === kind && v.hp > 0 && v.attacking && v.side !== 'enemy');
      // On his way to the enemy: his walk goes through the frames of its sheet (a soldier's number is below zero, and the frame is counted from it).
      o.runUntil((st) => st.phase === 'night', 20_000);
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      const walk = new Set();
      let clock = 6_000_000;
      for (let i = 0; i < 900 && walk.size < 4 && !mine(o.state); i += 1) {
        clock += 1000 / 30;
        o.stepShown(1, clock);
        await frame();
        for (const v of o.state.units) if (v.kind === kind && v.hp > 0) { const f = b.scene.figureStatus(v.id); if (f?.sheet === 'walk') walk.add(f.frame); }
      }
      o.stepShown(0, null);
      window.__walk = [...walk];
      o.runUntil((st) => st.phase === 'night' && mine(st) !== undefined, 20_000);
      return mine(o.state)?.id ?? null;
    }
    const found = (st) => st.units.find((v) => v.kind === kind && v.hp > 0 && v.attacking && v.enemy && v.enemy.targetSpot && kinds.includes(st.buildings[v.enemy.targetSpot]?.kind));
    o.playBot('sensible', (st) => st.phase === 'night' && found(st) !== undefined);
    if (found(o.state) || kind !== 'hound') return found(o.state)?.id ?? null;
    // The bot's soldiers met every hound before it reached a mine. A battle with mines and nothing to guard
    // them, then: the first night hounds come, and the king kept out of their way.
    o.game.battle.restart();
    const land = o.game.battle.world.land;
    const first = land.nights.findIndex((night) => night.some((w) => w.units.some((u) => u.enemy === 'hound'))) + 1;
    if (first > 1) o.jumpToDay(first);
    o.giveGold(200);
    for (const sp of land.spots) if (sp.kind === 'mine') o.game.battle.session.dispatch({ type: 'build', spotId: sp.id, variantId: 'goldmine' });
    o.runUntil((st) => st.phase === 'night' && found(st) !== undefined, 20_000);
    return found(o.state)?.id ?? null;
  }, [c.kind, c.at, c.soldier === true]);
  if (id === null) {
    check(false, `${c.name}: none was found at blows with a building in the whole battle`);
    await context.close();
    return;
  }
  // What it is drawn with — read while it stands: in a battle that goes on it may fall before its third blow.
  const fig = await page.evaluate((uid) => {
    const o = window.__oplot;
    const f = o.game.battle.scene.units.get(uid);
    if (!f || !f.strike) return null;
    const tex = o.game.battle.scene.scene.textures.get(f.strike.key);
    const fr = tex.get(0);
    const spot = o.state.units.find((u) => u.id === uid)?.enemy?.targetSpot ?? null;
    return { key: f.strike.key, frames: f.strike.strip?.frames ?? 0, fps: f.strike.strip?.fps ?? 0, hit: f.strike.hit, frameW: fr.width, frameH: fr.height, count: tex.frameTotal - 1, ax: f.strike.ax, stillAx: f.still.ax, wCells: f.strike.w / 64, target: spot ? o.state.buildings[spot]?.kind : null };
  }, id);
  // Its next blows, step by step of the battle with the scene's clock held to the battle's: what the
  // figure shows on the very step each blow is dealt, however slowly this machine draws.
  const play = await page.evaluate(async ([uid, soldier]) => {
    const o = window.__oplot;
    const view = o.game.battle.scene;
    o.game.battle.speed = 0;
    const seen = [];
    let due = false;
    o.game.battle.session.onEvents((events) => { for (const e of events) if ((e.type === 'unitAttacked' || e.type === 'unitStruck') && e.unitId === uid) due = true; });
    let clock = 7_000_000;
    // The one looked at is kept on its feet for its three blows: the check is of how a blow is drawn, not of who wins.
    const hp = o.state.units.find((u) => u.id === uid)?.hp ?? 0;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    o.stepShown(0, clock);
    await frame();
    for (let i = 0; i < 400 && seen.length < 3 && o.state.units.some((u) => u.id === uid && u.hp > 0); i += 1) {
      clock += 1000 / 30;
      due = false;
      { const u = o.state.units.find((v) => v.id === uid); if (u && u.hp > 0) u.hp = hp; }
      // A soldier's enemies are kept on their feet too: he has someone to strike for all three blows.
      if (soldier) for (const v of o.state.units) if (v.side === 'enemy' && v.hp > 0) v.hp = v.maxHp;
      o.stepShown(1, clock);
      await frame();
      await frame();
      if (due) { const f = view.figureStatus(uid); if (f) seen.push(f); }
    }
    o.stepShown(0, null);
    return seen;
  }, [id, c.soldier === true]);
  check(listed !== null && fig !== null && fig.key === `art.unit.${c.kind}.strike`, `${c.name}: its blow is drawn from the sheet of the art (${fig?.key})`);
  if (!listed || !fig) { await context.close(); return; }
  check(fig.frames === listed.frames && fig.frameW === Math.round(listed.frameW) && fig.frameH === listed.h && fig.count >= listed.frames,
    `the sheet is cut as the list of the art says: ${fig.frames} frames of ${fig.frameW}×${fig.frameH} (the list: ${listed.frames} of ${listed.frameW}×${listed.h})`);
  check(fig.hit === listed.hitFrame, `the frame of the blow is the list's: ${fig.hit} (the list: ${listed.hitFrame})`);
  const onHit = play.filter((f) => f.sheet === 'strike' && Math.abs(f.frame - fig.hit) <= 1).length;
  if (c.soldier && !c.king) { const walk = await page.evaluate(() => window.__walk ?? []); check(walk.length >= 3 && walk.every((f) => f >= 0), `on his way his walk goes through the frames of its sheet: ${walk.join(', ') || 'none seen'}`); }
  // A sheet played there and back would show its frames falling after the blow; played straight through they only rise until it ends.
  if (c.soldier) {
    const run = await page.evaluate(async (uid) => {
      const o = window.__oplot, view = o.game.battle.scene;
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      let clock = 8_000_000, last = -1, falls = 0, top = -1, stood = null, watched = 0, drift = 0, slip = 0, worst = '';
      const seq = [];
      // The blows he takes throw him back a little, with his ring and his shadow: that is put away here, so that what is measured is his own blow alone.
      { const g0 = view.units.get(uid); if (g0) Object.defineProperty(g0, 'recoilAt', { get: () => -1e12, set() {}, configurable: true }); }
      for (let i = 0; i < 240; i += 1) {
        clock += 1000 / 30;
        for (const v of o.state.units) if (v.hp > 0) v.hp = v.maxHp;
        o.stepShown(1, clock);
        await frame(); await frame();
        const f = view.figureStatus(uid);
        if (!f) break;
        if (f.sheet === 'strike') { if (f.frame < last) falls += 1; last = f.frame; top = Math.max(top, f.frame); seq.push(f.frame); }
        else { if (last >= 0) seq.push('|'); last = -1; }
        // While he stands and strikes, his picture stays where it was put and the camera where it looked: the wide frames move neither.
        const u = o.state.units.find((v) => v.id === uid), g = view.units.get(uid), on = view.camera.worldToScreen(u?.x ?? 0, u?.y ?? 0);
        if (u && g && stood && stood.x === u.x && stood.y === u.y && stood.n >= 2) {
          if (f.sheet === 'strike') { watched += 1; const d = Math.max(Math.abs(g.img.x - stood.ix), Math.abs(g.img.y - stood.iy)); if (d > drift) { drift = d; worst = `frame ${f.frame}: ${(g.img.x - stood.ix).toFixed(1)} across, ${(g.img.y - stood.iy).toFixed(1)} down`; } slip = Math.max(slip, Math.abs(on.x - stood.sx), Math.abs(on.y - stood.sy)); }
          stood.n += 1;
        } else if (u && g) stood = stood && stood.x === u.x && stood.y === u.y ? { ...stood, n: stood.n + 1, ix: g.img.x, iy: g.img.y, sx: on.x, sy: on.y } : { x: u.x, y: u.y, n: 0, ix: g.img.x, iy: g.img.y, sx: on.x, sy: on.y };
      }
      o.stepShown(0, null);
      return { falls, top, seq: seq.join(' ').slice(0, 160), watched, drift, slip, worst };
    }, id);
    check(run.falls === 0 && run.top === fig.frames - 1, `the sheet is played straight through, never back: its frames only rise within a blow, up to the last (${run.top} of ${fig.frames - 1}); ${run.seq}`);
    check(run.watched >= 10 && run.drift <= 0.5 && run.slip <= 0.5, `through ${run.watched} frames of his blows, standing, his picture's place moves by ${run.drift.toFixed(2)} points at the most and his place on the screen (where the camera looks) by ${run.slip.toFixed(2)}${run.worst ? ` (${run.worst})` : ''}`);
  }
  check(play.length > 0 && onHit === play.length, `in play, on the step a blow is dealt the figure shows that frame of its sheet, to within one: ${play.map((f) => `${f.sheet} ${f.frame}`).join(', ') || 'no blow seen'}`);
  console.log(`  (${c.kind}: the sheet stands on the figure's feet at ${fig.ax.toFixed(3)} of a frame, the still picture at ${fig.stillAx.toFixed(3)}; a frame is ${fig.wCells.toFixed(2)} cells wide; it strikes ${fig.target ? `a ${fig.target}` : 'an enemy'})`);

  // Held still, close: each frame of the sheet in turn.
  await page.evaluate((uid) => {
    const o = window.__oplot;
    o.game.battle.speed = 0;
    const cam = o.game.battle.scene.camera;
    const u = o.state.units.find((v) => v.id === uid);
    // For the eye: the battle stands, and the crowd round the one looked at is taken off the field — its own kind stays.
    o.state.units = o.state.units.filter((v) => v.side !== 'enemy' || v.kind === u.kind);
    cam.free();
    const p = cam.worldToScreen(u.x, u.y - 0.5);
    cam.pan(720 - p.x, 450 - p.y);
    cam.zoom(3.6, 720, 450);
  }, id);
  await page.waitForTimeout(1200);
  const want = [...new Set([0, 2, 4, fig.hit, Math.min(fig.frames - 1, fig.hit + 1), Math.min(fig.frames - 1, fig.hit + 3), fig.frames - 1])].sort((a, b) => a - b);
  const frames = [];
  for (const f of want) {
    await page.evaluate(([uid, n]) => {
      const fg = window.__oplot.game.battle.scene.units.get(uid);
      if (!fg || !fg.pace) return;
      fg.realPace = fg.realPace ?? fg.pace;
      fg.pace = { ...fg.realPace, fps: 0.001, durationMs: 1e12 };
      fg.sheetFrom = performance.now() - ((n + 0.5) / 0.001) * 1000;
    }, [id, f]);
    await page.waitForTimeout(500);
    const p = await page.evaluate((uid) => { const o = window.__oplot; const u = o.state.units.find((v) => v.id === uid); return u ? o.screenOfCell(u.x, u.y - 0.5) : null; }, id);
    if (!p) break;
    const shown = await page.evaluate((uid) => window.__oplot.game.battle.scene.figureStatus(uid), id);
    const clip = { x: Math.max(0, Math.min(1440 - 420, p.x - 210)), y: Math.max(0, Math.min(900 - 300, p.y - 170)), width: 420, height: 300 };
    const png = await page.screenshot({ clip });
    frames.push({ png: png.toString('base64'), label: `frame ${shown ? shown.frame : '?'}${f === fig.hit ? ' (the blow)' : ''}` });
    if (f === fig.hit) {
      const wide = { x: Math.max(0, Math.min(1440 - 760, p.x - 380)), y: Math.max(0, Math.min(900 - 520, p.y - 290)), width: 760, height: 520 };
      await page.screenshot({ path: `${SHOTS}/strikes-${c.kind}-at-the-blow.png`, clip: wide });
    }
  }
  check(frames.length === want.length, `${frames.length} frames of the sheet were shown in play, the blow among them`);
  const sheet = await browser.newPage({ viewport: { width: frames.length * 426 + 12, height: 340 } });
  await sheet.setContent(`<html><body style="margin:0;background:#222;color:#eee;font:14px sans-serif">
    <div style="padding:6px 10px">${c.name}: unit.${c.kind}.strike, ${fig.frames} frames of ${fig.frameW}×${fig.frameH}, the blow on frame ${fig.hit}</div>
    <div style="display:flex;gap:6px;padding:0 6px">${frames.map((f) => `<figure style="margin:0"><img src="data:image/png;base64,${f.png}"><figcaption style="text-align:center;padding:2px">${f.label}</figcaption></figure>`).join('')}</div></body></html>`);
  await sheet.screenshot({ path: `${SHOTS}/strikes-${c.kind}-sheet.png`, fullPage: true });
  await sheet.close();
  await context.close();
}

/** A hundred marauders at one building, all striking: what the game's own work in a frame is with their sheet, and with the lunge of the still picture in its place. */
async function crowd(browser, url) {
  console.log('\na hundred marauders striking one building');
  const context = await browser.newContext(VIEW);
  const page = await openPage(context, 'strikes-crowd');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(500);
  const set = await page.evaluate(() => {
    const o = window.__oplot, st0 = o.state;
    o.setInvulnerable(true);
    const found = (st) => st.units.find((v) => v.kind === 'marauder' && v.hp > 0 && v.attacking && v.enemy?.targetSpot && st.buildings[v.enemy.targetSpot]);
    o.runUntil((st) => st.phase === 'night' && found(st) !== undefined, 30_000);
    const one = found(o.state);
    if (!one) return null;
    const st = o.state, spot = one.enemy.targetSpot;
    // The building stands whatever they do, they stand whatever is done to them, and nobody else is on the field.
    st.buildings[spot].hp = st.buildings[spot].maxHp = 1e9;
    st.units = st.units.filter((v) => v.side !== 'enemy' || v.id === one.id);
    for (let i = 1; i < 100; i += 1) {
      const c = JSON.parse(JSON.stringify(one));
      c.id = st.nextUnitId; st.nextUnitId += 1;
      c.cooldown = (one.cooldown + i) % 30;
      st.units.push(c);
    }
    for (const v of st.units) if (v.side === 'enemy') v.hp = v.maxHp = 1e9;
    void st0;
    return { spot, kind: st.buildings[spot].kind };
  });
  check(set !== null, set ? `a hundred marauders stand at one ${set.kind} (${set.spot})` : 'no marauder was found at blows with a building');
  if (!set) { await context.close(); return; }
  const watch = (sheets) => page.evaluate(([on, ms]) => new Promise((done) => {
    const o = window.__oplot, b = o.game.battle, v = b.scene;
    for (const u of o.state.units) {
      if (u.kind !== 'marauder') continue;
      const f = v.units.get(u.id);
      if (!f) continue;
      f.keptStrike ??= f.strike; f.keptPace ??= f.pace;
      f.strike = on ? f.keptStrike : null; f.pace = on ? f.keptPace : null;
    }
    o.stepShown(0, null);
    o.setSpeed(1);
    const work = [];
    window.__at ??= (() => { const u = o.state.units.find((x) => x.kind === 'marauder'); return { x: u.x, y: u.y }; })();
    const at = window.__at;
    let t0 = 0, lead = 15, striking = 0, onSheet = 0;
    const frame = (now) => {
      if (lead > 0) { lead -= 1; t0 = now; requestAnimationFrame(frame); return; }
      // They are kept where the first stands, a little apart: all of them within reach of the building.
      o.state.units.filter((u) => u.kind === 'marauder').forEach((u, i) => { u.x = at.x + Math.cos(i) * 0.25 * (i % 4) / 3; u.y = at.y + Math.sin(i) * 0.25 * (i % 4) / 3; });
      work.push(o.timings().frameMs);
      striking = Math.max(striking, o.state.units.filter((u) => u.kind === 'marauder' && u.attacking).length);
      onSheet = Math.max(onSheet, o.state.units.filter((u) => u.kind === 'marauder' && v.figureStatus(u.id)?.sheet === 'strike').length);
      if (now - t0 < ms) requestAnimationFrame(frame);
      else { b.speed = 0; done({ work, striking, onSheet, figures: o.state.units.filter((u) => u.kind === 'marauder' && v.units.has(u.id)).length }); }
    };
    requestAnimationFrame(frame);
  }), [sheets, 3000]);
  const median = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
  await watch(true);
  const withSheet = [], withLunge = [];
  let seen = null, plain = null;
  for (let i = 0; i < 3; i += 1) {
    plain = await watch(false); withLunge.push(median(plain.work));
    seen = await watch(true); withSheet.push(median(seen.work));
  }
  const a = median(withSheet), b = median(withLunge);
  const listed = await page.evaluate(async () => (await (await fetch('./assets/manifest.json')).json()).sprites['unit.marauder.strike']);
  check(seen.figures >= 100 && seen.striking >= 90 && seen.onSheet >= 20 && plain.onSheet === 0, `${seen.figures} of them are drawn, ${seen.striking} strike, up to ${seen.onSheet} at once are on a frame of their sheet (${listed.frames} frames of ${listed.frameW}×${listed.h}); with the sheet put away, none`);
  check(a <= b * 1.25 + 0.5, `the game's own work in a frame with their sheet is ${a.toFixed(2)} ms against ${b.toFixed(2)} ms with the lunge of the still picture in its place (medians of three watches each: ${withSheet.map((x) => x.toFixed(2)).join(', ')} / ${withLunge.map((x) => x.toFixed(2)).join(', ')})`);
  await page.evaluate(() => { const o = window.__oplot, cam = o.game.battle.scene.camera, u = o.state.units.find((v) => v.kind === 'marauder'); cam.free(); const p = cam.worldToScreen(u.x, u.y); cam.pan(720 - p.x, 450 - p.y); o.game.battle.play(0); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/strikes-crowd-marauders.png` });
  await context.close();
}

export async function strikes(browser, url) {
  console.log('\nthe blows drawn anew: the hound, the ram, the armoured raider');
  for (const c of CASES) await one(browser, url, c);
  await crowd(browser, url);
}
