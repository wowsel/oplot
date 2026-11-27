import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, applyCommand, cellsOf, createGame, createWorld, footprintOf, isBlocked, kingOf, spawnEnemy, type ModDef,
} from '../../src/sim';
import { WORLD, king, order, withMods } from './helpers';

describe('the king', () => {
  it('stands at the starting point of the land when a battle begins, with the numbers of the design', () => {
    const s = createGame(WORLD, { seed: 1 });
    expect(s.units).toEqual([{
      id: KING_ID, kind: 'king', side: 'ally', x: 13, y: 9.5, hp: 200, maxHp: 200, speed: 3.4, damage: 14,
      cooldown: 0, attacking: false, effects: [], enemy: null, soldier: null,
    }]);
    expect(s.king).toEqual({ onField: true, moveX: 0, moveY: 0, faceX: 0, faceY: 1, abilityCooldown: 0, dash: null, respawnTicks: null, felledBy: null, fallsTonight: 0 });
    expect(s.nextUnitId).toBe(1);                         // the enemies are numbered from 1 as before
  });

  it('starts on open ground: not in rock or water, not on the castle, not on a building spot', () => {
    for (const land of Object.values(CONTENT.lands)) {
      const world = createWorld(CONTENT, land.id);
      const cx = Math.floor(land.kingStart.x), cy = Math.floor(land.kingStart.y);
      expect(isBlocked(world.grid, cx, cy), land.id).toBe(false);
      for (const id of [CASTLE_SPOT, ...land.spots.map((sp) => sp.id)]) {
        expect(cellsOf(footprintOf(world, id)!).some((c) => c.x === cx && c.y === cy), `${land.id}: ${id}`).toBe(false);
      }
    }
  });

  it('is no enemy: every enemy knows how to pick its targets, and the king cannot be sent through a gate', () => {
    for (const def of Object.values(CONTENT.units)) {
      expect(def.behaviour !== undefined, def.id).toBe(def.side === 'enemy');
    }
    const s = createGame(WORLD, { seed: 1 });
    expect(() => spawnEnemy(s, WORLD, 'king', 'west')).toThrow('cannot spawn king at west');
  });

  it('is within an enemy\'s reach only by a way shorter than one through a wall', () => {
    expect(CONTENT.combat.peoplePathMax).toBeLessThan(CONTENT.combat.wallPathCost);
    expect(CONTENT.combat.peoplePathMax).toBeGreaterThanOrEqual(CONTENT.combat.peopleLeash);
  });

  it('carries what modifiers make of him', () => {
    const mods: Record<string, ModDef> = {
      frail: { id: 'frail', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 0.75, only: { units: ['king'] } }] },
      hardened: { id: 'hardened', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 1.4, only: { side: 'enemy' } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['frail'], mutations: ['hardened'] } });
    expect(king(s)).toMatchObject({ hp: 150, maxHp: 150 });
  });

  it('is brought up to date with what was built by day when the night starts', () => {
    // A castle variant that makes the king tougher, as the Arsenal of a later stage will make him stronger.
    const castle = CONTENT.buildings.castle;
    const content = {
      ...CONTENT,
      buildings: {
        ...CONTENT.buildings,
        castle: {
          ...castle,
          variants: castle.variants.map((v) => v.id !== 'court' ? v : {
            ...v, mod: { id: 'variant.court', stats: [{ stat: 'unit.maxHp' as const, op: 'add' as const, value: 50, only: { units: ['king'] } }] },
          }),
        },
      },
    };
    const world = createWorld(content, 'greenford');
    const s = createGame(world, { seed: 1 });
    s.gold = 99;
    expect(king(s).maxHp).toBe(200);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
    order(s, { type: 'startNight' }, world);
    expect(king(s)).toMatchObject({ hp: 250, maxHp: 250 });
  });

  it('is absent from a game without a king, and nothing misses him', () => {
    const world = createWorld({ ...CONTENT, king: null }, 'greenford');
    const s = createGame(world, { seed: 1 });
    expect(s.units).toEqual([]);
    expect(kingOf(s)).toBeUndefined();
    expect(s.king.onField).toBe(false);
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    expect(s.units).toEqual([]);
  });
});
