/** Plan 14: with «Последний рубеж» in the loadout the list of modifiers is still built once a step, however many fight. */
import { describe, expect, it } from 'vitest';
import { PERKS } from '../../src/content/perks';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, applyCommand, createGame, createWorld, kingOf, spawnEnemy, step, type ModDef } from '../../src/sim';

function listsPerStep(enemies: number): number {
  let reads = 0;
  const mods = new Proxy<Record<string, ModDef>>({ ...PERKS }, { get: (target, key, receiver) => { if (key === 'lastStand') reads += 1; return Reflect.get(target, key, receiver) as unknown; } });
  const world = createWorld({ ...CONTENT, mods }, 'greenford');
  const s = createGame(world, { seed: 3, loadout: { perks: ['lastStand'], mutations: [] } });
  s.gold = 999;
  for (const cmd of [{ type: 'build', spotId: 'BI1', variantId: 'spearmen' }, { type: 'build', spotId: 'T2', variantId: 'arrowtower' }, { type: 'startNight' }] as const) {
    expect(applyCommand(s, world, cmd)).toEqual({ ok: true });
  }
  s.spawns = [];
  // The castle is below half: the perk's dear question is asked for every blow struck near it.
  s.buildings[CASTLE_SPOT].hp = 100;
  const king = kingOf(s)!;
  for (let i = 0; i < enemies; i += 1) {
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.x = king.x - 2 + (i % 10) * 0.4; u.y = king.y + 0.5 + Math.floor(i / 10) * 0.4;
    u.maxHp = 100000; u.hp = 100000;
    // They are here for the king, not for the castle.
    u.damage = 0.001;
  }
  for (let i = 0; i < 30; i += 1) step(s, world);
  reads = 0;
  for (let i = 0; i < 30; i += 1) step(s, world);
  expect(s.phase).toBe('night');
  return reads / 30;
}

describe('«Последний рубеж» in the loadout', () => {
  it('costs one list a step with five enemies and with fifty', () => {
    expect(listsPerStep(5)).toBe(1);
    expect(listsPerStep(50)).toBe(1);
  });
});
