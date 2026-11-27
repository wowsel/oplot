/** Buildings that shoot: towers, and the castle of a Citadel. */
import { buildingsInOrder, isStanding, shotOf } from './buildings';
import { activeMods, type ActiveMod } from './mods/active';
import { alightOf, burstAt, launch } from './projectiles';
import { addEffect, tar } from './effects';
import { buildingAttack, buildingAura } from './rules';
import { fitsPrefer } from './defs';
import { emit, type BuildingState, type GameState, type UnitState } from './state';
import { ticks } from './time';
import { nearestEnemies } from './units';
import { centreOf, footprintOf, type World } from './world';

/**
 * Every standing building that can shoot and has reloaded shoots at the enemies within its range
 * that are nearest to the castle. One whose shot has a splash (a catapult) aims for the most instead —
 * the owner, 2026-10-09: «камнемёты всегда должны выбирать в приоритет цель под смолой, желательно по
 * зоне поражения (кол-ву мобов которые загорятся)»: with stones of fire and somebody tarred within its
 * range, at the one whose burst would set the most alight, the spread counted; otherwise at the one
 * with the most enemies within the burst; of equals, the one nearest to the castle. The stone follows
 * the one it was aimed at, as every shot does: nothing is led. The
 * range is measured from the building's walls, the way the enemies measure theirs to it; the shots
 * fly from its middle.
 */
export function shoot(state: GameState, world: World, mods: readonly ActiveMod[] = activeMods(state, world)): void {
  for (const b of buildingsInOrder(state, world)) {
    if (!isStanding(b)) continue;
    const attack = buildingAttack(state, world, b, mods);
    if (!attack) continue;
    const wait = Math.max(0, (state.reload[b.spotId] ?? 0) - 1);
    state.reload[b.spotId] = wait;
    if (wait > 0) continue;
    const walls = footprintOf(world, b.spotId)!;
    const from = centreOf(walls);
    const rules = attack.prefer;
    const liked = rules === undefined ? undefined : (u: UnitState): boolean => fitsPrefer(rules, world.content.units[u.kind]);
    const seek = { range: attack.range, minRange: attack.minRange, air: attack.ground ? 'skip' : 'first', by: 'castle', ...(liked ? { prefer: liked } : {}) } as const;
    const burst = attack.splash !== undefined && attack.splash > 0 && (attack.targets ?? 1) === 1;
    const targets = burst ? fullest(state, world, b, attack.splash!, attack.ground === true, nearestEnemies(state, world, walls, { ...seek, count: Infinity })) : nearestEnemies(state, world, walls, { ...seek, count: attack.targets });
    for (const target of targets) {
      const shot = launch(state, world, { ...attack, source: { spotId: b.spotId, via: 'attack' }, from }, target);
      // The air is full: the building keeps what it has not shot.
      if (!shot) break;
      emit(state, { type: 'buildingShot', spotId: b.spotId, projectileId: shot.id, targetId: target.id });
      state.reload[b.spotId] = ticks(attack.intervalSec);
    }
  }
}

/** Of those a building with a splash can aim at, in their order, the one its stone would do the most with (see `shoot`). */
function fullest(state: GameState, world: World, b: BuildingState, splash: number, ground: boolean, among: readonly UnitState[]): UnitState[] {
  if (among.length <= 1) return [...among];
  const ignite = shotOf(world, b)?.ignite;
  const fire = ignite !== undefined && ignite.dps[b.level - 1] > 0 && among.some((u) => u.effects.some((e) => e.kind === 'tarred'));
  let best = among[0], most = -1;
  for (const u of among) {
    const hit = burstAt(state, world, u, splash, ground);
    const n = fire ? alightOf(state, hit, ignite.spread).length : hit.length;
    if (n > most) { best = u; most = n; }
  }
  return [best];
}

/**
 * Every standing building with an aura slows and sets alight the enemies within it — from its walls to
 * the enemy's edge, as a tower measures its range. What is put on an enemy on this step acts from the
 * next; it is renewed while the enemy stays, and wears off by itself once it has left.
 */
export function auras(state: GameState, world: World, mods: readonly ActiveMod[] = activeMods(state, world)): void {
  for (const b of buildingsInOrder(state, world)) {
    if (!isStanding(b)) continue;
    const aura = buildingAura(state, world, b, mods);
    if (!aura) continue;
    const walls = footprintOf(world, b.spotId)!;
    // The nearest to the castle first: where the burning has a limit, it is theirs.
    const most = aura.burnAtMost ?? Infinity;
    let alight = 0;
    for (const u of nearestEnemies(state, world, walls, { range: aura.radius, count: Infinity, by: 'castle' })) {
      if (aura.slowMul < 1 && aura.slowSpares?.includes(u.kind) !== true) addEffect(u, { kind: 'slow', ticksLeft: aura.lingerTicks, mul: aura.slowMul });
      if (aura.tarTicks !== undefined) tar(u, aura.tarTicks, aura.exposePct ?? 0);
      if (aura.dps > 0 && alight < most) {
        addEffect(u, { kind: 'burn', ticksLeft: aura.lingerTicks, dps: aura.dps, damageType: aura.damageType, source: { spotId: b.spotId, via: 'effect' } });
        alight += 1;
      }
    }
  }
}
