/**
 * What a battle looked like, gathered on `PlayLimits.watch`: who killed the enemies, where the king
 * stood, what was built by a given day, what the modifiers paid. `playGame` knows nothing of it: a
 * collector reads the state and the step's events after every step and changes neither.
 */
import { KING_ID, centreOf, dist, footprintOf, kingOf, type GameState, type World } from '../sim';

export interface Behaviour {
  /** Enemies killed by the king's own blows and shots, and by his ability. */
  kingBlows: number;
  kingAbility: number;
  /** Enemies killed by soldiers, by buildings, and by modifiers (by the modifier's id). */
  bySoldiers: number;
  byBuildings: number;
  byMods: Record<string, number>;
  /** Times the king's ability was used. */
  abilities: number;
  /** Steps of the nights, those the king spent on the field, and the sum of his distances from the castle on them. */
  steps: number;
  kingSteps: number;
  kingDist: number;
  /** Steps on which the king stood beyond the castle's walls: farther from the castle than the nearest wall spot. */
  kingOutside: number;
  /** Gold given (or taken) by modifiers, by id. */
  goldByMod: Record<string, number>;
  /** Walls brought down. */
  wallsFell: number;
  /** Health the walls regained during the nights. */
  wallsMended: number;
  /** Levels owned as the night of `day` began, by variant (the castle under its kind). */
  built: Record<string, number>;
}

export interface Collector {
  watch: (state: GameState, world: World) => void;
  behaviour: Behaviour;
}

/** A collector for one battle; `day` is the night whose beginning is taken for «what was built by then». */
export function collector(day = 5): Collector {
  const b: Behaviour = {
    kingBlows: 0, kingAbility: 0, bySoldiers: 0, byBuildings: 0, byMods: {}, abilities: 0,
    steps: 0, kingSteps: 0, kingDist: 0, kingOutside: 0, goldByMod: {}, wallsFell: 0, wallsMended: 0, built: {},
  };
  let builtTaken = false;
  let wallHp: Record<string, number> = {};
  let ring = -1;
  const watch = (state: GameState, world: World): void => {
    for (const e of state.events) {
      if (e.type === 'unitDied' && e.unitId > 0) {
        const s = e.source;
        if (s.modId !== undefined) b.byMods[s.modId] = (b.byMods[s.modId] ?? 0) + 1;
        else if (s.unitId === KING_ID) { if (s.via === 'ability') b.kingAbility += 1; else b.kingBlows += 1; }
        else if (s.unitId !== undefined) b.bySoldiers += 1;
        else if (s.spotId !== undefined) b.byBuildings += 1;
      } else if (e.type === 'abilityUsed') b.abilities += 1;
      else if (e.type === 'income' && e.modId !== undefined) b.goldByMod[e.modId] = (b.goldByMod[e.modId] ?? 0) + e.amount;
      else if (e.type === 'buildingDestroyed' && state.buildings[e.spotId]?.kind === 'wall') b.wallsFell += 1;
    }
    if (state.phase !== 'night') { wallHp = {}; return; }
    if (!builtTaken && state.day === day) {
      builtTaken = true;
      for (const x of Object.values(state.buildings)) {
        const key = x.variantId ?? x.kind;
        b.built[key] = (b.built[key] ?? 0) + x.level;
      }
    }
    const castle = centreOf(world.land.castle);
    if (ring < 0) ring = Math.min(...world.land.spots.filter((s) => s.kind === 'wall').map((s) => dist(castle, centreOf(footprintOf(world, s.id)!))));
    b.steps += 1;
    const king = state.king.onField ? kingOf(state) : null;
    if (king) {
      const d = dist(castle, king);
      b.kingSteps += 1;
      b.kingDist += d;
      if (d > ring) b.kingOutside += 1;
    }
    for (const x of Object.values(state.buildings)) {
      if (x.kind !== 'wall') continue;
      const was = wallHp[x.spotId];
      if (was !== undefined && x.hp > was) b.wallsMended += x.hp - was;
      wallHp[x.spotId] = x.hp;
    }
  };
  return { watch, behaviour: b };
}

/** The means of many battles' behaviour: every number averaged, the maps key by key. */
export function meanBehaviour(all: readonly Behaviour[]): Behaviour {
  const n = Math.max(1, all.length);
  const num = (f: (b: Behaviour) => number): number => all.reduce((a, b) => a + f(b), 0) / n;
  const map = (f: (b: Behaviour) => Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const b of all) for (const [k, v] of Object.entries(f(b))) out[k] = (out[k] ?? 0) + v / n;
    return out;
  };
  return {
    kingBlows: num((b) => b.kingBlows), kingAbility: num((b) => b.kingAbility), bySoldiers: num((b) => b.bySoldiers), byBuildings: num((b) => b.byBuildings),
    byMods: map((b) => b.byMods), abilities: num((b) => b.abilities), steps: num((b) => b.steps), kingSteps: num((b) => b.kingSteps), kingDist: num((b) => b.kingDist),
    kingOutside: num((b) => b.kingOutside), goldByMod: map((b) => b.goldByMod), wallsFell: num((b) => b.wallsFell), wallsMended: num((b) => b.wallsMended), built: map((b) => b.built),
  };
}
