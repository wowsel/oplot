// The browser check: the built game is served on this machine and played in Chromium.
// Fails on a page error, on console.error, and on any step that does not go as it should.
// `node e2e/run.mjs phone` runs one scenario; without a name, all of them.
//
// Several scenarios are played side by side: each in a process of its own with its own browser,
// all served by one server. As many at once as half the machine's cores — drawn in software, one
// browser keeps about two cores busy, and with more at once the checks that wait on the clock begin
// to fail while the whole run gets no shorter (measured on 8 cores: 4 at once 414 s, 6 at once 385 s
// with failures, one after another 673 s). E2E_WORKERS says otherwise; 1 plays them one after another in this process, as before). What a scenario writes is
// kept and printed whole, in the order the scenarios are listed. A scenario that measures how fast
// the game draws is played alone, after the others: drawn in software, the browsers share the cores.
import { spawn } from 'node:child_process';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { chromium } from 'playwright';
import { art } from './art.mjs';
import { ALONE as ALONE_NAMES, BY_NAME, DEFAULT } from './names.mjs';
import { battle, roles } from './battle.mjs';
import { desktop, hidpi, storage } from './desktop.mjs';
import { finish } from './finish.mjs';
import { gates } from './gates.mjs';
import { guide } from './guide.mjs';
import { help } from './help.mjs';
import { lands3, march } from './lands3.mjs';
import { loadout } from './loadout.mjs';
import { perks, perksmore, perkshots } from './perks.mjs';
import { replays } from './replays.mjs';
import { fullMutationsDesk, fullMutationsPhone, fullOrderDesk, fullOrderPhone, fullSerpentineDesk, fullSerpentinePhone, fullperksADesk, fullperksAPhone, fullperksBDesk, fullperksBPhone } from './fullperks.mjs';
import { second } from './second.mjs';
import { SHOTS, problems } from './lib.mjs';
import { mix } from './mix.mjs';
import { motion } from './motion.mjs';
import { music } from './music.mjs';
import { perf } from './perf.mjs';
import { phone } from './phone.mjs';
import { polish } from './polish.mjs';
import { serve } from './server.mjs';
import { sound } from './sound.mjs';
import { strikes } from './strikes.mjs';
import { order } from './order.mjs';
import { mutations, ruins } from './mutations.mjs';
import { english } from './english.mjs';
import { englishLessons, englishMore } from './englishmore.mjs';
import { ux } from './ux.mjs';
import { lessons } from './lessons.mjs';
import { flyers } from './flyers.mjs';
import { ceiling } from './ceiling.mjs';
import { firstload } from './firstload.mjs';
import { pace } from './pace.mjs';
import { phonehud } from './phonehud.mjs';
import { pick } from './pick.mjs';
import { notes } from './notes.mjs';
import { ladder } from './ladder.mjs';
import { crowd } from './crowd.mjs';
import { holding } from './holding.mjs';
import { chain } from './chain.mjs';
import { engine } from './engine.mjs';
import { statichost } from './static.mjs';
import { roads } from './roads.mjs';
import { fallen } from './fallen.mjs';
import { tar } from './tar.mjs';
import { berserkers } from './berserkers.mjs';

// A container has no video card: WebGL is drawn in software.
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const SCENARIOS = { art, desktop, hidpi, storage, phone, polish, sound, finish, guide, second, help, gates, music, loadout, perks, perksmore, perkshots, replays, ux, lessons, lands3, march, strikes, order, flyers, berserkers, mutations, ruins, pick, notes, ladder, crowd, english, englishmore: englishMore, englishlessons: englishLessons, firstload, pace, phonehud };
// Asked for by name only: they measure, they do not check.
const EXTRA = { holding, roads, fallen, tar, chain, engine, static: statichost, ceiling, perf, motion, mix, battle, roles, 'fullperks-a-desk': fullperksADesk, 'fullperks-a-phone': fullperksAPhone, 'fullperks-b-desk': fullperksBDesk, 'fullperks-b-phone': fullperksBPhone, 'full-serpentine-desk': fullSerpentineDesk, 'full-serpentine-phone': fullSerpentinePhone, 'full-order-desk': fullOrderDesk, 'full-order-phone': fullOrderPhone, 'full-mutations-desk': fullMutationsDesk, 'full-mutations-phone': fullMutationsPhone };
const asked = process.argv.slice(2).filter((a) => Object.hasOwn(SCENARIOS, a) || Object.hasOwn(EXTRA, a));
const names = asked.length > 0 ? asked : Object.keys(SCENARIOS);
/**
 * Played with nothing beside them: the measurements of the frame rate. (The check of the picture made
 * lighter by itself is not among them: it asks for the lighter picture only where the frames are slow,
 * so it holds on a busy machine and on a quiet one.)
 */
const ALONE = new Set(ALONE_NAMES);
// The list kept for the dealer of shards must be this one.
if (Object.keys(SCENARIOS).join() !== DEFAULT.join() || Object.keys(EXTRA).join() !== BY_NAME.join()) throw new Error('e2e/names.mjs does not name the scenarios of e2e/run.mjs');
/** Set by the dealer of shards: after each scenario a line says how long it took and what it found. */
const REPORT = process.env.E2E_REPORT === '1';
export const SCENARIO_MARK = '@@scenario ';
/** Set for a process that plays one scenario for the one that started it: where the game is served. */
const served = process.env.E2E_URL || null;
const MARK = '\n@@problems ';

/** Plays the scenarios one after another in this process, in one browser. */
async function play(list, url) {
  const browser = await chromium.launch({ args: GL });
  // A service worker would answer from its own store and past the routes the checks set up: it is
  // kept out, except where a check asks for it by name (the one that plays without a network).
  const newContext = browser.newContext.bind(browser);
  browser.newContext = (opts = {}) => newContext({ serviceWorkers: 'block', locale: 'ru-RU', ...opts });
  try {
    for (const name of list) {
      const before = problems.length;
      const began = Date.now();
      // E2E_TIMES=1: every line a scenario writes says how far into the scenario it was written — to see where its time goes.
      const plain = console.log;
      if (process.env.E2E_TIMES === '1') console.log = (...a) => plain(`[${((Date.now() - began) / 1000).toFixed(1).padStart(6)}]`, ...a);
      try {
        await (SCENARIOS[name] ?? EXTRA[name])(browser, url);
      } catch (e) {
        problems.push(`${name}: the check stopped: ${e.stack ?? e}`);
      }
      console.log = plain;
      if (REPORT) console.log(`${SCENARIO_MARK}${JSON.stringify({ name, sec: (Date.now() - began) / 1000, problems: problems.slice(before) })}`);
    }
  } finally {
    await browser.close();
  }
}

/** Plays one scenario in a process of its own; resolves with all it wrote and the problems it found. */
function playApart(name, url) {
  return new Promise((done) => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [new URL(import.meta.url).pathname, name], { env: { ...process.env, E2E_URL: url }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      const at = out.lastIndexOf(MARK);
      let found = null;
      if (at >= 0) {
        try {
          found = JSON.parse(out.slice(at + MARK.length));
        } catch { /* the process died in the middle of saying it */ }
      }
      // A process that ended without saying what it found has failed, whatever it wrote before.
      if (found === null) found = [`${name}: the process of the check ended with code ${code} and no report`];
      done({ name, text: at >= 0 ? out.slice(0, at) : out, problems: found, sec: (Date.now() - t0) / 1000 });
    });
  });
}

if (served) {
  // One scenario, for the process that started this one: it cleaned the screenshots and it serves the game.
  await play(names, served);
  process.stdout.write(`${MARK}${JSON.stringify(problems)}`);
  process.exit(0);
}

await mkdir(SHOTS, { recursive: true });
// The screenshots of the scenarios about to run are taken anew.
// (Several containers clean at once: a file another has just removed is no fault.)
for (const file of await readdir(SHOTS)) if (names.some((n) => file.startsWith(`${n}-`))) await rm(`${SHOTS}/${file}`, { force: true });

const wanted = Number.parseInt(process.env.E2E_WORKERS ?? '', 10);
const workers = Math.max(1, Math.min(names.length, Number.isFinite(wanted) && wanted > 0 ? wanted : Math.floor(availableParallelism() / 2)));
const { url, close } = await serve('dist');
const t0 = Date.now();
try {
  if (workers === 1 || names.length === 1) await play(names, url);
  else {
    const together = names.filter((n) => !ALONE.has(n));
    const alone = names.filter((n) => ALONE.has(n));
    console.log(`\n${names.length} scenarios, ${Math.min(workers, together.length)} at a time${alone.length > 0 ? `; ${alone.join(', ')} alone, after the others` : ''}`);
    const results = new Map();
    // Printed in the order of the list, each as soon as it and all before it are done.
    let printed = 0;
    const print = () => {
      while (printed < names.length && results.has(names[printed])) {
        const r = results.get(names[printed]);
        process.stdout.write(`${r.text.replace(/\s+$/, '')}\n  [${r.name}: ${r.sec.toFixed(0)} s]\n`);
        problems.push(...r.problems);
        printed += 1;
      }
    };
    // The longest first: the last to end is then not one that began late.
    const LONG = ['second', 'guide', 'phone', 'desktop', 'polish', 'gates', 'finish', 'art', 'loadout', 'perks', 'perksmore', 'perkshots'];
    const queue = [...together].sort((a, b) => (LONG.indexOf(a) < 0 ? 99 : LONG.indexOf(a)) - (LONG.indexOf(b) < 0 ? 99 : LONG.indexOf(b)));
    const worker = async () => {
      for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
        results.set(name, await playApart(name, url));
        print();
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, together.length) }, worker));
    for (const name of alone) {
      results.set(name, await playApart(name, url));
      print();
    }
  }
} finally {
  await close();
}
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(0)} s)`);

if (problems.length > 0) {
  console.log(`\nFAILED:\n${problems.map((p) => ` - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('\nThe browser check passed.');
