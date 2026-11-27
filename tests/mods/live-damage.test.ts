/** Plan 14, part A: `liveDamage` — what a modifier makes of one blow where the two stand. Cut from the banner and the last stand. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  KING_ID, activeMods, applyCommand, blowDamage, createGame, createWorld, dist, drainEvents, kingOf, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type ModDef, type UnitState,
} from '../../src/sim';

const MODS: Record<string, ModDef> = {
  double: { id: 'double', kind: 'perk', liveDamage: (_ctx, _a, _t, damage) => damage * 2 },
  plusThree: { id: 'plusThree', kind: 'perk', liveDamage: (_ctx, _a, _t, damage) => damage + 3 },
  nan: { id: 'nan', kind: 'perk', liveDamage: () => NaN },
  endless: { id: 'endless', kind: 'perk', liveDamage: () => Infinity },
  negative: { id: 'negative', kind: 'perk', liveDamage: () => -1 },
  nothing: { id: 'nothing', kind: 'perk', liveDamage: () => 0 },
  // Soldiers within four cells of the king strike a quarter harder.
  banner: {
    id: 'banner', kind: 'perk',
    liveDamage({ state }, attacker, _target, damage) {
      if (!attacker.soldier) return damage;
      const king = state.king.onField ? state.units.find((u) => u.id === KING_ID) : undefined;
      return king && dist(king, attacker) <= 4 ? damage * 1.25 : damage;
    },
  },
};
const TEST: Content = { ...CONTENT, mods: MODS };
const WORLD = createWorld(TEST, 'greenford');
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

function night(perks: string[], build: [string, string][] = []): GameState {
  const s = createGame(WORLD, { seed: 5, loadout: { perks, mutations: [] } });
  s.gold = 999;
  for (const [spotId, variantId] of build) tell(s, { type: 'build', spotId, variantId });
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}

function foe(s: GameState, x: number, y: number): UnitState {
  const u = spawnEnemy(s, WORLD, 'marauder', 'west');
  u.x = x; u.y = y; u.hp = 100000; u.maxHp = 100000;
  return u;
}

type Hit = Extract<GameEvent, { type: 'unitHit' }>;
/** The first hit of the wanted sort in a scene, played with the perks and without. */
function firstHit(perks: string[], build: [string, string][], scene: (s: GameState) => void, wanted: (hit: Hit, s: GameState) => boolean): number {
  const s = night(perks, build);
  scene(s);
  drainEvents(s);
  for (let i = 0; i < 150; i += 1) {
    step(s, WORLD);
    const hit = drainEvents(s).find((e): e is Hit => e.type === 'unitHit' && wanted(e, s));
    if (hit) return hit.amount;
  }
  throw new Error('no such hit in five seconds');
}
const ratio = (build: [string, string][], scene: (s: GameState) => void, wanted: (hit: Hit, s: GameState) => boolean): number =>
  firstHit(['double'], build, scene, wanted) / firstHit([], build, scene, wanted);

const besideSoldier = (s: GameState): void => { const m = s.units.find((u) => u.soldier)!; foe(s, m.x + 0.6, m.y); };
const besideKing = (s: GameState): void => { const k = kingOf(s)!; foe(s, k.x + 1, k.y); };

describe('liveDamage', () => {
  it('has its say in the blow and the shot of a soldier, the blow of the king and every hit of his rush', () => {
    expect(ratio([['BI1', 'spearmen']], besideSoldier, (h) => (h.source.unitId ?? 0) < 0 && h.source.via === 'attack')).toBe(2);
    expect(ratio([['BA1', 'bowmen']], (s) => { const m = s.units.find((u) => u.soldier)!; foe(s, m.x + 3, m.y); }, (h) => (h.source.unitId ?? 0) < 0)).toBe(2);
    expect(ratio([], besideKing, (h) => h.source.unitId === KING_ID && h.source.via === 'attack')).toBe(2);
    const rush = (s: GameState): void => { s.king.faceX = 1; s.king.faceY = 0; const k = kingOf(s)!; foe(s, k.x + 3.5, k.y); tell(s, { type: 'ability' }); };
    expect(ratio([], rush, (h) => h.source.via === 'ability')).toBe(2);
  });

  it('has no say in the blow of an enemy nor in the shot of a building', () => {
    expect(ratio([], besideKing, (h) => h.unitId === KING_ID)).toBe(1);
    expect(ratio([['T2', 'arrowtower']], (s) => { foe(s, 9.5, 12.5); }, (h) => h.source.spotId === 'T2')).toBe(1);
  });

  it('is a chain: each modifier is given what the one before it made of the blow, in the order of the list', () => {
    const s = night(['plusThree', 'double'], [['BI1', 'spearmen']]);
    const soldier = s.units.find((u) => u.soldier)!, target = foe(s, soldier.x + 0.6, soldier.y);
    const attack = CONTENT.units.spearman.attack;
    // The order of the game's data: double, then plusThree.
    expect(s.loadout.perks).toEqual(['double', 'plusThree']);
    expect(blowDamage(s, WORLD, soldier, attack, target)).toBe(soldier.damage * 2 + 3);
    expect(blowDamage(s, WORLD, soldier, attack, target, activeMods(s, WORLD))).toBe(soldier.damage * 2 + 3);
  });

  it('drops an answer that is not a number, is endless or is below zero; nought is an answer', () => {
    const blow = (perks: string[]): number => {
      const s = night(perks, [['BI1', 'spearmen']]);
      const soldier = s.units.find((u) => u.soldier)!;
      return blowDamage(s, WORLD, soldier, CONTENT.units.spearman.attack, foe(s, soldier.x + 0.6, soldier.y)) / soldier.damage;
    };
    expect(blow([])).toBe(1);
    expect(blow(['nan'])).toBe(1);
    expect(blow(['endless'])).toBe(1);
    expect(blow(['negative'])).toBe(1);
    expect(blow(['double', 'nan'])).toBe(2);
    expect(blow(['nothing'])).toBe(0);
  });

  it('may depend on where the attacker stands: the banner reaches a soldier 3.9 cells from the king and not one 4.1 away, nor anyone while the king is down', () => {
    const s = night(['banner'], [['BI1', 'spearmen']]);
    const king = kingOf(s)!, soldier = s.units.find((u) => u.soldier)!;
    const attack = CONTENT.units.spearman.attack;
    const target = foe(s, 1, 1);
    const at = (d: number): number => { soldier.x = king.x - d; soldier.y = king.y; return blowDamage(s, WORLD, soldier, attack, target) / soldier.damage; };
    expect(at(3.9)).toBe(1.25);
    expect(at(4.1)).toBe(1);
    // The king's own blow is not a soldier's.
    expect(blowDamage(s, WORLD, king, CONTENT.units.king.attack, target)).toBe(king.damage);
    s.units = s.units.filter((u) => u.id !== KING_ID);
    s.king.onField = false;
    expect(at(1)).toBe(1);
  });
});
