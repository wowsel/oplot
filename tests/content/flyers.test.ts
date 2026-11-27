/** Plan 29: «Нетопырь» in the game's own content — its numbers, its nights on the ford, and who of the game's own can hit it. */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import {
  KING_ID, applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step,
  type Command, type GameEvent, type GameState, type UnitState,
} from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
function night(built: string[], perks: string[] = []): GameState {
  const s = createGame(WORLD, { seed: 5, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  for (const entry of built) {
    const [spotId, variantId] = entry.split(':');
    tell(s, { type: 'build', spotId, variantId });
  }
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.events = [];
  const king = s.units.find((u) => u.id === KING_ID)!;
  king.x = 16; king.y = 14.5;
  return s;
}
function put(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp, speed: 0 });
  // One that flies hangs where it is put.
  if (kind === 'bat') u.effects.push({ kind: 'stun', ticksLeft: 1_000_000 });
  return u;
}
function run(s: GameState, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) { step(s, WORLD); events.push(...drainEvents(s)); }
  return events;
}
const hits = (events: GameEvent[], u: UnitState) => events.filter((e) => e.type === 'unitHit' && e.unitId === u.id) as Extract<GameEvent, { type: 'unitHit' }>[];

describe('«Нетопырь»', () => {
  it('is an enemy that flies, in light armour, with a raid of twenty seconds, its texts, and no trait', () => {
    expect(CONTENT.units.bat).toMatchObject({ side: 'enemy', behaviour: 'flyer', armor: 'light', raid: { biteSec: 20, overWalls: 1 }, attack: { damageType: 'normal' } });
    expect(CONTENT.units.bat.traits).toBeUndefined();
    expect(CONTENT.units.bat.raid!.maxSec).toBeLessThan(CONTENT.combat.maxNightSec);
    expect(STR['unit.bat']).toBe('Нетопырь');
    expect(STR['unit.bat.desc']).toMatch(/только стрелы/);
    // Every unit that flies has a raid, and nobody else.
    for (const u of Object.values(CONTENT.units)) expect(u.raid !== undefined, u.id).toBe(u.behaviour === 'flyer');
    expect(CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!.attack!.ground).toBe(true);
    expect(CONTENT.buildings.tower.variants.find((v) => v.id === 'arrowtower')!.attack!.ground).toBeUndefined();
  });

  it('comes on the ford from the fifth night, on any night by one gate, over the battle by both farm sides; and on the pass from the seventh', () => {
    const gatesOf = (landId: string): string[][] => CONTENT.lands[landId].nights.map((n) => [...new Set(n.filter((w) => w.units.some((u) => u.enemy === 'bat')).map((w) => w.gateId))]);
    const ford = gatesOf('greenford');
    expect(ford.map((g) => g.length)).toEqual([0, 0, 0, 0, 1, 0, 1, 0, 1, 1]);
    expect(new Set(ford.flat())).toEqual(new Set(['west', 'east']));
    // The pass: the river way every night from the seventh, a smaller pack by the east field on the eighth and the ninth.
    expect(gatesOf('stonepass').map((g) => [...g].sort())).toEqual([[], [], [], [], [], [], ['west'], ['east', 'west'], ['east', 'west'], ['west']]);
    // The serpentine (plan 33): from the fifth night, three to six a night, by one gate and then by both —
    // straight to the castle, over no road: what the arrow towers by the castle are for.
    expect(gatesOf('serpentine').map((g) => [...g].sort())).toEqual([[], [], [], [], ['southeast'], ['northwest'], ['southeast'], ['northwest', 'southeast'], ['northwest', 'southeast'], ['northwest', 'southeast']]);
    const bats = CONTENT.lands.serpentine.nights.map((n) => n.reduce((sum, w) => sum + w.units.filter((u) => u.enemy === 'bat').reduce((a, u) => a + u.count, 0), 0));
    expect(bats).toEqual([0, 0, 0, 0, 3, 4, 4, 6, 6, 6]);
    for (const lane of CONTENT.lands.serpentine.lanes) expect(lane.flight, lane.gateId).toBeDefined();
    for (const landId of Object.keys(CONTENT.lands)) if (!['greenford', 'stonepass', 'serpentine'].includes(landId)) expect(gatesOf(landId).flat(), landId).toEqual([]);
  });

  it('is not leapt at by the infiltrators, nor poisoned', () => {
    const s = night(['BA2:infiltrators'], ['army']);
    const post = s.squads.BA2.post;
    const bat = put(s, 'bat', post.x + 2, post.y);
    const events = run(s, 7);
    expect(events.filter((e) => e.type === 'unitLeapt')).toEqual([]);
    expect(hits(events, bat)).toEqual([]);
    expect(bat.effects.some((e) => e.kind === 'poison')).toBe(false);
  });

  it('is neither slowed nor set alight by a tar tower', () => {
    const s = night(['T3:tartower'], ['fortifications']);
    const bat = put(s, 'bat', 6.5, 10.5), m = put(s, 'marauder', 7.6, 11.5);
    const events = run(s, 3);
    expect(bat.effects.map((e) => e.kind)).toEqual(['stun']);
    expect(hits(events, bat)).toEqual([]);
    expect(m.effects.map((e) => e.kind).sort()).toEqual(['burn', 'slow']);
  });

  it('is hit by a mage\'s charge and by its splash, and never made a sheep: the charged bolt is kept for another', () => {
    const s = night(['T3:mages'], ['order']);
    const [mage] = soldiersOf(s, 'T3');
    const bat = put(s, 'bat', mage.x, mage.y - 2), beside = put(s, 'bat', mage.x + 0.6, mage.y - 2);
    const events = run(s, 12);
    // Every mage aims at the one nearest to the castle, and they are two that hang side by side: all the bolts are on that one.
    expect(hits(events, bat)).toEqual([]);
    expect(hits(events, beside).length).toBeGreaterThan(7);
    expect(events.filter((e) => e.type === 'unitSheeped')).toEqual([]);
    expect(soldiersOf(s, 'T3').every((u) => u.soldier!.shots === CONTENT.units.mage.attack.sheep!.every - 1)).toBe(true);
  });

  it('is shot by the king\'s bow before anybody on the ground, and taken by his volley', () => {
    const s = night([], ['royalBow']);
    const king = s.units.find((u) => u.id === KING_ID)!;
    const m = put(s, 'marauder', king.x, king.y - 2), bat = put(s, 'bat', king.x, king.y - 3);
    const shots = run(s, 2).filter((e) => e.type === 'unitShot' && e.unitId === KING_ID) as Extract<GameEvent, { type: 'unitShot' }>[];
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((e) => e.targetId === bat.id)).toBe(true);
    s.king.abilityCooldown = 0;
    tell(s, { type: 'ability' });
    const volley = run(s, 0.2);
    expect(hits(volley, bat).some((h) => h.source.via === 'ability')).toBe(true);
    expect(hits(volley, m).some((h) => h.source.via === 'ability')).toBe(true);
  });

  it('is shot by the Citadel', () => {
    const s = createGame(WORLD, { seed: 5 });
    s.gold = 9999;
    tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'citadel' });
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    const m = put(s, 'marauder', 13.5, 9.5), bat = put(s, 'bat', 12.5, 9.5);
    const shots = run(s, 2).filter((e) => e.type === 'buildingShot') as Extract<GameEvent, { type: 'buildingShot' }>[];
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((e) => e.targetId === bat.id)).toBe(true);
    expect(m.hp).toBe(m.maxHp);
  });

  it('in a pack of five takes no more than sixty off a mine of the first level that bowmen of the first level stand by', () => {
    const s = night(['R1:goldmine', 'BA2:bowmen', 'W1:wall']);
    // The bowmen are by the mine (5, 8), south of it, on the road's side.
    tell(s, { type: 'squadHold', squads: ['BA2'], x: 6.5, y: 10.5 });
    for (const [i, u] of soldiersOf(s, 'BA2').entries()) { u.x = 6.2 + (i % 2) * 0.7; u.y = 10.2 + Math.floor(i / 2) * 0.7; }
    s.spawns = [];
    for (let i = 0; i < 5; i += 1) spawnEnemy(s, WORLD, 'bat', 'west', [0, 0.5, -0.5, 0.25, -0.25][i]);
    const mine = s.buildings.R1.hp;
    let left = mine;
    const events: GameEvent[] = [];
    for (let i = 0; i < 60 * 30 && s.phase === 'night'; i += 1) { step(s, WORLD); events.push(...drainEvents(s)); if (s.phase === 'night') left = s.buildings.R1.hp; }
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'bat')).toHaveLength(5);
    expect(mine - left).toBeLessThanOrEqual(60);
    expect(mine - left).toBeGreaterThan(0);
  });
});
