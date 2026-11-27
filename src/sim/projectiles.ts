/**
 * Shots in the air. A shot is a thing of its own on the field: it flies after the enemy it was aimed
 * at and lands where that enemy is, or was last seen.
 */
import { buildingAt, shotOf } from './buildings';
import type { DamageType, DrawDef, Vec } from './defs';
import { addEffect, sheepify } from './effects';
import { dist } from './geometry';
import type { ActiveMod } from './mods/active';
import { emit, type DamageSource, type GameState, type ProjectileState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { airborne, damageUnit, unitById } from './units';
import type { World } from './world';

/** What is needed to loose a shot: who shoots and from where, and what the shot does. `speed` is in cells per second. */
export interface Shot {
  source: DamageSource;
  from: Vec;
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit; without it, the target alone. */
  splash?: number;
  /** The shot turns those it hurts on the shooter. */
  draws?: DrawDef;
  /** The shot turns the one it was aimed at into a sheep: for so many steps, at this share of its speed. */
  sheep?: { ticks: number; mul: number };
  /** What the shot looks like, for the view. */
  look?: string;
}

/** Looses a shot at an enemy. Returns null, and looses nothing, when the air is full. */
export function launch(state: GameState, world: World, shot: Shot, target: UnitState): ProjectileState | null {
  if (state.projectiles.length >= world.content.combat.maxProjectiles) return null;
  const p: ProjectileState = {
    id: state.nextProjectileId, source: shot.source, x: shot.from.x, y: shot.from.y, targetId: target.id, toX: target.x, toY: target.y,
    speed: shot.speed / TICKS_PER_SECOND, damage: shot.damage, damageType: shot.damageType, splash: shot.splash ?? 0,
  };
  if (shot.draws) p.draws = shot.draws;
  if (shot.sheep) p.sheep = shot.sheep;
  if (shot.look !== undefined) p.look = shot.look;
  state.nextProjectileId += 1;
  state.projectiles.push(p);
  return p;
}

/** Moves every shot by one step. A shot that reaches the place it flies to lands there. */
export function fly(state: GameState, world: World, mods?: readonly ActiveMod[]): void {
  if (state.projectiles.length === 0) return;
  // The list is built anew: whatever a landing looses in its turn is kept, and flies from the next step.
  const flying = state.projectiles;
  state.projectiles = [];
  for (const p of flying) {
    const target = unitById(state, p.targetId);
    if (target && target.hp > 0) { p.toX = target.x; p.toY = target.y; }
    const dx = p.toX - p.x, dy = p.toY - p.y;
    const d = Math.hypot(dx, dy);
    if (d > p.speed) {
      p.x += (dx / d) * p.speed;
      p.y += (dy / d) * p.speed;
      state.projectiles.push(p);
      continue;
    }
    p.x = p.toX;
    p.y = p.toY;
    land(state, world, p, mods);
  }
}

/** The enemies a shot with a splash hits where it comes down: every living one whose middle is within the splash; one along the ground spares what flies. */
export function burstAt(state: GameState, world: World, at: Vec, splash: number, ground: boolean): UnitState[] {
  return state.units.filter((u) => u.side === 'enemy' && u.hp > 0 && dist(at, u) <= splash && !(ground && airborne(world, u)));
}

const isTarred = (u: UnitState): boolean => u.hp > 0 && u.effects.some((e) => e.kind === 'tarred');

/** Whom a stone of fire sets alight: the tarred among those it hit and, with a spread, the tarred within it of one alight, and on. */
export function alightOf(state: GameState, hit: readonly UnitState[], spread: number | undefined): UnitState[] {
  const alight = hit.filter(isTarred);
  if (spread !== undefined && alight.length > 0) {
    const rest = state.units.filter((u) => u.side === 'enemy' && isTarred(u) && !alight.includes(u));
    for (let i = 0; i < alight.length; i += 1) {
      for (let j = rest.length - 1; j >= 0; j -= 1) {
        if (dist(alight[i], rest[j]) <= spread) alight.push(...rest.splice(j, 1));
      }
    }
  }
  return alight;
}

/**
 * A shot comes down: it hits the enemy it was aimed at, if that one is still there, or, with a
 * splash, every enemy whose middle is within the splash of the place. The player's own units are
 * never hurt.
 */
function land(state: GameState, world: World, p: ProjectileState, mods?: readonly ActiveMod[]): void {
  // A building's shot along the ground (a stone) spares what flies. Asked of the building's variant
  // and not kept on the shot: a shot in the air is part of the state, and a battle without anything
  // that flies is, step for step, the battle it was.
  const b = p.splash > 0 && p.source.spotId !== undefined ? buildingAt(state, p.source.spotId) : undefined;
  const ground = b !== undefined && shotOf(world, b)?.ground === true;
  const hit = p.splash > 0
    ? burstAt(state, world, p, p.splash, ground)
    : state.units.filter((u) => u.id === p.targetId && u.side === 'enemy' && u.hp > 0);
  emit(state, { type: 'projectileLanded', projectileId: p.id, x: p.x, y: p.y, hitIds: hit.map((u) => u.id) });
  for (const u of hit) {
    const taken = damageUnit(state, world, u.id, p.damage, p.damageType, p.source, mods);
    // A shot that draws turns the one it hurt, if that one is of the kind it draws, on the shooter.
    const behaviour = world.content.units[u.kind].behaviour;
    if (p.draws && taken > 0 && u.hp > 0 && u.enemy && p.source.unitId !== undefined && behaviour !== undefined && p.draws.behaviours.includes(behaviour)) {
      u.enemy.drawn = { by: p.source.unitId, leash: p.draws.leash };
    }
  }
  // Stones of fire: the tarred among those hit catch fire, and with a spread the tarred near them, and on.
  // Asked of the building, as `ground` is: the shot in the air carries nothing of it.
  const from = p.source.spotId === undefined ? undefined : b ?? buildingAt(state, p.source.spotId);
  const ignite = from === undefined ? undefined : shotOf(world, from)?.ignite;
  const dps = ignite === undefined ? 0 : ignite.dps[from!.level - 1];
  if (ignite !== undefined && dps > 0) {
    const alight = alightOf(state, hit, ignite.spread);
    const effect = { kind: 'burn' as const, ticksLeft: Math.max(1, Math.round(ignite.sec * TICKS_PER_SECOND)), dps, damageType: ignite.damageType, source: { spotId: from!.spotId, via: 'effect' as const } };
    for (const u of alight) addEffect(u, effect);
  }
  // The one aimed at alone is turned, and only if the shot found it alive: those beside it are just hurt.
  if (p.sheep) {
    const aimed = hit.find((u) => u.id === p.targetId);
    if (aimed) sheepify(state, world, aimed, p.sheep.ticks, p.sheep.mul);
  }
}
