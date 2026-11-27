import type { LandDef } from '../../sim/defs';
import { night } from './surges';

/** The gates by the letters the nights are written with. */
export const SERPENTINE_GATES = { A: 'northwest', B: 'southeast' };
const GATES = SERPENTINE_GATES;

/**
 * «Змеиная тропа». 32×19 cells, a land of the march: the enemy walks its road to the castle and looks
 * at nothing on the way, so it is the towers that fight here. One road comes in at the north-west and
 * goes back and forth — east along row 2, west along row 6, east again along row 10 to the castle in
 * the middle: 64 cells. From the second night a second gate is open at the south-east; its road runs
 * west along row 14 and joins the first at the last turn, 39 cells to the castle, 13 of them shared.
 *
 * The holding (plan 32): a blade of a squad at its post in the road holds the enemies that come within
 * its reach, for the towers to work on. Both barracks spots take infantry or archery, as the player likes.
 *
 * Plan 33: a land of mixed towers. Between two stretches of the road lies a strip of grass three cells
 * wide. Three tower spots stand inside the three turns, where the road goes round them — a tar tower's
 * places; three stand three and a half cells outside the turns, out of tar's reach — a catapult's;
 * two by the castle, under the straight ways of those that fly, and one by the first straight — the
 * shooters'. No spot has the road within tar's reach twice. There are no walls. The land opens the tar
 * tower by itself.
 *
 * The scenery is for the eye and stands where it cannot matter to play: a river along the bottom row
 * and seven outcrops of rock, every cell of them two cells or more from the middle of any road, from
 * any spot and from the gates, and none between two stretches of the road.
 */
export const SERPENTINE: LandDef = {
  id: 'serpentine',
  width: 32,
  height: 19,
  cells: [
    '.............................###', // 0
    '..............................##', // 1
    '===========================.....', // 2
    '..........................=.....', // 3
    '..........................=.....', // 4
    '###.......................=.....', // 5
    '.....======================.....', // 6
    '.....=..........................', // 7
    '.....=........................##', // 8
    '.....=.......................###', // 9
    '.....==========................#', // 10
    '.....=..........................', // 11
    '.....=..........................', // 12
    '.....=..........................', // 13
    '.....===========================', // 14
    '................................', // 15
    '###.............................', // 16
    '####.....###....####....###.....', // 17
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 18
  ],
  castle: { x: 15, y: 9, w: 2, h: 2 },
  // Plan 33: the road is as it was, and every tower spot has a part of its own by where it stands
  // (a spot takes any tower: the part is the geometry's). A tar tower reaches 2.5 cells from its walls.
  spots: [
    // By the first straight, a cell and a half from the road: the early place.
    { id: 'T1', kind: 'tower', x: 14, y: 0 },
    // Inside the three turns: the road goes round the spot and stays within a tar tower's reach the longest.
    { id: 'T2', kind: 'tower', x: 24, y: 4 },
    { id: 'T4', kind: 'tower', x: 7, y: 8 },
    { id: 'T6', kind: 'tower', x: 7, y: 12 },
    // Outside the turns, three and a half cells from the road: out of tar's reach, and the turn is the
    // nearest road to it — a catapult's place, which throws no nearer than two cells.
    { id: 'T3', kind: 'tower', x: 30, y: 4 },
    { id: 'T5', kind: 'tower', x: 1, y: 10 },
    { id: 'T7', kind: 'tower', x: 24, y: 10 },
    // By the castle, under the ways of those that fly: the shooters' places.
    { id: 'T8', kind: 'tower', x: 19, y: 10 },
    { id: 'T9', kind: 'tower', x: 17, y: 12 },
    // The troops: by the last turn, where the two roads are one, and by the castle.
    { id: 'BI1', kind: 'infantry', also: ['archers'], x: 9, y: 12 },
    { id: 'BA1', kind: 'archers', also: ['infantry'], x: 18, y: 8 },
    // The farms: nobody comes for them here.
    { id: 'R1', kind: 'mine', x: 2, y: 8 },
    { id: 'R2', kind: 'mine', x: 21, y: 12 },
    { id: 'M1', kind: 'mill', x: 2, y: 12 },
    { id: 'M2', kind: 'mill', x: 26, y: 12 },
  ],
  gates: [
    { id: 'northwest', x: 0, y: 2, firstNight: 1 },
    { id: 'southeast', x: 31, y: 14, firstNight: 2 },
  ],
  // Just south-east of the castle.
  kingStart: { x: 17.5, y: 11.5 },
  // The road of the first gate first. The second is a road of its own: its last two stretches are the first road's.
  lanes: [
    // Those that fly keep to no road: a straight line from the gate to the castle's nearest corner.
    { gateId: 'northwest', points: [{ x: 0.5, y: 2.5 }, { x: 26.5, y: 2.5 }, { x: 26.5, y: 6.5 }, { x: 5.5, y: 6.5 }, { x: 5.5, y: 10.5 }, { x: 14.5, y: 10.5 }], flight: [{ x: 0.5, y: 2.5 }, { x: 15, y: 9 }] },
    { gateId: 'southeast', points: [{ x: 31.5, y: 14.5 }, { x: 5.5, y: 14.5 }, { x: 5.5, y: 10.5 }, { x: 14.5, y: 10.5 }], flight: [{ x: 31.5, y: 14.5 }, { x: 17, y: 11 }] },
  ],
  // Set against the goals of plans 25 and 32 by the balance run (docs/balance/changes.md).
  // The first night comes by one road. From the second a third of each night comes by the short one, which the
  // spots of the first strip do not see: one tower with the king no longer holds the first nights by itself
  // (the owner, 2026-10-07: «я построил одну и она соло выдержала 3 волны»). Then each night shows what one
  // kind of tower cannot do:
  //   5 — a crowd: a hundred light ones in fifty seconds. Any towers thin it; troops alone are run past.
  //   6 — an armoured column (it had rams then): arrows alone and catapults alone let it to the castle; tar, which burns
  //       everything slow for as long as it is slow, holds it.
  //   7 — the first chief: tar alone does not burn him down before the castle.
  // The tenth night brings four chiefs, three of them by the short road — one of them alone, with nothing for the
  // towers to be busy with: the three kinds of tower together hold the night, and infantry in the road is what
  // keeps the castle whole (70% of it left with two squads under the towers, 16% without; 50 seeds).
  // Plan 33 (the nights from the fifth are written anew; docs/balance/changes.md has the rows): tar burns
  // nobody here, a catapult's fire is what kills, and each night from the fifth asks for a part of the chain —
  //   5 — a crowd, and the first of those that fly: three, by the short road's gate, straight to the castle.
  //   6 — the armoured column, thicker than it was: arrows alone, and catapults without tar, let it through.
  //   7 — hounds, a hundred and more.   8 — armoured with hounds among them, and brutes.
  //   9 — the first chief.   10 — two chiefs, one by each road.
  // No ram before the eighth night (the owner, 2026-10-09, after three games with two mutations that fell on
  // the sixth: «я бы убрал тараны хотя бы до 8 ночи, иначе их просто нечем контрить»): the one of the fourth
  // night and the three of the sixth are gone with nothing in their place.
  // The comments above and the mutation scores below are of the nights before; the scores are measured anew
  // with the levels (the plan's fifth step).
  nights: [
    /*  1 */ '0: A m5; 14: A m5; 28: A m6',
    /*  2 */ '0: A m5 | B m2; 14: A h4 | B h2; 28: A m5 h2 | B m2 h2',
    /*  3 */ '0: A m6 a1 | B m2; 16: A h5 | B h3; 32: A a2 m4 | B a1 m2',
    /*  4 */ '0: A m7 a2 | B m3; 16: A h7 | B h3; 32: A a4 m4 | B m2; 48: A m5 | B m3',
    /*  5 */ '0: A m14 | B m6; 10: A m14 | B m6; 20: A h14 | B h6 f3; 30: A m14 | B m6; 40: A h14 | B h6',
    /*  6 */ '0: A a12 | B a4; 18: A a12 | B a4; 36: A a12 f4 | B a4; 54: A a12 b2 | B a5',
    /*  7 */ '0: A h16 | B h8; 12: A h16 m6 | B h8; 24: A a6 h12 | B h10; 40: A h18 | B a3 h8 f4',
    /*  8 */ '0: A a8 h12 | B a3 h8; 18: A b3 h12 | B h10; 36: A r3 a6 h10 f3 | B b1 a3 f3; 54: A a8 m10 | B r1 m8',
    /*  9 */ '0: A c1 a6 | B a4 m6; 18: A h14 m8 | B h8; 36: A r2 a6 | B a4; 54: A b2 a6 f3 | B r1 m6 f3; 72: A a6 m10 | B a4 h8',
    /* 10 */ '0: A c1 a8 | B a4; 18: A h14 m10 | B h10 m6; 36: A r2 a8 b1 | B c1 a3; 54: A b2 a8 f3 | B m6 f3; 72: A a8 m8 | B a3 h8',
  ].map((record) => night(record, GATES)),
  march: true,
  pinning: true,
  opens: ['tartower'],
  // «Орден» has no say here (plan 27): it would shut the three towers the land is made for.
  perksOff: ['order'],
  // By the chain with infantry (`towers-mix-hold`) on the land as it is after plan 34 — no rams before the
  // eighth night, defenders that strike the enemy nearest to the castle, catapults that aim at the tarred:
  // 200 paired seeds, the rule 10 x clamp(round(free nights lost + points of wins lost / 10), 1, 5). Without a
  // mutation it wins every battle with 4.6 free nights. «Орда»: no battle lost, 1.5 nights: +10 (was 20).
  // «Закалённые»: none lost, 1.4 nights: +10 (was 50 — the night of the armoured column was a cliff under it
  // and is not any more). «Скороходы»: none lost, 2.3 nights: +20 (was 30). «Нищета» keeps its +50: the
  // chain loses every battle on night 6, though that is the order it buys in — the first-timer's row, which
  // levels its catapult first, lost none (50 seeds, before the castle became cheaper).
  mutationScore: { horde: 10, hardened: 10, swift: 20 },
  // Plan 34, the third step of the ladder, and the owner on his game with the horde and the hardened
  // (2026-10-09, 92% of the castle kept): «немного легко под конец» — the end is to bite more than the
  // middle. The chief and the brute, who come on the last nights, are two fifths tougher: the chain with
  // infantry wins every battle of 200 and keeps 58% of the castle on its worst night, the tenth (it kept
  // 95%); with both mutations 90% of 50, the ninth night 84% and the tenth 45% (they were 98% and 86%).
  // (1.3 — 71% on the tenth; 1.5 — 48%; every enemy a fifth tougher — nothing on the tenth and no battle
  // won with both mutations: the sixth night falls.)
  enemyHp: { chief: 1.4, brute: 1.4 },
  // Nothing strikes a building or the king here, and there are no walls. A soldier who holds is struck: «Резерв»
  // works. The three perks of the towers' group have a form of their own for a land of the march (`ModDef.march`).
  idle: ['unbreakable'],
};
