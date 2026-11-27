/** Squads ordered together to one point, on the real first land: every one of them gets a post of its own. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { APART, applyCommand, createGame, createWorld, isOpen, slotPoint, type Command, type GameState, type Vec } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const BLADES = ['BI1', 'BI2'], SHOOTERS = ['BA2', 'BA1'];
/** Spearmen and bowmen: four soldiers to a squad, the most a squad has. */
const VARIANT: Record<string, string> = { BI1: 'spearmen', BI2: 'spearmen', BA1: 'bowmen', BA2: 'bowmen' };

function tell(s: GameState, cmd: Command): void {
  expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
}

/**
 * A battle whose four barracks hold the given squads. The land has two barracks of each kind, so a
 * mix with three or four of one role is made by asking the rule about the roles directly: the test
 * builds what the land allows and checks the mixes it can — and the rest through `withRoles`.
 */
function battle(ids: readonly string[]): GameState {
  const s = createGame(WORLD, { seed: 3 });
  s.gold = 1000;
  for (const id of ids) tell(s, { type: 'build', spotId: id, variantId: VARIANT[id] });
  return s;
}

/** The same four squads with the roles the mix asks for: an archers' barracks made to hold blades, or the other way round. */
function withRoles(blades: number, shooters: number): { s: GameState; ids: string[] } {
  const ids = [...BLADES, ...SHOOTERS].slice(0, 0);
  const all = ['BI1', 'BI2', 'BA2', 'BA1'];
  const s = battle(all);
  // The squad's role is read from its barracks' variant: swap the variant's unit by swapping the building's variant id.
  const roles = [...Array(blades).fill('blade'), ...Array(shooters).fill('shooter')] as ('blade' | 'shooter')[];
  roles.forEach((role, i) => {
    const id = all[i];
    const kind = s.buildings[id].kind;
    const want = role === 'blade' ? 'infantry' : 'archers';
    if (kind !== want) {
      // Not a thing the game does; the order only asks whether the squad shoots.
      s.buildings[id].kind = want;
      s.buildings[id].variantId = want === 'infantry' ? 'spearmen' : 'bowmen';
    }
    ids.push(id);
  });
  return { s, ids };
}

const posts = (s: GameState, ids: readonly string[]): Vec[] => ids.map((id) => ({ ...s.squads[id].post }));
const nearest = (ps: readonly Vec[]): number => {
  let d = Infinity;
  for (let i = 0; i < ps.length; i += 1) for (let j = i + 1; j < ps.length; j += 1) d = Math.min(d, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y));
  return d;
};

/**
 * Every squad has a post of its own on open ground, a cell and a half from any other at least, and
 * no soldier's place is within half a cell of a soldier's place of another squad.
 */
function apart(s: GameState, ids: readonly string[], label: string): void {
  const ps = posts(s, ids);
  for (const p of ps) expect(isOpen(WORLD, p.x, p.y), `${label}: ${p.x}, ${p.y}`).toBe(true);
  if (ids.length > 1) expect(nearest(ps), label).toBeGreaterThanOrEqual(APART - 1e-9);
  const slots = ids.map((id) => [0, 1, 2, 3].map((k) => slotPoint(WORLD, s.squads[id].post, k)));
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      for (const a of slots[i]) for (const b of slots[j]) expect(Math.hypot(a.x - b.x, a.y - b.y), `${label}: slots of ${ids[i]} and ${ids[j]}`).toBeGreaterThanOrEqual(0.5);
    }
  }
}

/** Points on the three roads, by buildings and by the walls, and one in the open field. */
const POINTS: readonly [string, number, number][] = [
  ['east road', 26.5, 9.5], ['east road by the mill', 24.7, 9.5], ['east road by the mine', 27.5, 9.5], ['east gate', 30.5, 9.5],
  ['west road', 4.5, 9.5], ['west road by the mine', 6.5, 9.5], ['west road by the mill', 8.5, 8.5], ['west gate', 0.5, 9.5],
  ['north road', 15.5, 2.5], ['north road by the wall', 15.5, 4.5], ['north gate', 15.5, 0.5],
  ['yard, between the barracks', 19.5, 9.5], ['yard, by the castle', 17.5, 9.5], ['yard, north of the castle', 15.5, 7.5],
  ['by the east wall', 22.5, 9.5], ['by the tower', 25.5, 12.5], ['corner of the field', 0.5, 0.5], ['corner by the rocks', 9.5, 15.5],
];
const MIXES: readonly [number, number][] = [[4, 0], [0, 4], [3, 1], [1, 3], [2, 2], [1, 1], [2, 1], [1, 2], [1, 0], [0, 1], [3, 0], [0, 3]];

describe('squads ordered together', () => {
  it('the owner\'s order on the east road: BI1, BI2, BA2, BA1 get four posts, the shooters behind the blades', () => {
    const ids = ['BI1', 'BI2', 'BA2', 'BA1'];
    const s = battle(ids);
    tell(s, { type: 'squadHold', squads: ids, x: 24.7, y: 9.5 });
    // What it gave before: (24.7, 9.5), (24.7, 11.1), (23.1, 9.5) and (24.7, 11.1) again — the mill
    // stands where the second shooters' place in the back row is, and the way out of it led onto a post already taken.
    const [b1, b2, a2, a1] = posts(s, ids);
    expect(b1).toEqual({ x: 24.7, y: 9.5 });
    expect(b2.x).toBeCloseTo(24.7, 9);
    expect(Math.abs(b2.y - 9.5)).toBeCloseTo(1.6, 9);
    expect(a2.x).toBeCloseTo(23.1, 9);
    expect(a2.y).toBeCloseTo(9.5, 9);
    // The other shooters stand in the back row too, on the other side of the road from the mill.
    expect(a1.x).toBeCloseTo(23.1, 9);
    expect(a1.y).toBeCloseTo(7.9, 9);
    apart(s, ids, 'east road');
    expect(new Set(posts(s, ids).map((p) => `${p.x},${p.y}`)).size).toBe(4);
  });

  it('put the blades side by side across the road and each shooters\' squad behind a blades\' one, where the ground is open', () => {
    const ids = ['BA1', 'BI1', 'BA2', 'BI2'];
    const s = battle(ids);
    tell(s, { type: 'squadHold', squads: ids, x: 27.5, y: 12.5 });
    const [a1, b1, a2, b2] = posts(s, ids);
    expect(b1).toEqual({ x: 27.5, y: 12.5 });
    expect([b2.x, Math.abs(b2.y - 12.5)].map((v) => Math.round(v * 10) / 10)).toEqual([27.5, 1.6]);
    // Behind is away from the east gate: to the west.
    expect([a1.x, a1.y].map((v) => Math.round(v * 10) / 10)).toEqual([25.9, b1.y]);
    expect([a2.x, a2.y].map((v) => Math.round(v * 10) / 10)).toEqual([25.9, Math.round(b2.y * 10) / 10]);
  });

  it.each(MIXES)('of %i blades and %i shooters stand apart wherever they are sent: on the three roads, by buildings, by walls, in corners', (blades, shooters) => {
    for (const [label, x, y] of POINTS) {
      const { s, ids } = withRoles(blades, shooters);
      tell(s, { type: 'squadHold', squads: ids, x, y });
      apart(s, ids, `${blades}+${shooters} at ${label}`);
      // And named the other way round.
      const back = [...ids].reverse();
      tell(s, { type: 'squadHold', squads: back, x, y });
      apart(s, back, `${blades}+${shooters} reversed at ${label}`);
    }
  });

  it('keep the shooters out of the front row while there are blades: no shooters\' post is nearer to the gate than every blades\' one', () => {
    for (const [label, x, y, gx, gy] of [['east road', 26.5, 9.5, 31.5, 9.5], ['west road', 4.5, 9.5, 0.5, 9.5], ['north road', 15.5, 2.5, 15.5, 0.5]] as const) {
      const { s, ids } = withRoles(2, 2);
      tell(s, { type: 'squadHold', squads: ids, x, y });
      const d = (p: Vec): number => Math.hypot(p.x - gx, p.y - gy);
      const [b1, b2, a1, a2] = posts(s, ids);
      expect(Math.min(d(a1), d(a2)), label).toBeGreaterThan(Math.min(d(b1), d(b2)));
    }
  });

  it('get the same posts every time', () => {
    const run = (): Vec[] => { const { s, ids } = withRoles(2, 2); tell(s, { type: 'squadHold', squads: ids, x: 24.7, y: 9.5 }); return posts(s, ids); };
    expect(run()).toEqual(run());
  });
});
