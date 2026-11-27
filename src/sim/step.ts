import { CASTLE_SPOT } from './defs';
import { applyEffects, bless, smoulder } from './effects';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { kingFate, kingStrikes, moveKing } from './king';
import { activeMods } from './mods/active';
import { announceDeaths, runStep } from './mods/events';
import { tickTimers } from './mods/timers';
import { freeAllies, separate, walk } from './movement';
import { endNight, tickDay } from './night';
import { keepUp } from './orders';
import { fly } from './projectiles';
import { soldierStrikes, soldierWish } from './soldiers';
import type { GameState, UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { mopUp } from './mopup';
import { restOfFallen } from './pins';
import { auras, shoot } from './towers';
import { depart, removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day the king and the soldiers walk and a limited day counts down. By
 * night the systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes,
 * shots, the fallen, the king's fall and return, and the check for the end of the night.
 */
const NOBODY: readonly UnitState[] = [];

export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
    const frame = frameOf(state, world);
    freeAllies(state, world, frame);
    const wishes = state.units.map((u) => soldierWish(state, world, frame, NOBODY, u));
    walk(world, frame, state.units, wishes);
    moveKing(state, world, frame);
    separate(state, world, frame, wishes);
    keepUp(state, world);
    tickDay(state, world);
    return;
  }
  if (state.phase !== 'night') return;
  state.tick += 1;
  // The modifiers in force, once for the whole step: everything below asks this list.
  const mods = activeMods(state, world);

  tickTimers(state, world, mods);
  runStep(state, world, mods);

  while (state.spawns.length > 0 && state.spawns[0].atTick <= state.tick) {
    const s = state.spawns.shift()!;
    spawnEnemy(state, world, s.enemy, s.gateId, s.offset ?? 0, mods);
  }
  earlyCall(state, world);

  // Buildings only fall during the strikes, so the ground is the same for everyone until then.
  // `decide`, `noteProgress` and `strike` act on enemies only; other units pass through untouched.
  const frame = frameOf(state, world);
  const people = state.units.filter((u) => u.side === 'ally' && u.hp > 0);
  const enemies = state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  // Before anybody chooses: a squad sent after the night's last enemy has its post there on this very step.
  mopUp(state, world, enemies);
  const wishes = state.units.map((u) => (u.soldier ? soldierWish(state, world, frame, enemies, u) : decide(state, world, frame, people, u)));
  walk(world, frame, state.units, wishes);
  moveKing(state, world, frame);
  applyEffects(state, world, frame);
  separate(state, world, frame, wishes);
  for (const u of state.units) noteProgress(world, u);
  // The posts of the squads that follow the king go where he has got to.
  keepUp(state, world);

  // Who is blessed is known before anybody strikes.
  bless(state, world);
  kingStrikes(state, world, mods);
  for (const u of state.units) soldierStrikes(state, world, u, mods);
  for (const u of state.units) strike(state, world, u, mods);
  shoot(state, world, mods);
  auras(state, world, mods);
  fly(state, world, mods);
  smoulder(state, world, mods);

  // The fallen of the step are told to the modifiers at one place, before they leave the field.
  announceDeaths(state, world, mods);
  restOfFallen(state, world);
  removeDead(state);
  // Those that fly and have had their raid are gone too: not fallen, simply gone.
  depart(state);
  kingFate(state, world);

  if (state.buildings[CASTLE_SPOT].hp <= 0 || (state.spawns.length === 0 && state.units.every((u) => u.side !== 'enemy'))) {
    endNight(state, world);
  }
}

/**
 * The early call: the field is clear of the enemy and the next of them is still far off, so the rest
 * of the night comes sooner by as much as brings the next one to `earlyCallSec` from now. The order
 * and the gaps between those still to come stay as the schedule has them.
 */
function earlyCall(state: GameState, world: World): void {
  const lead = world.content.combat.earlyCallSec;
  if (lead === undefined || lead === null || state.spawns.length === 0) return;
  const shift = state.spawns[0].atTick - state.tick - Math.round(lead * TICKS_PER_SECOND);
  if (shift <= 0 || state.units.some((u) => u.side === 'enemy')) return;
  for (const s of state.spawns) s.atTick -= shift;
  state.pulledTicks = (state.pulledTicks ?? 0) + shift;
}
