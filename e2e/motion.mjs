// A look at the sheets of blows and shots, for the eyes and not a check (asked for by name:
// `sh e2e/docker.sh motion`). First the sheets themselves: where the figure stands in each frame
// against where the still picture has it. Then bursts in play — a marauder at a wall, the king
// striking, bowmen shooting, the ram at a gate — each as one contact image of a few moments.
import { SHOTS, check, load, openPage } from './lib.mjs';

/** For each sheet: per frame, the middle of what is drawn and its lowest point, as shares of the frame. */
async function measureSheets(page) {
  return page.evaluate(async () => {
    const list = await (await fetch('./assets/manifest.json')).json();
    const out = {};
    for (const [key, e] of Object.entries(list.sprites)) {
      if (!/\.(strike|shoot|walk)$/.test(key) && !/^unit\.[a-z]+$/.test(key)) continue;
      const img = new Image();
      img.src = `./assets/${e.file}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const frames = e.frames ?? 1;
      const fw = e.frameW ?? img.width;
      const rows = [];
      for (let f = 0; f < frames; f += 1) {
        const d = ctx.getImageData(f * fw, 0, fw, img.height).data;
        // The body: columns with a good many solid pixels, so that a stray speck does not count.
        const col = new Array(fw).fill(0);
        let bottom = 0;
        for (let y = 0; y < img.height; y += 1) {
          for (let x = 0; x < fw; x += 1) {
            if (d[(y * fw + x) * 4 + 3] > 64) {
              col[x] += 1;
              bottom = Math.max(bottom, y);
            }
          }
        }
        const solid = col.map((n, x) => (n >= 6 ? x : -1)).filter((x) => x >= 0);
        const mid = solid.length ? (solid[0] + solid[solid.length - 1]) / 2 : fw / 2;
        // Specks: drawn columns far from the body.
        const specks = col.reduce((n, v, x) => n + (v > 0 && v < 6 && solid.length && (x < solid[0] - 4 || x > solid[solid.length - 1] + 4) ? 1 : 0), 0);
        rows.push({ mid: +(mid / fw).toFixed(3), foot: +((bottom + 1) / img.height).toFixed(3), bodyW: solid.length ? solid[solid.length - 1] - solid[0] : 0, specks });
      }
      out[key] = { frameW: fw, h: img.height, anchorX: e.anchorX, anchorY: e.anchorY, hit: e.hitFrame ?? e.releaseFrame ?? null, rows };
    }
    return out;
  });
}

/** Lets the bot play until `find` names a unit, then follows that unit with the camera. */
async function burst(page, name, find, playUntil) {
  await page.evaluate(([until]) => {
    // eslint-disable-next-line no-new-func
    const done = new Function('st', `return ${until};`);
    window.__oplot.setInvulnerable(true);
    return window.__oplot.playBot('sensible', done);
  }, [playUntil]);
  const id = await page.evaluate(`(${find})(window.__oplot.state)`);
  if (id === null || id === undefined) {
    console.log(`  ${name}: none found`);
    return null;
  }
  const centre = async () => page.evaluate((uid) => {
    const o = window.__oplot;
    const u = o.state.units.find((v) => v.id === uid);
    return u ? o.screenOfCell(u.x, u.y - 0.5) : null;
  }, id);
  // Closer than the normal view, with the unit in the middle.
  await page.evaluate((uid) => {
    const o = window.__oplot;
    const cam = o.game.battle.scene.camera;
    const u = o.state.units.find((v) => v.id === uid);
    const p = cam.worldToScreen(u.x, u.y - 0.5);
    cam.pan(720 - p.x, 450 - p.y);
    cam.zoom(3.4, 720, 450);
  }, id);
  await page.waitForTimeout(500);
  const trace = await page.evaluate((uid) => new Promise((done) => {
    const o = window.__oplot;
    const view = o.game.battle.scene;
    const seq = [];
    const t0 = performance.now();
    const look = () => {
      const f = view.figureStatus(uid);
      const u = o.state.units.find((v) => v.id === uid);
      const fig = view.units.get(uid);
      if (f && u) seq.push(`${Math.round(performance.now() - t0)}:${f.sheet[0]}${f.frame}/c${u.cooldown}${u.attacking ? 'A' : ''}${fig.sheetFrom === null ? '' : '*'}`);
      if (performance.now() - t0 < 1500) requestAnimationFrame(look);
      else done(seq.join(' '));
    };
    requestAnimationFrame(look);
  }), id);
  console.log(`  trace ${name}: ${trace}`);
  console.log('  keys', await page.evaluate((uid) => { const fig = window.__oplot.game.battle.scene.units.get(uid); return JSON.stringify({ still: fig.still.key, walk: fig.walk && fig.walk.key, strike: fig.strike && fig.strike.key, img: fig.img.texture.key, frame: fig.img.frame.name, from: fig.sheetFrom }); }, id));
  const frames = [];
  // The battle is held still where it stands (the picture goes on being drawn), and the figure is
  // shown each moment of its sheet in turn: a screenshot in software takes longer than a frame.
  const len = await page.evaluate((uid) => {
    const o = window.__oplot;
    o.game.battle.speed = 0;
    const fig = o.game.battle.scene.units.get(uid);
    return fig && fig.strike && fig.strike.strip ? fig.strike.strip.frames : 0;
  }, id);
  const began = len > 0;
  const hit = await page.evaluate((uid) => window.__oplot.game.battle.scene.units.get(uid)?.strike?.hit ?? null, id);
  const want = len > 0 ? [...new Set([0, 2, 4, hit ?? 5, Math.min(len - 1, (hit ?? 5) + 2), len - 1])].sort((a, b) => a - b) : [];
  for (const f of want) {
    await page.evaluate(([uid, n]) => {
      const fig = window.__oplot.game.battle.scene.units.get(uid);
      if (!fig || !fig.pace) return;
      fig.realPace = fig.realPace ?? fig.pace;
      // A sheet so slow that it stands on frame n.
      fig.pace = { ...fig.realPace, fps: 0.001, durationMs: 1e12 };
      fig.sheetFrom = performance.now() - ((n + 0.5) / 0.001) * 1000;
    }, [id, f]);
    await page.waitForTimeout(250);
    const p = await centre();
    if (!p) break;
    const st = await page.evaluate((uid) => window.__oplot.game.battle.scene.figureStatus(uid), id);
    // The camera cannot go past the edge of the land: the picture is cut round the unit wherever it is.
    const clip = { x: Math.max(0, Math.min(1440 - 280, p.x - 140)), y: Math.max(0, Math.min(900 - 250, p.y - 150)), width: 280, height: 250 };
    const png = await page.screenshot({ clip });
    frames.push({ png: png.toString('base64'), label: `frame ${st ? st.frame : '?'}${f === hit ? ' (blow)' : ''}${f === 0 ? ' (start)' : ''}` });
  }
  await page.evaluate((uid) => {
    const o = window.__oplot;
    const fig = o.game.battle.scene.units.get(uid);
    if (fig && fig.realPace) {
      fig.pace = fig.realPace;
      fig.sheetFrom = null;
    }
    o.game.battle.speed = 1;
  }, id);
  await page.evaluate(() => window.__oplot.game.battle.scene.camera.follow());
  console.log(`  ${name}: unit ${id}, sheet began: ${began}; ${frames.map((f) => f.label).join(' | ')}`);
  return { name, frames };
}

async function contact(browser, set, file) {
  const page = await browser.newPage({ viewport: { width: 1740, height: 300 } });
  const cells = set.frames.map((f) => `<figure><img src="data:image/png;base64,${f.png}"><figcaption>${f.label}</figcaption></figure>`).join('');
  await page.setContent(`<html><body style="margin:0;background:#222;color:#eee;font:14px sans-serif">
    <div style="padding:6px 10px">${set.name}</div><div style="display:flex;gap:6px;padding:0 6px">${cells}</div>
    <style>figure{margin:0}figcaption{text-align:center;padding:2px}</style></body></html>`);
  await page.screenshot({ path: `${SHOTS}/motion-${file}.png`, fullPage: true });
  await page.close();
}


/**
 * A figure turned about must stay where it stands: mirrored, its picture and each frame of its
 * blow turn about the point of its feet, and do not jump aside. Looked at on the screen itself: the
 * same unit is drawn looking right and looking left, the two pictures are laid on each other, and
 * what differs between them must lie evenly to both sides of the unit's point on the ground.
 */
async function flips(browser, url) {
  console.log('\na figure turned about stays where it stands');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'motion flips');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  // Every kind of soldier the land has room for, and a night with enemies of several kinds.
  await page.evaluate(() => {
    const o = window.__oplot;
    o.setInvulnerable(true);
    o.jumpToDay(8);
    o.giveGold(2000);
    const spots = o.game.battle.world.land.spots;
    const want = { infantry: ['spearmen', 'shieldbearers'], archers: ['bowmen', 'crossbowmen'] };
    for (const [kind, variants] of Object.entries(want)) {
      spots.filter((sp) => sp.kind === kind).slice(0, 2).forEach((sp, i) => o.game.battle.act({ type: 'build', spotId: sp.id, variantId: variants[i % variants.length] }));
    }
    o.game.battle.session.dispatch({ type: 'startNight' });
    o.runUntil((st) => st.phase !== 'night' || st.tick >= 150, 400);
    o.game.battle.speed = 0;
  });
  await page.waitForTimeout(2500);
  const CLOCK = 5_000_000;
  await page.evaluate((t) => window.__oplot.stepShown(0, t), CLOCK);
  // One unit of each kind. The battle stands, and the unit is told it does not attack: its facing can be held either way.
  const units = await page.evaluate(() => {
    const st = window.__oplot.state;
    const seen = new Map();
    for (const u of st.units) if (u.hp > 0 && !seen.has(u.kind)) seen.set(u.kind, u.id);
    return [...seen].map(([kind, id]) => ({ kind, id }));
  });
  const diffOf = (a, b) => page.evaluate(async ([pa, pb]) => {
    const read = async (png) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height);
    };
    const A = await read(pa), B = await read(pb);
    let left = -1, right = -1;
    for (let x = 0; x < A.width; x += 1) {
      let n = 0;
      for (let y = 0; y < A.height; y += 1) {
        const i = (y * A.width + x) * 4;
        if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 48) n += 1;
      }
      // A column counts when a good deal of it differs: not a speck.
      if (n >= 4) {
        if (left < 0) left = x;
        right = x;
      }
    }
    return left < 0 ? null : { left, right };
  }, [a, b]);
  const rows = [];
  for (const { kind, id } of units) {
    // The unit is stood alone on a road, far from the others (a neighbour before it would hide a part of
    // one of the two pictures), and looked at closely, in the middle of the screen.
    await page.evaluate((uid) => {
      const o = window.__oplot;
      const cam = o.game.battle.scene.camera;
      const u = o.state.units.find((v) => v.id === uid);
      let best = null;
      for (const lane of o.game.battle.world.lanes.values()) {
        const pts = lane.def.points;
        for (let i = 0; i + 1 < pts.length; i += 1) {
          for (const t of [0.25, 0.5, 0.75]) {
            const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t, y = pts[i].y + (pts[i + 1].y - pts[i].y) * t;
            if (x < 4 || y < 4 || x > o.game.battle.world.land.width - 4 || y > o.game.battle.world.land.height - 4) continue;
            const free = Math.min(...o.state.units.filter((v) => v.id !== uid).map((v) => Math.hypot(v.x - x, v.y - y)));
            if (!best || free > best.free) best = { x, y, free };
          }
        }
      }
      if (best) {
        u.x = best.x;
        u.y = best.y;
      }
      u.attacking = false;
      const p = cam.worldToScreen(u.x, u.y - 0.5);
      cam.pan(720 - p.x, 450 - p.y);
      cam.zoom(3, 720, 450);
    }, id);
    await page.waitForTimeout(700);
    const info = await page.evaluate((uid) => {
      const o = window.__oplot;
      const u = o.state.units.find((v) => v.id === uid);
      const fig = o.game.battle.scene.units.get(uid);
      return { at: o.screenOfCell(u.x, u.y), cell: o.screenOfCell(u.x + 1, u.y).x - o.screenOfCell(u.x, u.y).x, frames: fig.strike && fig.strike.strip ? fig.strike.strip.frames : 0, hit: fig.strike ? fig.strike.hit : null };
    }, id);
    const clip = { x: Math.round(Math.max(0, Math.min(1440 - 520, info.at.x - 260))), y: Math.round(Math.max(0, Math.min(900 - 360, info.at.y - 260))), width: 520, height: 360 };
    const poses = [{ name: 'still', frame: null }];
    if (info.frames > 0) {
      poses.push({ name: 'blow, first frame', frame: 0 });
      poses.push({ name: 'blow, the hit', frame: info.hit ?? Math.floor(info.frames / 2) });
      poses.push({ name: 'blow, last frame', frame: info.frames - 1 });
    }
    for (const pose of poses) {
      const shots = [];
      for (const left of [false, true]) {
        await page.evaluate(([uid, l, n, clock]) => {
          const o = window.__oplot;
          const fig = o.game.battle.scene.units.get(uid);
          const u = o.state.units.find((v) => v.id === uid);
          u.attacking = false;
          fig.face.left = l;
          fig.face.heldUntil = 1e15;
          if (uid === 0) o.state.king.faceX = l ? -1 : 1;
          if (fig.pace) {
            fig.realPace = fig.realPace ?? fig.pace;
            // A sheet so slow that it stands on frame n; no sheet at all for the still picture.
            fig.pace = { ...fig.realPace, fps: 0.001, durationMs: 1e12 };
            fig.sheetFrom = n === null ? null : clock - ((n + 0.5) / 0.001) * 1000;
          }
        }, [id, left, pose.frame, CLOCK]);
        await page.waitForTimeout(220);
        shots.push((await page.screenshot({ clip })).toString('base64'));
      }
      const d = await diffOf(shots[0], shots[1]);
      const st = await page.evaluate((uid) => window.__oplot.game.battle.scene.figureStatus(uid), id);
      if (!d) {
        rows.push({ kind, pose: pose.name, off: null });
        continue;
      }
      // What differs lies from `left` to `right`; turned about its feet, the middle of that is the feet.
      const off = (d.left + d.right) / 2 + clip.x - info.at.x;
      rows.push({ kind, pose: pose.name, off, span: d.right - d.left, cell: info.cell, sheet: st ? `${st.sheet} ${st.frame}` : '?' });
    }
    await page.evaluate((uid) => {
      const fig = window.__oplot.game.battle.scene.units.get(uid);
      if (fig.realPace) fig.pace = fig.realPace;
      fig.sheetFrom = null;
      fig.face.heldUntil = 0;
    }, id);
  }
  for (const kind of new Set(rows.map((r) => r.kind))) {
    const mine = rows.filter((r) => r.kind === kind);
    const told = mine.map((r) => (r.off === null ? `${r.pose}: no difference seen` : `${r.pose} [${r.sheet}] ${r.off >= 0 ? '+' : ''}${r.off.toFixed(1)}`)).join('; ');
    const worst = Math.max(...mine.map((r) => (r.off === null ? 0 : Math.abs(r.off) / r.cell)));
    // Within a twelfth of a cell: less than the eye takes for a step aside.
    check(mine.some((r) => r.off !== null) && worst <= 1 / 12, `${kind}: turned about, it stays on its feet (points off the middle, a cell is ${mine[0].cell ? mine[0].cell.toFixed(0) : '?'}: ${told})`);
  }
  await context.close();
}

export async function motion(browser, url) {
  await flips(browser, url);
  console.log('\nthe sheets of blows and shots');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await openPage(context, 'motion');
  await load(page, url);
  const sheets = await measureSheets(page);
  for (const [key, s] of Object.entries(sheets)) {
    if (!/\.(strike|shoot)$/.test(key)) continue;
    const kind = key.split('.')[1];
    const still = sheets[`unit.${kind}`];
    const mids = s.rows.map((r) => r.mid);
    const feet = s.rows.map((r) => r.foot);
    const specks = s.rows.reduce((n, r) => n + r.specks, 0);
    console.log(`  ${key}: ${s.frameW}x${s.h}, hit ${s.hit}; middle of the body ${Math.min(...mids).toFixed(2)}…${Math.max(...mids).toFixed(2)} (still ${still ? still.rows[0].mid : '-'}), feet ${Math.min(...feet).toFixed(2)}…${Math.max(...feet).toFixed(2)} (anchor ${s.anchorY}), stray specks ${specks}`);
  }

  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  const sets = [];
  const enemyAtWall = `(st) => { const u = st.units.find((v) => v.kind === 'marauder' && v.attacking && v.enemy && v.enemy.targetSpot && st.buildings[v.enemy.targetSpot] && st.buildings[v.enemy.targetSpot].kind === 'wall'); return u ? u.id : null; }`;
  sets.push(await burst(page, 'marauder at a wall', enemyAtWall,
    "st.phase === 'night' && st.units.some((v) => v.kind === 'marauder' && v.attacking && v.enemy && v.enemy.targetSpot && st.buildings[v.enemy.targetSpot] && st.buildings[v.enemy.targetSpot].kind === 'wall')"));
  sets.push(await burst(page, 'bowmen shooting', `(st) => { const u = st.units.find((v) => v.kind === 'bowman' && v.attacking); return u ? u.id : null; }`,
    "st.phase === 'night' && st.units.some((v) => v.kind === 'bowman' && v.attacking)"));
  sets.push(await burst(page, 'the king striking', '(st) => { const u = st.units.find((v) => v.id === 0 && v.attacking); return u ? u.id : null; }',
    "st.phase === 'night' && st.units.some((v) => v.id === 0 && v.attacking)"));
  sets.push(await burst(page, 'the ram at a gate', `(st) => { const u = st.units.find((v) => v.kind === 'ram' && v.attacking); return u ? u.id : null; }`,
    "st.phase === 'night' && st.units.some((v) => v.kind === 'ram' && v.attacking)"));
  await context.close();

  // Spearmen, in a battle of their own: the bot does not always raise them.
  const second = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await openPage(second, 'motion spearmen');
  await load(p2, url);
  await p2.click('[data-testid="land-greenford"] [data-testid="play"]');
  await p2.waitForTimeout(400);
  await p2.evaluate(() => {
    const o = window.__oplot;
    o.giveGold(60);
    o.game.battle.act({ type: 'build', spotId: 'BI1', variantId: 'spearmen' });
  });
  sets.push(await burst(p2, 'spearmen striking', `(st) => { const u = st.units.find((v) => v.kind === 'spearman' && v.attacking); return u ? u.id : null; }`,
    "st.phase === 'night' && st.units.some((v) => v.kind === 'spearman' && v.attacking)"));
  await second.close();
  for (const [i, set] of sets.entries()) if (set) await contact(browser, set, `${i + 1}-${set.name.replace(/\s+/g, '-')}`);
}
