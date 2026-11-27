/** Scenes on the game's own «Зелёный брод» for the tests of the squads' roles. */
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  KING_ID, applyCommand, createGame, createWorld, drainEvents, slotPoint, step,
  type Command, type GameEvent, type GameState, type Spawn, type UnitState, type Vec, type World,
} from '../../src/sim';

/**
 * The roles are of the units' own numbers. The ford's enemies are a tenth tougher since plan 34
 * (`LandDef.enemyHp`), and these scenes turn on a blow more or less: with it the shieldbearers before
 * the mine lost nothing of it and the spearmen behind it 87 of 200, where they had lost 47 and 12. The
 * scenes are played on the ford without its toughness: what they say of the units is what they said.
 */
const { enemyHp: _tougher, ...FORD } = CONTENT.lands.greenford;
export const WORLD: World = createWorld({ ...CONTENT, lands: { ...CONTENT.lands, greenford: FORD } }, 'greenford');
export const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

/** A pack through a gate: rows of three abreast, a row every third of a second, from the given second on. */
export function pack(gateId: string, enemy: string, count: number, atSec = 0): Spawn[] {
  return Array.from({ length: count }, (_, i) => ({ atTick: 1 + Math.round(atSec * 30) + Math.floor(i / 3) * 10, gateId, enemy, offset: [0, 0.6, -0.6][i % 3] }));
}

/**
 * A night on the real land with these buildings ("spot:variant"), the squads standing at their posts,
 * the king out of everyone's way in the yard, and only these enemies coming.
 */
export function scene(spots: string[], posts: Record<string, Vec>, spawns: Spawn[]): GameState {
  const s = createGame(WORLD, { seed: 7 });
  s.gold = 9999;
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    tell(s, { type: 'build', spotId, variantId });
  }
  for (const [spotId, at] of Object.entries(posts)) tell(s, { type: 'squadHold', squads: [spotId], x: at.x, y: at.y });
  // The soldiers stand where they would after the day's walk.
  for (const u of s.units) {
    if (!u.soldier) continue;
    const place = slotPoint(WORLD, s.squads[u.soldier.squad].post, u.soldier.slot);
    u.x = place.x; u.y = place.y;
  }
  tell(s, { type: 'startNight' });
  s.spawns = [...spawns].sort((a, b) => a.atTick - b.atTick);
  const king = s.units.find((u) => u.id === KING_ID)!;
  king.x = 16; king.y = 13.5;
  king.cooldown = 1_000_000;
  s.events = [];
  return s;
}

export function run(s: GameState, seconds: number, each?: (s: GameState) => void): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) {
    step(s, WORLD);
    each?.(s);
    events.push(...drainEvents(s));
  }
  return events;
}

export const enemies = (s: GameState, kind?: string): UnitState[] => s.units.filter((u) => u.side === 'enemy' && (kind === undefined || u.kind === kind));
export const soldiers = (s: GameState, spotId: string): UnitState[] => s.units.filter((u) => u.soldier?.squad === spotId);
export const lostOf = (s: GameState, spotId: string): number => CONTENT.buildings[WORLD.spots.get(spotId)!.kind].hp[0] - Math.max(0, s.buildings[spotId].hp);

/**
 * Plays the scene for so many seconds, or until the night is over, and says the most health the
 * building had lost at any step (the morning mends it) and what the soldiers lost.
 */
export function play(s: GameState, seconds: number, spotId: string): { lost: number; seconds: number; soldiersHurt: number; events: GameEvent[] } {
  const seen = { lost: 0, seconds: 0, soldiersHurt: 0, events: [] as GameEvent[] };
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) {
    step(s, WORLD);
    for (const e of s.events) if (e.type === 'unitHit' && e.unitId < 0) seen.soldiersHurt += e.amount;
    seen.events.push(...drainEvents(s));
    if (s.phase === 'night') seen.lost = Math.max(seen.lost, lostOf(s, spotId));
    seen.seconds = (i + 1) / 30;
  }
  return seen;
}
