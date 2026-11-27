import { describe, expect, it } from 'vitest';
import {
  CASTLE_SPOT, cellsOf, centreOf, createWorld, distanceToPolyline, footprintOf, spotsNearLane,
  type Content, type LandDef,
} from '../../src/sim';

const land: LandDef = {
  id: 'test',
  width: 8,
  height: 7,
  cells: ['........', '........', '........', '========', '........', '........', '........'],
  castle: { x: 6, y: 3, w: 2, h: 2 },
  spots: [
    { id: 'near', kind: 'tower', x: 2, y: 1 },   // centre 2 cells above the lane
    { id: 'far', kind: 'tower', x: 2, y: 6 },    // centre 3 cells below the lane
    { id: 'gate', kind: 'wall', x: 4, y: 2, h: 3 },
  ],
  gates: [{ id: 'west', x: 0, y: 3, firstNight: 1 }],
  lanes: [{ gateId: 'west', wallSpotId: 'gate', points: [{ x: 0.5, y: 3.5 }, { x: 5.5, y: 3.5 }] }],
  nights: [],
  kingStart: { x: 1.5, y: 3.5 },
};
const content = { lands: { test: land }, combat: { buildingReach: 2 } } as unknown as Content;
const world = createWorld(content, 'test');

describe('createWorld', () => {
  it('holds the land, its grid and its spots by id', () => {
    expect(world.land).toBe(land);
    expect([world.grid.w, world.grid.h]).toEqual([8, 7]);
    expect(world.spots.get('near')).toBe(land.spots[0]);
  });

  it('refuses an unknown land, including names every object has', () => {
    expect(() => createWorld(content, 'nowhere')).toThrow(/unknown land: nowhere/);
    expect(() => createWorld(content, 'toString')).toThrow(/unknown land: toString/);
  });
});

describe('footprints', () => {
  it('are one cell unless the spot says otherwise, and the castle has its own', () => {
    expect(footprintOf(world, 'near')).toEqual({ x: 2, y: 1, w: 1, h: 1 });
    expect(footprintOf(world, 'gate')).toEqual({ x: 4, y: 2, w: 1, h: 3 });
    expect(footprintOf(world, CASTLE_SPOT)).toEqual({ x: 6, y: 3, w: 2, h: 2 });
    expect(footprintOf(world, 'nope')).toBeNull();
  });

  it('have a centre and a list of cells', () => {
    expect(centreOf({ x: 6, y: 3, w: 2, h: 2 })).toEqual({ x: 7, y: 4 });
    expect(centreOf({ x: 2, y: 1, w: 1, h: 1 })).toEqual({ x: 2.5, y: 1.5 });
    expect(cellsOf({ x: 4, y: 2, w: 1, h: 3 })).toEqual([{ x: 4, y: 2 }, { x: 4, y: 3 }, { x: 4, y: 4 }]);
  });
});

describe('lanes', () => {
  it('measure the distance to the nearest point of the line, ends included', () => {
    const line = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }];
    expect(distanceToPolyline(line, { x: 2, y: 2 })).toBe(2);
    expect(distanceToPolyline(line, { x: -3, y: 4 })).toBe(5);
    expect(distanceToPolyline(line, { x: 5, y: 2 })).toBe(1);
    expect(distanceToPolyline(line, { x: 4, y: 1 })).toBe(0);
  });

  it('count a spot as near when its centre is exactly at the radius, and never count the lane\'s own wall', () => {
    expect(spotsNearLane(world, land.lanes[0], 2)).toEqual(['near']);
    expect(spotsNearLane(world, land.lanes[0], 1.99)).toEqual([]);
    expect(spotsNearLane(world, land.lanes[0], 3)).toEqual(['near', 'far']);
  });
});
