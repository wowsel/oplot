// The sound: silent until the player touches the game, then music by where the game is and sounds
// of the battle; the volumes in the pause, kept for the next visit; M; a crowded moment that does
// not clip. And the night twice as fast, and the question before leaving a night.
import { SHOTS, check, load, problems, stateOf } from './lib.mjs';
import { serveTones } from './tones.mjs';

/** A page that reports its errors, but expects the browser's own word about the one file that is missing. */
async function soundPage(context, name) {
  const page = await context.newPage();
  const warnings = [];
  page.on('pageerror', (e) => problems.push(`${name}: page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'warning') warnings.push(m.text());
    else if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${name}: console.error: ${m.text()}`);
  });
  return { page, warnings };
}

const status = (page) => page.evaluate(() => window.__oplot.sound.engine.status());

export async function sound(browser, url) {
  console.log('\nthe sound');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page, warnings } = await soundPage(context, 'sound');
  await serveTones(page);
  await load(page, url);
  await page.waitForTimeout(600);
  let st = await status(page);
  check(st.state === 'none' || st.state === 'suspended', `before the player touches the game it is silent: the sound is ${st.state}`);

  // The first gesture lets the sound out: the music of the lands begins.
  await page.mouse.click(30, 450);
  await page.waitForFunction(() => window.__oplot.sound.engine.status().state === 'running', null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(800);
  st = await status(page);
  check(st.state === 'running', `a click lets the sound out: ${st.state}`);
  check(st.sfx === 4 && st.music === 4, `the list of sounds is read: ${st.sfx} sounds, ${st.music} themes`);
  check(st.theme === 'title', `the lands have their theme: ${st.theme}`);
  check(warnings.some((w) => w.includes('missing.wav')), 'a sound file that is not there is a warning, not an error');

  // The day's theme is played a few times and then leaves the day to its own sounds: it is watched
  // for from the moment the battle is asked for, so that a busy machine does not look too late.
  await page.evaluate(() => {
    window.__dayTheme = null;
    const watch = setInterval(() => {
      const x = window.__oplot.sound.engine.status();
      if (x.theme === 'day' && x.ambience === 'ambience.day') {
        window.__dayTheme = { theme: x.theme, ambience: x.ambience, loop: window.__oplot.sound.engine.loopOf() };
        clearInterval(watch);
      }
    }, 40);
  });
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForFunction(() => window.__dayTheme !== null, null, { timeout: 90_000 }).catch(() => {});
  const heard = await page.evaluate(() => window.__dayTheme);
  st = { ...(await status(page)), theme: heard?.theme ?? null, ambience: heard?.ambience ?? (await status(page)).ambience };
  const loop = heard?.loop ?? null;
  check(st.theme === 'day' && st.ambience === 'ambience.day', `the day has its theme and its sounds: ${st.theme}, ${st.ambience}`);
  check(loop && loop.loop && Math.abs(loop.start - 0.1) < 1e-6 && Math.abs(loop.end - 1.9) < 1e-6,
    `the theme loops where the list says: ${JSON.stringify(loop)}`);

  // Many of one sound at once: no more than three start.
  const before = await page.evaluate(() => window.__oplot.sound.engine.started);
  await page.evaluate(() => window.__oplot.sound.engine.play(Array.from({ length: 12 }, () => ({ key: 'blade.hit', pan: 0, gain: 1 }))));
  const blows = (await page.evaluate(() => window.__oplot.sound.engine.started)) - before;
  check(blows === 3, `twelve blows at once sound as three: ${blows}`);

  // The volumes in the pause, kept for the next visit.
  await page.click('[data-testid="pause-button"]');
  await page.waitForSelector('[data-testid="sound"]');
  await page.locator('[data-testid="music-volume"]').fill('30');
  await page.locator('[data-testid="sfx-volume"]').fill('100');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/sound-01-pause-volumes.png` });
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('oplot.meta')).settings);
  check(saved.music === 0.3 && saved.sfx === 1, `the sliders set the volumes and they are kept: music ${saved.music}, sounds ${saved.sfx}`);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(150);
  check(await page.locator('[data-testid="mute"]').getAttribute('data-muted') === 'true', 'M turns all the sound off');
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(150);
  check(await page.locator('[data-testid="mute"]').getAttribute('data-muted') === 'false', 'and on again');
  await page.reload();
  await page.waitForFunction(() => window.__oplot !== undefined);
  saved = await page.evaluate(() => ({ music: window.__oplot.sound.music, sfx: window.__oplot.sound.sfx }));
  check(saved.music === 0.3 && saved.sfx === 1, `the next visit starts with them: ${JSON.stringify(saved)}`);

  // A crowded moment, mixed offline: the limiter keeps it from clipping.
  const mix = await page.evaluate(() => window.__oplot.mixPeak());
  check(mix.peak < 1 && mix.peak > 0.05, `a loud theme and ${mix.voices} loud blows at once peak at ${mix.peak.toFixed(3)}, below the top of the scale`);
  // The same moment with eight tar towers throwing and bursting at once over their bed: under the same ceiling.
  const tarMix = await page.evaluate(() => window.__oplot.mixPeak(8));
  check(tarMix.peak < 1 && tarMix.peak > 0.05 && tarMix.tar >= 2 && tarMix.tar <= 6,
    `with eight tar towers throwing and bursting at once on top of it the mix peaks at ${tarMix.peak.toFixed(3)} (${mix.peak.toFixed(3)} without), below the top of the scale; of their sixteen sounds ${tarMix.tar} start`);
  await context.close();

  await tarHeard(browser, url);
  await fast(browser, url);
}

/** The tar tower heard: its throw on its beat, the burst as the glob lands, and one bed for the tar at work. */
async function tarHeard(browser, url) {
  console.log('\nthe tar tower heard');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page } = await soundPage(context, 'tar-sound');
  await serveTones(page);
  await load(page, url, 'full', '&perks=fortifications');
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForSelector('[data-testid="pause-button"]', { timeout: 60_000 });
  await page.waitForTimeout(400);
  const lim = await page.evaluate(() => {
    const o = window.__oplot, b = o.game.battle;
    o.giveGold(400);
    o.setInvulnerable(true);
    const spot = b.world.land.spots.filter((sp) => sp.kind === 'tower').sort((p, q) => p.x - q.x)[0];
    b.session.dispatch({ type: 'build', spotId: spot.id, variantId: 'tartower' });
    o.runUntil((st) => st.phase === 'night');
    b.speed = 0;
    // The tower in the middle of the screen: it is heard in full.
    const cam = b.scene.camera, at = o.screenOfSpot(spot.id);
    cam.free();
    cam.pan(innerWidth / 2 - at.x, innerHeight / 2 - at.y);
    window.__tarSpot = spot.id;
    return o.tarLimits();
  });
  await page.waitForTimeout(300);
  const tarOf = (timeline) => timeline.filter((x) => x.cue.key.startsWith('strike.tar.'));
  // The night has begun and nobody is near yet: half a second with nothing of the tar asked for, and no bed.
  let heard = tarOf(await page.evaluate(() => window.__oplot.recordSteps(15)));
  let bed = (await status(page)).bed;
  check(heard.length === 0 && bed.level === 0 && !bed.sounding, `with nobody in its tar the tower is silent (${heard.length} sounds asked for, the bed at ${bed.level})`);
  // The enemy walks into the tar and is kept there.
  const held = await page.evaluate(() => {
    const o = window.__oplot, units = o.game.battle.world.content.units;
    const inTar = (st) => st.units.filter((u) => u.side === 'enemy' && u.hp > 0 && u.effects.some((e) => e.kind === 'slow')).length;
    o.runUntil((st) => inTar(st) >= 1, 6000);
    for (const d of Object.values(units)) if (d.side === 'enemy') { d.speed = 0.0001; if (d.attack) d.attack.damage = 0; }
    for (const u of o.state.units) if (u.side === 'enemy') { u.hp = u.maxHp = 1e7; u.damage = 0; }
    return inTar(o.state);
  });
  check(held >= 1, `enemies walk into the tar: ${held}`);
  // Six seconds of it, step by step: the throws on the tower's beat, each burst a glob's flight after its throw.
  heard = tarOf(await page.evaluate(() => window.__oplot.recordSteps(180)));
  const stepMs = 1000 / 30;
  const throws = heard.filter((x) => x.cue.key === 'strike.tar.throw'), bursts = heard.filter((x) => x.cue.key === 'strike.tar.splash');
  const gaps = throws.slice(1).map((x, i) => Math.round((x.t - throws[i].t) / stepMs));
  check(throws.length >= 4 && throws.length <= 6 && gaps.every((g) => g === lim.everyTicks), `the throw is asked for on the tower's beat: ${throws.length} in six seconds, ${gaps.join(', ')} steps apart (the beat is ${lim.everyTicks})`);
  const late = bursts.map((b) => Math.min(...throws.map((x) => Math.abs(Math.round((b.t - x.t) / stepMs) - lim.flightTicks))));
  check(bursts.length >= throws.length - 1 && bursts.length <= throws.length + 1 && late.every((d) => d <= 1), `the burst is asked for as the glob lands, ${lim.flightTicks} steps after its throw: ${bursts.length} bursts`);
  const pans = [...new Set(throws.map((x) => x.cue.pan.toFixed(2)))];
  check(heard.every((x) => x.cue.gain === 1 && Math.abs(x.cue.pan) <= 0.7) && pans.length === 1,
    `both are heard in full, the tower being on the screen, the throw always from the tower's side (${pans.join(', ')}; the bursts at ${[...new Set(bursts.map((x) => x.cue.pan.toFixed(2)))].join(', ')})`);
  // Played by the game itself: the three sounds start, and the bed comes up — one loop, however long the tar works.
  const before = await page.evaluate(() => window.__oplot.sound.engine.started);
  await page.evaluate(() => window.__oplot.setSpeed(1));
  await page.waitForFunction((n) => window.__oplot.sound.engine.started >= n + 2, before, { timeout: 15_000 }).catch(() => {});
  const st = await status(page);
  const started = (await page.evaluate(() => window.__oplot.sound.engine.started)) - before;
  check(started >= 2, `the game makes and plays the throw and the burst itself, the list having no file for them: ${started} voices started`);
  check(st.bed.key === 'ambient.tar.burn' && st.bed.level > 0.9 && st.bed.sounding, `the bed of the tar at work sounds: ${JSON.stringify(st.bed)}`);
  // The enemy gone: the bed goes down and is put away.
  await page.evaluate(() => { const o = window.__oplot; o.state.units = o.state.units.filter((u) => u.side !== 'enemy'); });
  await page.waitForFunction(() => window.__oplot.sound.engine.status().bed.level === 0, null, { timeout: 5000 }).catch(() => {});
  bed = (await status(page)).bed;
  check(bed.level === 0, `with the enemy gone the bed is asked to be silent: ${JSON.stringify(bed)}`);
  await page.waitForFunction(() => !window.__oplot.sound.engine.status().bed.sounding, null, { timeout: 8000 }).catch(() => {});
  check(!(await status(page)).bed.sounding, 'and its loop is put away a moment later');
  await context.close();
}

/** The night twice as fast; the day never; and a question before a night is left. */
async function fast(browser, url) {
  console.log('\nthe night hurried');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page } = await soundPage(context, 'fast');
  await load(page, url);
  await page.click('[data-testid="land-greenford"] [data-testid="play"]');
  await page.waitForTimeout(400);
  const leaving = () => page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  check(!(await leaving()), 'by day the page may be left without a question');
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(100);
  check(!(await page.evaluate(() => window.__oplot.game.battle.fast)) && await page.locator('[data-testid="fast"]').count() === 0,
    'the day is not hurried, and has no button for it');
  await page.keyboard.down('Enter');
  await page.waitForTimeout(700);
  await page.keyboard.up('Enter');
  await page.waitForTimeout(400);
  check((await stateOf(page)).phase === 'night', 'the night has begun');
  check(await leaving(), 'in the night the page asks before it is left');
  // Steps of the battle made for a second and a half of frames, fed by hand: a busy machine draws
  // too few frames of its own for its clock to be a measure.
  const rate = () => page.evaluate(() => {
    const battle = window.__oplot.game.battle;
    const a = window.__oplot.state.tick;
    for (let i = 0; i < 90; i += 1) battle.play(1000 / 60);
    return (window.__oplot.state.tick - a) / 1.5;
  });
  const plain = await rate();
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(100);
  const on = await page.locator('[data-testid="fast"]').getAttribute('data-on');
  await page.screenshot({ path: `${SHOTS}/sound-02-night-fast.png` });
  const hurried = await rate();
  check(on === 'true' && hurried > plain * 1.6, `F hurries the night: ${plain.toFixed(0)} -> ${hurried.toFixed(0)} steps a second, and the button shows it`);
  await page.click('[data-testid="fast"]');
  await page.waitForTimeout(100);
  check(await page.locator('[data-testid="fast"]').getAttribute('data-on') === 'false', 'the button puts the night back to its pace');
  await page.keyboard.press('KeyF');
  await page.evaluate(() => window.__oplot.runUntil((st) => st.phase === 'day'));
  await page.waitForTimeout(300);
  check(!(await page.evaluate(() => window.__oplot.game.battle.fast)), 'the morning is at its own pace again');
  check(!(await leaving()), 'and the page may be left without a question');
  await context.close();
}

