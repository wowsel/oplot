import type { LandDef } from '../../src/sim/defs';
import type { SubwaveDef } from '../../src/sim/mods/types';

/** One group of enemies: where from, who, how many, and how many seconds into the night. */
const g = (gateId: string, enemy: string, count: number, atSec: number): SubwaveDef => ({ atSec, gateId, units: [{ enemy, count }] });
const W = 'west', E = 'east', N = 'north';

/**
 * «Зелёный брод». 26×15 cells. Two rock ridges (columns 7 and 18) and one hedge (row 3) cut the map
 * into an inner yard around the castle and three outer fields. Each field joins the yard through one
 * pass three cells wide, and each pass is one wall spot.
 */
export const GREENFORD: LandDef = {
  id: 'greenford',
  width: 26,
  height: 15,
  cells: [
    '.......#....=.....#.......', // 0
    '.......#....=.....#.......', // 1
    '.......#....=.....#.......', // 2
    '.......####.=.#####.......', // 3
    '.......#....=.....#.......', // 4
    '.......#....=.....#.......', // 5
    '............=.............', // 6
    '============..============', // 7
    '..........................', // 8
    '.......#..........#.......', // 9
    '.......#..........#.......', // 10
    '.......#..........#.......', // 11
    '.......#..........#.......', // 12
    '.......#..........#.......', // 13
    '~~~~~~~~~~~~~~~~~~~~~~~~~~', // 14
  ],
  castle: { x: 12, y: 7, w: 2, h: 2 },
  spots: [
    // Inner yard, behind the walls. The mills are out of reach of the lanes; the towers are not.
    { id: 'M1', kind: 'mill', x: 9, y: 4 },
    { id: 'M2', kind: 'mill', x: 15, y: 10 },
    { id: 'T1', kind: 'tower', x: 15, y: 5 },
    { id: 'T2', kind: 'tower', x: 10, y: 9 },
    // The passes.
    { id: 'W1', kind: 'wall', x: 7, y: 6, h: 3 },
    { id: 'W2', kind: 'wall', x: 18, y: 6, h: 3 },
    { id: 'W3', kind: 'wall', x: 11, y: 3, w: 3 },
    // West field: everything here is within reach of the west lane.
    { id: 'R1', kind: 'mine', x: 2, y: 6 },
    { id: 'T3', kind: 'tower', x: 3, y: 9 },
    { id: 'BA2', kind: 'archers', x: 5, y: 5 },
    { id: 'BI1', kind: 'infantry', x: 5, y: 9 },
    // East field: everything here is within reach of the east lane.
    { id: 'R2', kind: 'mine', x: 23, y: 6 },
    { id: 'T4', kind: 'tower', x: 22, y: 9 },
    { id: 'BI2', kind: 'infantry', x: 20, y: 5 },
    { id: 'BA1', kind: 'archers', x: 20, y: 9 },
  ],
  gates: [
    { id: 'west', x: 0, y: 7, firstNight: 1 },
    { id: 'east', x: 25, y: 7, firstNight: 1 },
    { id: 'north', x: 12, y: 0, firstNight: 5 },
  ],
  // In the yard, just south of the castle.
  kingStart: { x: 13, y: 9.5 },
  lanes: [
    { gateId: 'west', wallSpotId: 'W1', points: [{ x: 0.5, y: 7.5 }, { x: 11.5, y: 7.5 }] },
    { gateId: 'east', wallSpotId: 'W2', points: [{ x: 25.5, y: 7.5 }, { x: 14.5, y: 7.5 }] },
    { gateId: 'north', wallSpotId: 'W3', points: [{ x: 12.5, y: 0.5 }, { x: 12.5, y: 6.5 }] },
  ],
  // From the second night the hounds come from the side opposite the main force.
  nights: [
    /*  1 */ [g(W, 'marauder', 3, 0), g(W, 'marauder', 3, 12)],
    /*  2 */ [g(E, 'marauder', 4, 0), g(W, 'hound', 3, 8), g(E, 'marauder', 4, 14)],
    /*  3 */ [g(W, 'marauder', 3, 0), g(E, 'hound', 4, 6), g(W, 'marauder', 3, 12)],
    /*  4 */ [g(E, 'marauder', 4, 0), g(W, 'hound', 2, 6), g(E, 'marauder', 4, 12), g(W, 'hound', 3, 18), g(E, 'armored', 2, 20)],
    /*  5 */ [g(W, 'marauder', 4, 0), g(W, 'hound', 3, 8), g(W, 'marauder', 4, 12), g(N, 'marauder', 4, 16), g(W, 'hound', 3, 20)],
    /*  6 */ [g(E, 'armored', 3, 0), g(E, 'marauder', 3, 6), g(N, 'hound', 3, 10), g(E, 'armored', 3, 16), g(E, 'marauder', 3, 22), g(N, 'hound', 3, 24)],
    /*  7 */ [g(W, 'ram', 1, 0), g(W, 'marauder', 5, 4), g(E, 'hound', 3, 8), g(W, 'marauder', 5, 18), g(E, 'hound', 3, 22)],
    /*  8 */ [
      g(W, 'marauder', 5, 0), g(E, 'hound', 4, 6), g(N, 'ram', 1, 10), g(N, 'armored', 3, 12),
      g(W, 'marauder', 5, 14), g(E, 'hound', 4, 20), g(N, 'ram', 1, 24), g(N, 'armored', 3, 26),
    ],
    /*  9 */ [
      g(W, 'marauder', 4, 0), g(E, 'marauder', 4, 2), g(W, 'armored', 2, 8), g(N, 'hound', 5, 10),
      g(W, 'marauder', 4, 12), g(E, 'marauder', 4, 14), g(N, 'armored', 2, 16), g(E, 'ram', 1, 18),
      g(W, 'armored', 2, 20), g(N, 'hound', 5, 22), g(W, 'marauder', 4, 24), g(E, 'marauder', 4, 26), g(N, 'armored', 2, 28),
    ],
    /* 10 */ [
      g(W, 'marauder', 5, 0), g(E, 'armored', 4, 4), g(N, 'hound', 5, 8), g(E, 'ram', 1, 10),
      g(W, 'marauder', 5, 12), g(E, 'armored', 4, 16), g(E, 'chief', 1, 20), g(N, 'hound', 5, 22),
      g(W, 'marauder', 4, 24), g(E, 'ram', 1, 26),
    ],
  ],
};
