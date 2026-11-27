import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createWorld, spotsNearLane } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'stonepass');
const { land } = WORLD;

describe('stonepass', () => {
  it('is 32×19', () => {
    expect([WORLD.grid.w, WORLD.grid.h]).toEqual([32, 19]);
  });

  it('opens the north gate first, the east one on night 2, the second gorge gate on night 3 and the river way on night 6', () => {
    expect(Object.fromEntries(land.gates.map((g) => [g.id, g.firstNight]))).toEqual({ north: 1, east: 2, gorge: 3, west: 6 });
  });

  it('has 17 spots: 2 mills, 2 mines, 4 barracks, 5 towers, 4 walls', () => {
    const count = (kind: string) => land.spots.filter((s) => s.kind === kind).length;
    expect({ mill: count('mill'), mine: count('mine'), archers: count('archers'), infantry: count('infantry'), tower: count('tower'), wall: count('wall') })
      .toEqual({ mill: 2, mine: 2, archers: 2, infantry: 2, tower: 5, wall: 4 });
  });

  it('sends the two gorge lanes down the gorge together and parts them at the fork', () => {
    const north = land.lanes.find((l) => l.gateId === 'north')!.points;
    const gorge = land.lanes.find((l) => l.gateId === 'gorge')!.points;
    expect(Math.abs(north[0].x - gorge[0].x)).toBeLessThanOrEqual(1);
    expect(north[1].y).toBe(gorge[1].y);
    expect(Math.sign(north[2].x - north[1].x)).toBe(-Math.sign(gorge[2].x - gorge[1].x));
  });

  // Enemies that keep to a lane attack buildings whose centre is within 2 cells of it (spec 6.2).
  it('exposes the farms outside, the barracks behind the walls and the towers to the lanes', () => {
    const near = Object.fromEntries(land.lanes.map((l) => [l.gateId, spotsNearLane(WORLD, l, 2)]));
    expect(near).toEqual({
      north: ['BI1', 'R1', 'T3'],
      east: ['BA1', 'BI2', 'T2', 'R2', 'T4', 'M2'],
      gorge: ['BA1', 'M1'],
      west: ['BI1', 'BA2', 'T1', 'T5'],
    });
  });
});
