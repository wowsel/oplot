/**
 * The careless hand: battles played by commands drawn at random — the right ones and the wrong ones, by
 * day and by night — with a legal loadout drawn at random too: perks, and up to three of the mutations
 * the land offers (plan 26). The bots of the sweep only do what a
 * player who knows the game does; this one does what a hand on the screen may do.
 *
 *   RUN=fuzz npm run balance                 200 battles on each land (all three; LAND=a,b picks)
 *   RUN=fuzz SHARD=3/8 OUT=fuzz ...          one part of eight, written to balance/.out/fuzz/3-of-8.json
 *   SEEDS=1:200                              the seeds (these by default)
 *   TRACE=1                                  a night past four minutes tells what stands on the field
 *
 * Watched: an exception; a refused command that changed the state; gold below zero or not a number;
 * health or a place that is not a number; a night longer than fifteen minutes; a save by day that is
 * refused — every third day the battle goes on from its own save; a soldier not at its post a minute
 * after the squads are called home; a king not back two minutes after his fall; a battle that plays
 * differently the second time; a finished battle that a command or a step still changes. On a land of
 * the march also: an enemy rescued from being stuck, a blow at anything but the castle, a fall of the king.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { blockOf, seedsOf, shardOf } from '../src/balance';
import { CONTENT } from '../src/content';
import {
  TICKS_PER_SECOND, allowedVariants, applyCommand, createGame, createWorld, digestOf, flag, fromSave, offeredMutations, step, toSave,
  type Command, type GameState, type PerkGroup, type World,
} from '../src/sim';

const NIGHT_SEC = 900;

/** A small generator of its own: the battle's must not be touched. */
function dice(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Line { land: string; seed: number; perks: string; mutations: string; phase: string; day: number; commands: number; refused: number; loads: number; longest: number; faults: string[] }

function play(world: World, land: string, seed: number): { line: Line; digest: string } {
  const roll = dice(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)];
  const perks: string[] = [];
  for (const g of ['economy', 'king', 'army', 'fort'] as PerkGroup[]) {
    const of = Object.values(CONTENT.mods).filter((m) => m.kind === 'perk' && m.group === g).map((m) => m.id);
    if (roll() < 0.75) perks.push(pick(of));
  }
  const order = Object.keys(CONTENT.mods);
  perks.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  // Half the battles with mutations: one, two or three of those the land offers, in the order of the data.
  const offered = offeredMutations(CONTENT, land);
  const mutations: string[] = [];
  if (roll() < 0.5) {
    const n = Math.min(offered.length, CONTENT.economy.loadoutLimits?.mutations ?? 0, 1 + Math.floor(roll() * 3));
    while (mutations.length < n) { const id = pick(offered); if (!mutations.includes(id)) mutations.push(id); }
    mutations.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  const line: Line = { land, seed, perks: perks.join('+') || '-', mutations: mutations.join('+') || '-', phase: '', day: 0, commands: 0, refused: 0, loads: 0, longest: 0, faults: [] };
  const fault = (text: string): void => { if (line.faults.length < 6 && !line.faults.includes(text)) line.faults.push(text); };
  let state: GameState = createGame(world, { seed, loadout: { perks, mutations } });
  const phase = (): string => state.phase;

  const spots = world.land.spots;
  const everyVariant = Object.values(CONTENT.buildings).flatMap((b) => b.variants.map((v) => v.id));
  const point = (): { x: number; y: number } => ({ x: roll() * (world.land.width + 4) - 2, y: roll() * (world.land.height + 4) - 2 });
  const squads = (): string[] => {
    const all = [...spots.filter((s) => s.kind === 'archers' || s.kind === 'infantry').map((s) => s.id), 'nothing-of-the-kind'];
    return all.filter(() => roll() < 0.5);
  };
  const command = (): Command => {
    const r = roll();
    const spot = pick(spots);
    if (r < 0.3) {
      // Mostly a variant the spot may have; now and then any variant of the game, or none of it.
      const fit = allowedVariants(state, world, spot.kind);
      const v = roll() < 0.85 && fit.length > 0 ? pick(fit).id : roll() < 0.9 ? pick(everyVariant) : 'nothing-of-the-kind';
      return { type: 'build', spotId: roll() < 0.97 ? spot.id : 'nowhere', variantId: v };
    }
    if (r < 0.55) {
      const id = roll() < 0.3 ? 'castle' : spot.id;
      const castle = allowedVariants(state, world, 'castle');
      return roll() < 0.5 && castle.length > 0 ? { type: 'upgrade', spotId: id, variantId: pick(castle).id } : { type: 'upgrade', spotId: id };
    }
    if (r < 0.65) return { type: 'repair', spotId: spot.id };
    if (r < 0.75) return { type: 'squadHold', squads: squads(), ...point() };
    if (r < 0.82) return { type: 'squadFollow', squads: squads() };
    if (r < 0.87) return { type: 'squadHome', squads: squads() };
    if (r < 0.93) return { type: 'ability' };
    const a = roll() * Math.PI * 2, len = roll() < 0.9 ? roll() : 3;
    return { type: 'move', x: Math.cos(a) * len, y: Math.sin(a) * len };
  };
  /** A refused command must leave the state as it was. */
  const tell = (cmd: Command, check: boolean): void => {
    const before = check ? digestOf(state) : '';
    const events = state.events.length;
    const r = applyCommand(state, world, cmd);
    line.commands += 1;
    if (r.ok) return;
    line.refused += 1;
    if (check && (digestOf(state) !== before || state.events.length !== events)) fault(`a refused ${cmd.type} (${r.reason}) changed the state on day ${state.day}`);
  };
  const look = (): void => {
    if (!Number.isFinite(state.gold) || state.gold < 0) fault(`gold ${state.gold} on day ${state.day}`);
    for (const u of state.units) {
      if (!Number.isFinite(u.hp) || !Number.isFinite(u.x) || !Number.isFinite(u.y) || !Number.isFinite(u.maxHp) || u.maxHp <= 0) fault(`unit ${u.kind}: hp ${u.hp}/${u.maxHp} at ${u.x},${u.y} on day ${state.day}`);
      else if (u.hp > u.maxHp + 1e-6) fault(`unit ${u.kind}: hp ${u.hp} above ${u.maxHp} on day ${state.day}`);
    }
    for (const b of Object.values(state.buildings)) if (!Number.isFinite(b.hp) || b.hp < 0) fault(`building ${b.spotId}: hp ${b.hp} on day ${state.day}`);
    // On a land of the march nobody is ever stuck, and nothing but the castle is struck (plan 25).
    if (world.land.march) {
      for (const e of state.events) {
        if (e.type === 'unitUnstuck') fault(`an enemy was rescued from being stuck on night ${state.day} at ${e.x.toFixed(1)}, ${e.y.toFixed(1)}`);
        if (e.type === 'unitAttacked' && e.spotId !== 'castle') fault(`an enemy struck ${e.spotId} on night ${state.day}`);
        if (e.type === 'buildingDestroyed' && e.spotId !== 'castle') fault(`${e.spotId} was destroyed on night ${state.day}`);
        if (e.type === 'kingFell') fault(`the king fell on night ${state.day}`);
      }
    }
    state.events.length = 0;
  };

  try {
    while (phase() === 'day') {
      // A day: a handful of commands, a walk, and now and then the battle goes on from its own save.
      // First the gold is spent as it comes — a repair, an upgrade, a building, on the spots in a random order —
      // so that the battles last: a hand that only fumbles is beaten on the third night.
      for (const spot of [...spots, { id: 'castle', kind: 'castle' as const }].map((s) => ({ s, k: roll() })).sort((a, b) => a.k - b.k).map((x) => x.s)) {
        const b = state.buildings[spot.id];
        const fit = allowedVariants(state, world, spot.kind);
        if (!b) tell({ type: 'build', spotId: spot.id, variantId: pick(fit).id }, true);
        else if (b.ruined) tell({ type: 'repair', spotId: spot.id }, true);
        else if (spot.kind === 'castle' && b.level === 1) tell({ type: 'upgrade', spotId: spot.id, variantId: pick(fit).id }, true);
        else tell({ type: 'upgrade', spotId: spot.id }, true);
      }
      const n = 3 + Math.floor(roll() * 25);
      for (let i = 0; i < n; i += 1) {
        tell(command(), true);
        const walk = Math.floor(roll() * 20);
        for (let k = 0; k < walk && phase() === 'day'; k += 1) { step(state, world); look(); }
      }
      // Every other day the squads are called home and given a minute: each soldier must get to its post.
      if (state.day % 2 === 0 && Object.keys(state.squads).length > 0) {
        tell({ type: 'squadHome', squads: Object.keys(state.squads) }, false);
        tell({ type: 'move', x: 0, y: 0 }, false);
        for (let k = 0; k < 60 * TICKS_PER_SECOND && phase() === 'day'; k += 1) { step(state, world); look(); }
        for (const u of state.units) {
          const post = u.soldier ? state.squads[u.soldier.squad]?.post : undefined;
          if (u.soldier && (!post || Math.hypot(u.x - post.x, u.y - post.y) > 2)) fault(`a ${u.kind} of ${u.soldier.squad} is not home a minute after the call on day ${state.day}: at ${u.x.toFixed(1)}, ${u.y.toFixed(1)}, post ${post ? `${post.x}, ${post.y}` : 'none'}`);
        }
      }
      // By day the king is on the field, whatever befell him at night.
      if (!state.king.onField || !state.units.some((u) => u.kind === 'king' && u.hp > 0)) fault(`no king on the field on day ${state.day}`);
      if (state.day % 3 === 0 || roll() < 0.15) {
        const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state, world))), world.content);
        if (!loaded) fault(`save of day ${state.day} is refused`);
        else { state = loaded; line.loads += 1; }
      }
      tell({ type: 'startNight' }, false);
      let ticks = 0, away = 0;
      while (phase() === 'night' && ticks < NIGHT_SEC * TICKS_PER_SECOND) {
        // A hand at night: a command or two a second, the building ones among them — they must be refused.
        if (roll() < 2 / TICKS_PER_SECOND) tell(command(), roll() < 0.1);
        step(state, world);
        look();
        ticks += 1;
        // A fallen king comes back: he is not away for more than two minutes on end — unless a mutation keeps him away till the morning.
        away = state.king.onField || flag(state, world, 'kingStaysFallen') ? 0 : away + 1;
        if (away > 120 * TICKS_PER_SECOND) fault(`the king has been away for two minutes on night ${state.day}`);
        // TRACE=1: what stands on the field of a night that drags on, once a minute.
        if (process.env.TRACE === '1' && ticks >= 240 * TICKS_PER_SECOND && ticks % (60 * TICKS_PER_SECOND) === 0) {
          const show = (side: boolean): string => state.units.filter((u) => (u.side === 'enemy') === side).map((u) => `${u.kind}@${u.x.toFixed(1)},${u.y.toFixed(1)} hp ${u.hp.toFixed(0)}/${u.maxHp}`).join(' | ');
          console.log(`TRACE ${land} seed ${seed} night ${state.day} at ${ticks / TICKS_PER_SECOND} s; to come ${state.spawns.length}; squads ${JSON.stringify(state.squads)}\n  enemies: ${show(true)}\n  own: ${show(false)}\n  ${state.units.filter((u) => u.side === 'enemy').slice(0, 2).map((u) => JSON.stringify(u)).join(' ')}\n  standing: ${Object.values(state.buildings).filter((b) => !b.ruined).map((b) => `${b.spotId}:${b.variantId}:${b.level}:${Math.round(b.hp)}`).join(' ')}`);
        }
      }
      line.longest = Math.max(line.longest, ticks / TICKS_PER_SECOND);
      if (phase() === 'night') { fault(`night ${state.day} is not over in ${NIGHT_SEC} s`); break; }
    }
    // A battle that is over stays as it is.
    if (phase() === 'won' || phase() === 'lost') {
      const end = digestOf(state);
      for (let i = 0; i < 20; i += 1) tell(command(), false);
      tell({ type: 'startNight' }, false);
      if (digestOf(state) !== end) fault(`a command changed a battle that is ${phase()}`);
    }
  } catch (e) {
    fault(`exception on day ${state.day} (${phase()}): ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`);
  }
  line.phase = phase();
  line.day = state.day;
  return { line, digest: digestOf(state) };
}

it('plays with a careless hand', () => {
  const shard = process.env.SHARD ? shardOf(process.env.SHARD) : undefined;
  const seeds = seedsOf(blockOf(process.env.SEEDS ?? '1:200')).filter((_, i) => !shard || i % shard.n === shard.k);
  const lines: Line[] = [];
  for (const land of (process.env.LAND ?? Object.keys(CONTENT.lands).join(',')).split(',')) {
    const world = createWorld(CONTENT, land);
    for (const seed of seeds) {
      const one = play(world, land, seed);
      // Every tenth battle twice: the careless hand is a hand all the same, and the battle is its seed's.
      if (seed % 10 === 0 && play(world, land, seed).digest !== one.digest) one.line.faults.push('the same seed played differently the second time');
      lines.push(one.line);
    }
  }
  const dir = `balance/.out/${process.env.OUT ?? 'fuzz'}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${shard ? `${shard.k}-of-${shard.n}` : 'all'}.json`, JSON.stringify(lines));
  const bad = lines.filter((l) => l.faults.length > 0);
  const days = lines.reduce((a, l) => a + l.day, 0) / Math.max(1, lines.length);
  console.log(`FUZZ ${lines.length} battles; with a fault ${bad.length}; won ${lines.filter((l) => l.phase === 'won').length}; mean day ${days.toFixed(1)}; commands ${lines.reduce((a, l) => a + l.commands, 0)}, refused ${lines.reduce((a, l) => a + l.refused, 0)}; loads ${lines.reduce((a, l) => a + l.loads, 0)}; longest night ${Math.max(0, ...lines.map((l) => l.longest)).toFixed(0)} s`);
  for (const l of bad.slice(0, 40)) console.log(`FUZZ! ${l.land} seed ${l.seed} ${l.perks} [${l.mutations}]: ${l.faults.join('; ')}`);
}, 14_400_000);
