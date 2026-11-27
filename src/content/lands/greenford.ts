import type { LandDef } from '../../sim/defs';
import { night } from './surges';

/** The gates by the letters the nights are written with. */
export const GREENFORD_GATES = { W: 'west', E: 'east', N: 'north' };
const GATES = GREENFORD_GATES;

/**
 * «Зелёный брод». 32×17 cells. Two rock ridges (columns 10 and 21) and one hedge (row 5) cut the map
 * into an inner yard around the castle and three outer fields. Each field joins the yard through one
 * pass three cells wide, and each pass is one wall spot. The troops live inside the walls, the farms
 * (mills and mines) outside them, with open ground between them and the gates: nothing stands within
 * five cells of a gate.
 */
export const GREENFORD: LandDef = {
  id: 'greenford',
  width: 32,
  height: 17,
  cells: [
    '..........#....=.....#..........', // 0
    '..........#....=.....#..........', // 1
    '..........#....=.....#..........', // 2
    '..........#....=.....#..........', // 3
    '..........#....=.....#..........', // 4
    '..........####.=.#####..........', // 5
    '..........#....=.....#..........', // 6
    '..........#....=.....#..........', // 7
    '...............=................', // 8
    '===============..===============', // 9
    '................................', // 10
    '..........#..........#..........', // 11
    '..........#..........#..........', // 12
    '..........#..........#..........', // 13
    '..........#..........#..........', // 14
    '..........#..........#..........', // 15
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 16
  ],
  castle: { x: 15, y: 9, w: 2, h: 2 },
  spots: [
    // Inner yard, behind the walls: the troops and two towers. Each barracks stands two cells behind
    // the wall of a pass, beside its lane and not on it.
    { id: 'BI1', kind: 'infantry', x: 12, y: 8 },
    { id: 'BA2', kind: 'archers', x: 12, y: 10 },
    { id: 'BI2', kind: 'infantry', x: 19, y: 10 },
    { id: 'BA1', kind: 'archers', x: 19, y: 8 },
    { id: 'T1', kind: 'tower', x: 18, y: 7 },
    { id: 'T2', kind: 'tower', x: 13, y: 11 },
    // The passes.
    { id: 'W1', kind: 'wall', x: 10, y: 8, h: 3 },
    { id: 'W2', kind: 'wall', x: 21, y: 8, h: 3 },
    { id: 'W3', kind: 'wall', x: 14, y: 5, w: 3 },
    // West field: the farms, which have to be defended, and a forward tower. Everything here is
    // within reach of the west lane.
    { id: 'R1', kind: 'mine', x: 5, y: 8 },
    { id: 'T3', kind: 'tower', x: 6, y: 11 },
    { id: 'M1', kind: 'mill', x: 8, y: 7 },
    // East field: everything here is within reach of the east lane.
    { id: 'R2', kind: 'mine', x: 26, y: 8 },
    { id: 'T4', kind: 'tower', x: 25, y: 11 },
    { id: 'M2', kind: 'mill', x: 23, y: 11 },
  ],
  gates: [
    { id: 'west', x: 0, y: 9, firstNight: 1 },
    { id: 'east', x: 31, y: 9, firstNight: 1 },
    { id: 'north', x: 15, y: 0, firstNight: 5 },
  ],
  // In the yard, just south of the castle.
  kingStart: { x: 16, y: 11.5 },
  lanes: [
    { gateId: 'west', wallSpotId: 'W1', points: [{ x: 0.5, y: 9.5 }, { x: 14.5, y: 9.5 }] },
    { gateId: 'east', wallSpotId: 'W2', points: [{ x: 31.5, y: 9.5 }, { x: 17.5, y: 9.5 }] },
    { gateId: 'north', wallSpotId: 'W3', points: [{ x: 15.5, y: 0.5 }, { x: 15.5, y: 8.5 }] },
  ],
  // A night is a few surges; in a surge every gate of the night sends its pack at once (see surges.ts).
  // Nights 1–2 come through one gate, nights 3–4 through two, the rest through all three.
  // From the second night on the hounds of a night come mostly by one gate (six of them or more), and
  // by no other gate more than half as many: where the spearmen are wanted is told by the scouts.
  // Those that fly (`f`, plan 29) come on nights 5, 7, 9 and 10, on any one night by one gate only: west,
  // east, west, east — both sides' farms are visited.
  nights: [
    /*  1 */ '0: W m3; 6: W m3; 12: W m4',
    /*  2 */ '0: E m5; 8: E m6 h3; 16: E m5 h4',
    /*  3 */ '0: W m5 | E m4; 8: W m5 | E h5; 16: W m5 | E m4 h3',
    /*  4 */ '0: W m5 | E m4; 9: W h4 a1 | E m4 a1; 18: W m5 | E a2 h2; 27: W m4 h2 | E m5',
    /*  5 */ '0: W m5 | E m4 | N m4; 9: W m4 h2 f5 | E h3 a1 | N m4; 18: W m5 a1 | E m1 h4 | N m4 b1; 27: W m5 | E m4 a1 | N m5',
    /*  6 */ '0: W m4 a1 | E a1 m3 | N h3; 11: W a1 m4 | E a2 | N m5; 22: W m4 h2 | E a1 m3 | N h5; 33: W m4 a1 | E a1 m1 | N m5',
    /*  7 */ '0: W r1 h3 | E m4 | N m3 h1; 12: W m5 | E m3 a1 f7 | N r1 a2; 24: W m3 h4 | E m4 | N a3 h2; 36: W m5 | E m5 | N m2 a2',
    /*  8 */ '0: W m4 a1 | E h4 | N a2; 12: W m5 a1 | E m4 | N r1 a2; 24: W m4 a1 | E h4 a2 | N a2; 36: W m5 h2 | E m4 | N r1 a2',
    /*  9 */ '0: W m5 h2 | E m5 | N h4 m2; 9: W a2 | E m5 a1 | N a2; 18: W m5 h2 f7 | E a2 | N r1 h4; 27: W a2 m2 | E m5 a1 | N a2 m2; 36: W m5 | E m5 a1 | N a2',
    /* 10 */ '0: W m8 | E a4 | N h5; 12: W m8 | E r1 a4 f7 | N m5; 24: W m6 a1 | E c1 a2 | N h5; 36: W c1 a2 m5 | E r1 m5 | N a4',
  ].map((record) => night(record, GATES)),
  // Plan 34, the first step of the ladder. Since every defender strikes the enemy nearest to the castle
  // and the castle became cheaper, the reference bot (`reckless`, no perk) won 68% here; the land is to
  // be passed by a newcomer four or five times of ten. The enemies are a tenth tougher — but the chief
  // and the brute, and the hound, whom the spearmen are the answer to: the lesson of this land keeps
  // its numbers. 47% of 200 (with the hounds too, 47%; a fifth tougher 34% of 50, three tenths 12%).
  // The nights are as they were.
  enemyHp: { marauder: 1.1, armored: 1.1, ram: 1.1, bat: 1.1 },
  // Plan 34, the scores measured on the land as it is now, by the owner's recorded game with his perks
  // (`owner6`: loan, royal bow, army, masons; 200 paired seeds; the rule 10 x clamp(round(free nights lost + points of wins lost / 10), 1, 5)).
  // Without a mutation it wins every battle with 7.5 free nights of ten. «Орда»: 8% won — its own +50.
  // «Нищета»: 56% won, 2.8 nights — its own +50. «Скороходы»: nothing lost, 0.4 of a night — its own +10.
  // «Закалённые»: 86% won, 1.5 nights: +30. «Хрупкий король»: 98%, a tenth of a night: +10. «Цена ошибки»
  // costs it nothing at all: the floor of five.
  mutationScore: { hardened: 30, fragileKing: 10, costOfError: 5 },
};
