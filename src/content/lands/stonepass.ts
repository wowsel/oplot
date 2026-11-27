import type { LandDef } from '../../sim/defs';
import { night } from './surges';

/** The gates by the letters the nights are written with. */
export const STONEPASS_GATES = { N: 'north', E: 'east', G: 'gorge', W: 'west' };
const GATES = STONEPASS_GATES;

/**
 * «Каменный перевал». 32×19 cells. The castle stands by the river in the south (row 18), which is
 * the edge of the land. From the north a long gorge comes down between rocks; two gates open at its
 * top, and their lanes walk the gorge together and part at the fork, each through its own pass into
 * the yard: defence in depth. From the east an open field joins the yard through one pass; from the
 * sixth night a third way comes along the river from the west. Every pass is three cells wide and is
 * one wall spot. The troops live inside the walls; the farms are out where they are hard to keep: a
 * mine and a mill in the gorge, a mine and a mill in the field. Nothing stands within five cells of a
 * gate.
 */
export const STONEPASS: LandDef = {
  id: 'stonepass',
  width: 32,
  height: 19,
  cells: [
    '############..==..##############', // 0
    '############..==..##############', // 1
    '############..==..##############', // 2
    '############..==..##############', // 3
    '############..==..##############', // 4
    '############..==..##############', // 5
    '############..==..##############', // 6
    '############..==..####..........', // 7
    '############..==..####..........', // 8
    '############..==..####..........', // 9
    '##########.========.##..........', // 10
    '##########.=......=.##..........', // 11
    '##########.=.####.=.##..........', // 12
    '#######....=...====.............', // 13
    '......#....===..................', // 14
    '................================', // 15
    '===============......#..........', // 16
    '.....................#..........', // 17
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 18
  ],
  castle: { x: 14, y: 14, w: 2, h: 2 },
  spots: [
    // The yard, behind the walls: the troops and two towers. Each barracks stands two cells behind
    // the wall of a pass, beside its lane and not on it.
    { id: 'BI1', kind: 'infantry', x: 10, y: 14 },
    { id: 'BA1', kind: 'archers', x: 19, y: 14 },
    { id: 'BI2', kind: 'infantry', x: 19, y: 16 },
    { id: 'BA2', kind: 'archers', x: 8, y: 15 },
    { id: 'T1', kind: 'tower', x: 9, y: 15 },
    { id: 'T2', kind: 'tower', x: 17, y: 16 },
    // The passes: two at the foot of the gorge, one to the east field, one to the river way.
    { id: 'W1', kind: 'wall', x: 10, y: 12, w: 3 },
    { id: 'W2', kind: 'wall', x: 17, y: 12, w: 3 },
    { id: 'W3', kind: 'wall', x: 21, y: 13, h: 3 },
    { id: 'W4', kind: 'wall', x: 6, y: 15, h: 3 },
    // The gorge: a mine and a tower on its west side, a mill on its east side.
    { id: 'R1', kind: 'mine', x: 12, y: 6 },
    { id: 'T3', kind: 'tower', x: 12, y: 9 },
    { id: 'M1', kind: 'mill', x: 17, y: 6 },
    // The east field.
    { id: 'R2', kind: 'mine', x: 26, y: 13 },
    { id: 'T4', kind: 'tower', x: 24, y: 16 },
    { id: 'M2', kind: 'mill', x: 24, y: 13 },
    // The river way: a forward tower before its wall.
    { id: 'T5', kind: 'tower', x: 5, y: 14 },
  ],
  gates: [
    { id: 'north', x: 14, y: 0, firstNight: 1 },
    { id: 'east', x: 31, y: 15, firstNight: 2 },
    { id: 'gorge', x: 15, y: 0, firstNight: 3 },
    { id: 'west', x: 0, y: 16, firstNight: 6 },
  ],
  // In the yard, just south-east of the castle.
  kingStart: { x: 16.5, y: 16.5 },
  lanes: [
    { gateId: 'north', wallSpotId: 'W1', points: [{ x: 14.5, y: 0.5 }, { x: 14.5, y: 10.5 }, { x: 11.5, y: 10.5 }, { x: 11.5, y: 14.5 }, { x: 13.5, y: 14.5 }] },
    { gateId: 'east', wallSpotId: 'W3', points: [{ x: 31.5, y: 15.5 }, { x: 16.5, y: 15.5 }] },
    { gateId: 'gorge', wallSpotId: 'W2', points: [{ x: 15.5, y: 0.5 }, { x: 15.5, y: 10.5 }, { x: 18.5, y: 10.5 }, { x: 18.5, y: 13.5 }, { x: 15.5, y: 13.5 }] },
    { gateId: 'west', wallSpotId: 'W4', points: [{ x: 0.5, y: 16.5 }, { x: 14.5, y: 16.5 }] },
  ],
  // The first night comes down the gorge alone; the east field from the second, the second gorge gate
  // A night is a few surges; in a surge every gate of the night sends its pack at once (see surges.ts).
  // Nights 1–2 come through one gate, night 3 through two, nights 4–5 through three, the rest through all four, two at a time.
  nights: [
    /*  1 */ '0: N m3; 11: N m3; 22: N m4',
    /*  2 */ '0: E m6; 22: E m6 h4; 44: E m6 h4',
    /*  3 */ '0: G m5 | E m4; 17: G m5 | E h5; 34: G m5 | E m4 h3',
    // Night 4 is three quarters of what it was before plan 25 (group by group, rounded):
    // the first night of three gates ended the battle of a bot that plays sensibly 7 times in 200, with the castle at 55%.
    /*  4 */ '0: N m3 | G m2 | E m3; 18: N m3 | G h2 | E m3 a1; 36: N a2 | G m2 | E h3; 54: N m3 | G m2 | E m3',
    /*  5 */ '0: N m4 | G m4 | E m4; 18: N m4 h2 | G m3 | E h4; 36: N m4 b1 | G h3 | E m4 a1; 54: N m4 | G m4 | E m4',
    // Nights 6 to 10, after the owner's two games under the order (05847c8e, ce2e6570: ten clean nights each,
    // "что это за волны когда под конец игры выходят по 5 самых слабых мобов на линии"): no more a row of
    // small light packs at every gate. A surge comes by two gates far apart — the river way with the
    // gorge, the east field with the north — so that squads are split or moved; the bodies are heavy
    // (columns of the armoured, a ram with its escort, a brute, the chief with four armoured), and from the
    // seventh night those that fly come by the river way with the pack that keeps the shooters busy:
    // they are what reaches the castle of a build no blade gets through. The sixth night, the first of
    // the river way, stays light: it is where a first-time player's battle breaks.
    /*  6 */ '0: W m6 | G m3 a1; 24: E h5 m3 | N a2; 48: W m6 a1 | G m3; 72: E m5 h3 | N a2',
    /*  7 */ '0: N r1 a3 m3 | W m7; 24: E h7 m5; 48: G r1 a2 m4 | W m6 a1 f7; 72: E m7 h4 | N a3',
    /*  8 */ '0: N a6 | E h6 m4; 24: W m8 a3 f10; 48: G r1 a4 | E m8 f4; 72: N b1 a4 | W m6 h4',
    /*  9 */ '0: E a4 m8 | W a3 m6 f13; 24: G h8 m6; 48: N r1 a5 | E h6 m4 f4; 72: W b1 a3 m6; 96: G a4 m4 | N a3',
    // The chief comes with the first surge, not the third (plan 25): he is what the night waits for.
    /* 10 */ '0: N c1 a4 | W m10; 24: E r1 a5 m4 | G h8; 48: W a4 m8 f6 | N m6 a2; 72: E r1 b1 a4 | G a3 m4; 96: N a4 m4 | W m8 h4',
  ].map((record) => night(record, GATES)),
  // Plan 34, measured on the land as it is now by the owner's game under the order (`owner12`: army, royal
  // bow, loan, order; 200 paired seeds; the rule 10 x clamp(round(free nights lost + points of wins lost / 10), 1, 5)).
  // Without a mutation it wins every battle and no night costs it anything. «Орда»: no battle lost, 2.6
  // free nights: +30. «Закалённые»: none lost, one night: +10 (was 20). «Скороходы»: none lost, three
  // nights: +30 (was the general 10). «Нищета»: 91% won, two nights: +30 (was 20). «Хрупкий король» and
  // «Цена ошибки» cost it nothing at all — the floor of five, so that a mutation is never worth nothing.
  mutationScore: { horde: 30, hardened: 10, swift: 30, poverty: 30, fragileKing: 5, costOfError: 5 },
  // Plan 34, the second step of the ladder: harder than the ford for the same player. The reference bot
  // (`reckless`, no perk) won 84% here after the castle became cheaper and every defender took to the
  // enemy nearest to the castle. The enemies are a fifth tougher — but the chief and the brute, and the
  // hound, as on the ford: 36% of 200 (with the hounds too, 36%; 1.22 — 31%; a quarter tougher 28% of
  // 50, 1.3 — 12%, 1.4 — 2%). Not counts: with the horde the nights stand at the limit of 150 already.
  // The nights are as they were.
  enemyHp: { marauder: 1.2, armored: 1.2, ram: 1.2, bat: 1.2 },
};
