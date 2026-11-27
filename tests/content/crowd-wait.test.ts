/**
 * From the owner's game (Greenford, the tenth night, the east road, 40-68 s): a chief, a ram and six
 * more stood for twenty-eight seconds by an order's house that five others were striking, with the
 * wall of the pass two steps on and nobody at it. A crowd waiting its turn at a building beside the
 * road waits a few seconds and no longer: then it leaves the building to those who are at it and goes on.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, drainEvents, spawnEnemy, step, type Command, type Content, type GameState, type UnitState } from '../../src/sim';

const NO_KING: Content = { ...CONTENT, king: null };
const WORLD = createWorld(NO_KING, 'greenford');
const WALL = WORLD.lanes.get('east')!.def.wallSpotId!;

function night(): GameState {
  const s = createGame(WORLD, { seed: 3 });
  s.gold = 9999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
  tell({ type: 'build', spotId: 'T4', variantId: 'catapult' });
  tell({ type: 'build', spotId: WALL, variantId: 'wall' });
  tell({ type: 'startNight' });
  s.spawns = [];
  // The house by the road and the wall outlast the test, and the house hurts nobody.
  for (const id of ['T4', WALL]) s.buildings[id].hp = 1_000_000;
  s.reload.T4 = 1_000_000;
  return s;
}

describe('a crowd at a building beside the road', () => {
  it('does not stand and wait: those with no place at it go on to the wall after a few seconds', () => {
    const s = night();
    const pack: UnitState[] = [];
    for (let i = 0; i < 12; i += 1) { const u = spawnEnemy(s, WORLD, i % 4 === 0 ? 'armored' : 'marauder', 'east'); u.hp = u.maxHp = 100000; pack.push(u); }
    // How long anybody stood, not striking, with the house for its target.
    const waiting = new Map<number, number>();
    let longest = 0;
    const struck = { house: new Set<number>(), wall: new Set<number>() };
    for (let i = 0; i < 60 * 30; i += 1) {
      step(s, WORLD);
      for (const e of drainEvents(s)) if (e.type === 'unitAttacked') (e.spotId === 'T4' ? struck.house : e.spotId === WALL ? struck.wall : new Set()).add(e.unitId);
      for (const u of pack) {
        if (u.enemy!.targetSpot !== 'T4' || u.attacking) { waiting.delete(u.id); continue; }
        waiting.set(u.id, (waiting.get(u.id) ?? 0) + 1);
        longest = Math.max(longest, waiting.get(u.id)! / 30);
      }
    }
    // The house is struck by those who found a place at it, and they stay at it; the rest are at the
    // wall — striking it, or behind those who do: there the crowd is the fight, and it waits.
    expect(struck.house.size).toBeGreaterThanOrEqual(3);
    expect(struck.wall.size).toBeGreaterThanOrEqual(4);
    for (const u of pack) expect(u.enemy!.targetSpot, `#${u.id}`).toBe(struck.house.has(u.id) ? 'T4' : WALL);
    expect(pack.filter((u) => u.enemy!.targetSpot === 'T4').every((u) => u.attacking)).toBe(true);
    // To walk up, to find no place, to wait the four seconds out.
    expect(longest).toBeLessThan(8);
    expect(longest).toBeGreaterThan(CONTENT.combat.crowdWaitSec! - 1);
  });
});
