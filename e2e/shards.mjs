// The browser check, dealt out to several containers at once. Runs on the machine itself (not in a
// container): it starts the containers, each without a network, with its own server of the built
// game and its own browser, and each plays its share of the scenarios one after another.
//
//   E2E_SHARDS  how many containers at once (default 4; 1: one container that plays them as before)
//   E2E_CPUS    the cores the containers are kept on (default: any core; e.g. 0-3 keeps them on four)
//   E2E_RECORD  1: after a run of all scenarios without a failure, write their times to e2e/durations.json
//
// The shares are made even by how long each scenario took when last measured (e2e/durations.json).
// A scenario that fails is played once more, alone, when the others are done: a check that waits on
// the clock may fail on a busy machine. Passed then, it is listed as «passed on retry»; failed again,
// it is a failure.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ALONE, BY_NAME, DEFAULT } from './names.mjs';

const IMAGE = 'mcr.microsoft.com/playwright:v1.63.0-noble';
const MARK = '@@scenario ';
const LOGS = 'e2e/logs';
const known = new Set([...DEFAULT, ...BY_NAME]);
const asked = process.argv.slice(2).filter((a) => known.has(a));
const names = asked.length > 0 ? asked : DEFAULT;
const wanted = Number.parseInt(process.env.E2E_SHARDS ?? '', 10);
const cpus = process.env.E2E_CPUS ?? '';
// A measurement of the frame rate wants the machine to itself: it is never dealt out.
const count = names.some((n) => ALONE.includes(n)) ? 1 : Math.max(1, Math.min(names.length, Number.isFinite(wanted) && wanted > 0 ? wanted : 4));

const running = new Set();
const stopAll = () => { for (const name of running) spawn('docker', ['kill', name], { stdio: 'ignore' }); };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
process.on('SIGTERM', () => { stopAll(); process.exit(143); });

/** The command line of one container. Rootless Docker cannot pin a container to cores, so the check pins itself inside it. */
function dockerArgs(tag, list, env) {
  const user = process.env.E2E_AS_USER === '1' ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];
  const inside = cpus ? ['taskset', '-c', cpus, 'node', 'e2e/run.mjs', ...list] : ['node', 'e2e/run.mjs', ...list];
  return ['run', '--rm', '--name', tag, '--network', 'none', '--shm-size=2g', ...user, '-e', 'HOME=/tmp',
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), '-v', `${process.cwd()}:/work`, '-w', '/work', IMAGE, ...inside];
}

if (count === 1) {
  // One container, as before there were shards: the scenarios side by side inside it, on any core.
  const child = spawn('docker', ['run', '--rm', '--network', 'none', '--shm-size=2g',
    ...(process.env.E2E_AS_USER === '1' ? ['--user', `${process.getuid()}:${process.getgid()}`] : []),
    '-e', 'HOME=/tmp', '-e', `E2E_WORKERS=${process.env.E2E_WORKERS ?? ''}`, '-v', `${process.cwd()}:/work`, '-w', '/work', IMAGE, 'node', 'e2e/run.mjs', ...asked], { stdio: 'inherit' });
  child.on('close', (code) => process.exit(code ?? 1));
} else {
  await main();
}

/** Plays `list` in a container of its own; resolves with what each scenario found and everything written. */
function container(tag, list, file) {
  return new Promise((done) => {
    const t0 = Date.now();
    running.add(tag);
    // One scenario after another in one browser: the shards are what runs side by side.
    const child = spawn('docker', dockerArgs(tag, list, { E2E_WORKERS: '1', E2E_REPORT: '1', E2E_TIMES: process.env.E2E_TIMES ?? '' }), { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      running.delete(tag);
      const results = new Map();
      const text = out.split('\n').filter((line) => {
        if (!line.startsWith(MARK)) return true;
        try {
          const r = JSON.parse(line.slice(MARK.length));
          results.set(r.name, r);
        } catch { /* a line cut short: the scenario counts as not reported */ }
        return false;
      }).join('\n');
      // A scenario the container never reported on has failed, whatever was written before.
      for (const name of list) if (!results.has(name)) results.set(name, { name, sec: 0, problems: [`${name}: the container ended (code ${code}) without a report on it`] });
      writeFileSync(file, text);
      done({ list, results, text, sec: (Date.now() - t0) / 1000 });
    });
  });
}

async function main() {
  const t0 = Date.now();
  mkdirSync(LOGS, { recursive: true });
  let times = {};
  try {
    times = JSON.parse(readFileSync('e2e/durations.json', 'utf8'));
  } catch { /* no measurements: every scenario weighs the same */ }
  const known = Object.values(times);
  const usual = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 100;
  const weight = (n) => (typeof times[n] === 'number' ? times[n] : usual);
  // The longest first, each to the share that is lightest so far.
  const shards = Array.from({ length: count }, () => ({ list: [], sum: 0 }));
  for (const name of [...names].sort((a, b) => weight(b) - weight(a))) {
    const least = shards.reduce((a, b) => (b.sum < a.sum ? b : a));
    least.list.push(name);
    least.sum += weight(name);
  }
  console.log(`\n${names.length} scenarios in ${count} containers${cpus ? `, on cores ${cpus}` : ''}:`);
  shards.forEach((s, i) => console.log(`  shard ${i + 1} (about ${Math.round(s.sum)} s when last measured): ${s.list.join(', ')}`));

  const stamp = process.pid;
  const done = await Promise.all(shards.map(async (s, i) => {
    const r = await container(`oplot-e2e-${stamp}-${i + 1}`, s.list, `${LOGS}/shard-${i + 1}.log`);
    console.log(`\n──────── shard ${i + 1}: ${s.list.join(', ')} (${r.sec.toFixed(0)} s) ────────`);
    console.log(r.text.replace(/\s+$/, ''));
    return r;
  }));
  const first = new Map(done.flatMap((r) => [...r.results]));
  const failed = names.filter((n) => first.get(n).problems.length > 0);

  // Each failure once more, alone: nothing else of the check is running now.
  const retried = new Map();
  for (const name of failed) {
    console.log(`\n──────── ${name} failed; once more, alone ────────`);
    const r = await container(`oplot-e2e-${stamp}-retry-${name}`, [name], `${LOGS}/retry-${name}.log`);
    console.log(r.text.replace(/\s+$/, ''));
    retried.set(name, r.results.get(name));
  }

  const total = (Date.now() - t0) / 1000;
  console.log(`\n(${total.toFixed(0)} s; by scenario: ${names.map((n) => `${n} ${first.get(n).sec.toFixed(0)}`).join(', ')}; logs in ${LOGS}/)`);
  const onRetry = failed.filter((n) => retried.get(n).problems.length === 0);
  const still = failed.filter((n) => retried.get(n).problems.length > 0);
  if (onRetry.length > 0) {
    console.log('\nPASSED ON RETRY (failed beside the others, passed alone):');
    for (const n of onRetry) console.log(` - ${n}; the first time:\n${first.get(n).problems.map((p) => `     ${p.split('\n')[0]}`).join('\n')}`);
  }
  if (process.env.E2E_RECORD === '1' && asked.length === 0 && failed.length === 0) {
    writeFileSync('e2e/durations.json', `${JSON.stringify(Object.fromEntries(names.map((n) => [n, Math.round(first.get(n).sec)])), null, 2)}\n`);
    console.log('\nThe times are written to e2e/durations.json.');
  }
  if (still.length > 0) {
    console.log('\nFAILED (twice: beside the others and alone):');
    for (const n of still) {
      console.log(` - ${n}   — again alone: sh e2e/docker.sh ${n}`);
      for (const p of retried.get(n).problems) console.log(`     ${p}`);
    }
    process.exit(1);
  }
  console.log('\nThe browser check passed.');
}
