/** Plan 29: the flight of one that flies — along its lane, over a low wall, stopped by a high one — and its raid, which always ends. */
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, spawnEnemy, type GameState, type UnitState } from '../../src/sim';
import { WITH_BATS, WORLD, night, of, post, run, squad, tell } from './helpers';

// The west lane runs along y = 7.5 from x = 0.5 to the castle at x = 11.5; its wall W1 stands at x = 7,
// the mine R1 at (2, 6) is north of the road outside the wall, the mills are in the yard, out of a
// hound's sense of this road's first cells.
const pack = (s: GameState, n: number): UnitState[] => Array.from({ length: n }, (_, i) => {
  const u = spawnEnemy(s, WORLD, 'bat', 'west', [0, 0.5, -0.5, 0.25, -0.25][i % 5]);
  u.x -= i * 0.01;
  return u;
});
const hp = (s: GameState, spotId: string): number => s.buildings[spotId].hp;

describe('the flight', () => {
  it('goes along the road over rock, soldiers and a wall of the first level, and ends over the castle', () => {
    const s = night(['W1:wall', 'BI1:spearmen']);
    const [bat] = pack(s, 1);
    const wall = hp(s, 'W1');
    const seen: number[] = [];
    for (let i = 0; i < 8; i += 1) { run(s, 1); seen.push(bat.x); }
    // 2.6 cells a second, never held: past the wall (x = 7) within three seconds, and no step back.
    expect(seen[2]).toBeGreaterThan(7.5);
    expect(seen.every((x, i) => i === 0 || x >= seen[i - 1] - 1e-9)).toBe(true);
    expect(Math.abs(bat.y - 7.5)).toBeLessThan(1.2);
    expect(hp(s, 'W1')).toBe(wall);
    expect(bat.enemy).toMatchObject({ targetSpot: CASTLE_SPOT, targetUnit: null });
    expect(bat.attacking).toBe(true);
  });

  it('is stopped by a standing wall of the second level, which it bites; a wall of the third too; a fallen one stops nothing', () => {
    for (const level of [2, 3]) {
      const s = night([`W1:wall:${level}`]);
      const [bat] = pack(s, 1);
      const wall = hp(s, 'W1'), castle = hp(s, CASTLE_SPOT);
      const events = run(s, 10);
      expect(bat.enemy!.targetSpot, `level ${level}`).toBe('W1');
      expect(bat.x).toBeLessThan(8);
      expect(of(events, 'unitAttacked').every((e) => e.spotId === 'W1')).toBe(true);
      // 4 a bite, halved by stone: 2 a second.
      expect(wall - hp(s, 'W1')).toBeGreaterThanOrEqual(12);
      expect(wall - hp(s, 'W1')).toBeLessThanOrEqual(18);
      expect(hp(s, CASTLE_SPOT)).toBe(castle);
      // The wall down, it flies on to the castle.
      s.buildings.W1.hp = 0;
      run(s, 4);
      expect(bat.enemy!.targetSpot).toBe(CASTLE_SPOT);
    }
  });

  it('bites the mine by the road when it comes level with it, hovering over its middle, and flies on when the mine is down', () => {
    const s = night(['R1:goldmine', 'W1:wall']);
    const [bat] = pack(s, 1);
    const mine = hp(s, 'R1');
    run(s, 4);
    expect(bat.enemy!.targetSpot).toBe('R1');
    expect(Math.hypot(bat.x - 2.5, bat.y - 6.5)).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(hp(s, 'R1')).toBeLessThan(mine);
    s.buildings.R1.hp = 0;
    run(s, 6);
    expect(bat.enemy!.targetSpot).toBe(CASTLE_SPOT);
    expect(bat.x).toBeGreaterThan(10);
  });

  it('looks at nobody: neither the king beside it nor a soldier draws it, and nobody of the player\'s is hurt', () => {
    const s = night(['R1:goldmine', 'BI1:shieldbearers']);
    tell(s, { type: 'squadHold', squads: ['BI1'], x: 2.5, y: 7.5 });
    const king = s.units.find((u) => u.kind === 'king')!;
    king.x = 3.5; king.y = 7.5;
    const bats = pack(s, 5);
    const events = run(s, 8);
    expect(bats.every((b) => b.enemy!.targetUnit === null && b.enemy!.targetSpot === 'R1')).toBe(true);
    expect(of(events, 'unitHit').filter((e) => e.unitId <= 0)).toEqual([]);
    expect(of(events, 'unitStruck')).toEqual([]);
  });
});

describe('the raid', () => {
  it('is twenty seconds of biting in all, then the bat leaves: not killed, no death, at most forty off a building from each', () => {
    const s = night(['R1:goldmine:3']);
    const [bat] = pack(s, 1);
    const mine = hp(s, 'R1');
    const events = run(s, 30);
    expect(of(events, 'unitLeft')).toEqual([{ type: 'unitLeft', unitId: bat.id, kind: 'bat', x: expect.any(Number), y: expect.any(Number) }]);
    expect(of(events, 'unitDied')).toEqual([]);
    expect(s.units.some((u) => u.id === bat.id)).toBe(false);
    expect(mine - hp(s, 'R1')).toBeGreaterThanOrEqual(36);
    expect(mine - hp(s, 'R1')).toBeLessThanOrEqual(40);
  });

  it('counts the biting across what it bites: a mine and then the castle are one raid', () => {
    const s = night(['R1:goldmine']);
    const [bat] = pack(s, 1);
    run(s, 11);                                   // about ten seconds over the mine
    const bitten = bat.enemy!.raid!.bitten;
    expect(bitten).toBeGreaterThan(8 * 30);
    s.buildings.R1.hp = 0;
    const events = run(s, 20);
    expect(of(events, 'unitLeft')).toHaveLength(1);
    expect(of(events, 'unitAttacked').some((e) => e.spotId === CASTLE_SPOT)).toBe(true);
  });

  it('always ends the night: a pack with nobody to shoot it bites its fill and is gone, and the night is over', () => {
    const s = night(['R1:goldmine:3', 'W1:wall:2', 'BI1:spearmen']);
    s.spawns = [];
    pack(s, 8);
    const castle = hp(s, CASTLE_SPOT);
    const events = run(s, 40);
    expect(of(events, 'unitLeft')).toHaveLength(8);
    expect(of(events, 'unitDied')).toEqual([]);
    expect(of(events, 'nightEnded')).toHaveLength(1);
    expect(s.phase).toBe('day');
    expect(s.units.some((u) => u.side === 'enemy')).toBe(false);
    expect(castle).toBe(WORLD.content.buildings.castle.hp[2]);
  });

  it('ends for one that never gets to bite, too: it is gone when its time on the field is up', () => {
    const s = night();
    const bat = post(s, 'bat', 4.5, 7.5);
    bat.speed = 0;
    const events = run(s, WITH_BATS.units.bat.raid!.maxSec + 1);
    expect(of(events, 'unitLeft').map((e) => e.unitId)).toEqual([bat.id]);
  });

  it('bites the castle when the wall is of the first level and no farm stands outside, and the night\'s score shows it', () => {
    const score = (wall: string): { castle: number; score: number } => {
      const s = night([wall]);
      s.spawns = [];
      pack(s, 5);
      const full = hp(s, CASTLE_SPOT);
      let lost = 0;
      for (let i = 0; i < 40 * 30 && s.phase === 'night'; i += 1) { run(s, 1 / 30); if (s.phase === 'night') lost = full - hp(s, CASTLE_SPOT); }
      return { castle: lost, score: s.nightScores.at(-1)! };
    };
    const low = score('W1:wall'), high = score('W1:wall:2');
    expect(low.castle).toBeGreaterThan(150);
    expect(high.castle).toBe(0);
    expect(low.score).toBeLessThan(high.score);
  });

  it('of a pack stopped at a high wall is cut short by bowmen posted behind it, and by a tower in the yard', () => {
    const bowmen = night(['W1:wall:2', 'BA2:bowmen']);
    behindTheWall(bowmen);
    const s = bowmen;
    s.spawns = [];
    pack(s, 5);
    const wall = hp(s, 'W1');
    const events = run(s, 40);
    expect(of(events, 'unitDied').filter((e) => e.kind === 'bat')).toHaveLength(5);
    expect(of(events, 'unitLeft')).toEqual([]);
    expect(wall - hp(s, 'W1')).toBeLessThan(5 * 40 / 2);
    expect(squad(s, 'BA2').every((u) => u.hp === u.maxHp)).toBe(true);

    const tower = night(['W1:wall:2', 'T2:arrowtower']);
    tower.spawns = [];
    pack(tower, 5);
    expect(of(run(tower, 40), 'unitDied').filter((e) => e.kind === 'bat')).toHaveLength(5);
  });
});

/** The squads walk only by night here: the bowmen are put behind the wall by hand. */
function behindTheWall(s: GameState): void {
  tell(s, { type: 'squadHold', squads: ['BA2'], x: 9.5, y: 6.5 });
  for (const [i, u] of squad(s, 'BA2').entries()) { u.x = 9.2 + (i % 2) * 0.7; u.y = 6.2 + Math.floor(i / 2) * 0.7; }
}
