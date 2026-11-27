/**
 * The night task of version 2: a squad that never returns. On «Зелёный брод» the west infantry's post is
 * in the pass between the wall and the two barracks, one cell wide, and the west archers' post is right
 * behind it. Archers sent north of the road and then called home walked into the four soldiers standing
 * at that post — a shooter gives way to a blade — and stood there for good: one in the middle of the
 * four, another before them. Found by the careless hand (RUN=fuzz).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, slotPoint, step, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

function walk(state: GameState, sec: number): void {
  for (let t = 0; t < sec * 30; t += 1) step(state, WORLD);
}

/** How far each soldier of a squad is from the squad's post. */
const astray = (state: GameState, spotId: string): number[] =>
  state.units.filter((u) => u.soldier?.squad === spotId).map((u) => Math.hypot(u.x - state.squads[spotId].post.x, u.y - state.squads[spotId].post.y));

const slotOf = (state: GameState, u: UnitState): { x: number; y: number } => slotPoint(WORLD, state.squads[u.soldier!.squad].post, u.soldier!.slot);

describe('archers called home through the infantry that stands at its post', () => {
  for (const infantry of CONTENT.buildings.infantry.variants.filter((v) => !v.locked)) {
    for (const archers of CONTENT.buildings.archers.variants.filter((v) => !v.locked)) {
      it(`${archers.id} through ${infantry.id}: every one of them gets home`, () => {
        const state = createGame(WORLD, { seed: 1 });
        state.gold = 1000;
        expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: infantry.id }).ok).toBe(true);
        expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BA2', variantId: archers.id }).ok).toBe(true);
        walk(state, 5);
        // The posts as the land gives them: the infantry in the pass, the archers behind it.
        expect(state.squads.BI1.post).toEqual({ x: 11.5, y: 9.5 });
        expect(state.squads.BA2.post).toEqual({ x: 11.5, y: 11.5 });
        // North of the road, by the wall; then home.
        expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BA2'], x: 11.5, y: 7.5 }).ok).toBe(true);
        walk(state, 30);
        expect(Math.max(...astray(state, 'BA2'))).toBeLessThan(1);
        expect(applyCommand(state, WORLD, { type: 'squadHome', squads: ['BA2'] }).ok).toBe(true);
        walk(state, 30);
        expect(astray(state, 'BA2').length).toBeGreaterThanOrEqual(3);
        expect(Math.max(...astray(state, 'BA2'))).toBeLessThan(1);
        // And the infantry has not been shoved from its post by those who walked through it.
        expect(Math.max(...astray(state, 'BI1'))).toBeLessThan(1);
      });
    }
  }
});

// The owner orders squads across each other all the time. A soldier on his way walks through a soldier of
// another squad who stands idle at his post — blades and shooters alike — and goes on to his own post.
describe('a squad called home through another squad that stands at its post', () => {
  it('blades through blades: the east shield-bearers come home through the west infantry in its pass', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    for (const spotId of ['BI1', 'BI2']) expect(applyCommand(state, WORLD, { type: 'build', spotId, variantId: 'shieldbearers' }).ok).toBe(true);
    // Out to the west field, through the pass where the west infantry stands; then home, through it again.
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI2'], x: 7.5, y: 9.5 }).ok).toBe(true);
    walk(state, 40);
    expect(Math.max(...astray(state, 'BI2'))).toBeLessThan(1);
    expect(applyCommand(state, WORLD, { type: 'squadHome', squads: ['BI2'] }).ok).toBe(true);
    walk(state, 40);
    expect(state.squads.BI2.post).toEqual({ x: 18.5, y: 9.5 });
    expect(Math.max(...astray(state, 'BI2'))).toBeLessThan(1);
    expect(Math.max(...astray(state, 'BI1'))).toBeLessThan(1);
  });

  it('shooters through shooters, on the stone pass: the west archers come home through the east archers at their post', () => {
    const world = createWorld(CONTENT, 'stonepass');
    const state = createGame(world, { seed: 1 });
    state.gold = 1000;
    for (const spotId of ['BA1', 'BA2']) expect(applyCommand(state, world, { type: 'build', spotId, variantId: 'crossbowmen' }).ok).toBe(true);
    const far = (spotId: string): number => Math.max(...state.units.filter((u) => u.soldier?.squad === spotId).map((u) => Math.hypot(u.x - state.squads[spotId].post.x, u.y - state.squads[spotId].post.y)));
    const go = (sec: number): void => { for (let t = 0; t < sec * 30; t += 1) step(state, world); };
    // Onto the very post of the east archers and past it, into the east field; then home.
    expect(applyCommand(state, world, { type: 'squadHold', squads: ['BA2'], x: 24.5, y: 14.5 }).ok).toBe(true);
    go(60);
    expect(far('BA2')).toBeLessThan(1);
    expect(applyCommand(state, world, { type: 'squadHome', squads: ['BA2'] }).ok).toBe(true);
    go(60);
    expect(far('BA2')).toBeLessThan(1);
    expect(far('BA1')).toBeLessThan(1);
  });

  /** Puts the soldier of a squad's slot at a point. */
  const put = (state: GameState, squad: string, slot: number, x: number, y: number): void => {
    const u = state.units.find((v) => v.soldier?.squad === squad && v.soldier.slot === slot)!;
    u.x = x;
    u.y = y;
  };

  // Two knots as the careless hand left them (greenford, seeds 97 and 319), put back on the field by hand.
  it('one who has shoved those at their post a little is not held by their stepping back', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    for (const spotId of ['BI1', 'BI2']) expect(applyCommand(state, WORLD, { type: 'build', spotId, variantId: 'shieldbearers' }).ok).toBe(true);
    put(state, 'BI1', 0, 11.173, 9.125);
    put(state, 'BI1', 2, 11.177, 9.874);
    put(state, 'BI2', 0, 10.766, 9.506);
    walk(state, 20);
    expect(Math.max(...astray(state, 'BI2'))).toBeLessThan(1);
    expect(Math.max(...astray(state, 'BI1'))).toBeLessThan(1);
  });

  it('two squads that met head on in the pass, a third standing in it, come apart', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'W1', variantId: CONTENT.buildings.wall.variants[0].id }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: 'spearmen' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BA2', variantId: 'bowmen' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BA1', variantId: 'crossbowmen' }).ok).toBe(true);
    // The west bowmen on their way home from the north, the east crossbowmen on theirs from the south.
    put(state, 'BA2', 0, 11.165, 11.197);
    put(state, 'BA2', 1, 11.482, 9.597);
    put(state, 'BA2', 2, 11.018, 10.726);
    if (state.units.some((u) => u.soldier?.squad === 'BA2' && u.soldier.slot === 3)) put(state, 'BA2', 3, 12.003, 9.802);
    put(state, 'BA1', 0, 11.117, 9.998);
    put(state, 'BA1', 1, 11.624, 10.126);
    walk(state, 30);
    for (const spotId of ['BI1', 'BA1', 'BA2']) expect([spotId, Math.max(...astray(state, spotId)) < 1]).toEqual([spotId, true]);
  });

  it('one whose place is behind his own comrades at theirs gets to it (the bots\' squads sent to the far gate)', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: 'shieldbearers' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI1'], x: 29, y: 9 }).ok).toBe(true);
    // As ownermixed left them on day 4 of seed 4: two at their places, the third before them, his place behind.
    put(state, 'BI1', 0, 28.75, 8.60);
    put(state, 'BI1', 2, 28.72, 9.38);
    put(state, 'BI1', 1, 28.26, 8.96);
    walk(state, 20);
    expect(Math.max(...astray(state, 'BI1'))).toBeLessThan(1);
    const men = state.units.filter((u) => u.soldier?.squad === 'BI1');
    for (const u of men) { const p = slotOf(state, u); expect(Math.hypot(u.x - p.x, u.y - p.y)).toBeLessThan(0.05); }
  });

  it('two squads ordered to one point still stand apart, each soldier on a place of his own', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI1', variantId: 'shieldbearers' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI2', variantId: 'spearmen' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BA2', variantId: 'bowmen' }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI1', 'BI2', 'BA2'], x: 15.5, y: 12.5 }).ok).toBe(true);
    walk(state, 40);
    const men = state.units.filter((u) => u.soldier !== null);
    expect(men.length).toBeGreaterThanOrEqual(9);
    let nearest = Infinity;
    for (const a of men) for (const b of men) if (a.id < b.id) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
    // Nobody ends on another's place: the posts are set apart, and each stands on his own slot of his own post.
    expect(nearest).toBeGreaterThan(0.45);
    for (const spotId of ['BI1', 'BI2', 'BA2']) expect(Math.max(...astray(state, spotId))).toBeLessThan(1);
    const posts = ['BI1', 'BI2', 'BA2'].map((id) => state.squads[id].post);
    for (const p of posts) for (const q of posts) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(0.9);
  });
});

// The owner stands the king in a gate. Soldiers give way to the king and never he to them, so a king who
// stood still in a pass one cell wide was a gate shut to his own squads.
describe('a king who stands still in a pass', () => {
  const kingOf = (state: GameState) => state.units.find((u) => u.kind === 'king')!;
  const kingAt = (state: GameState, x: number, y: number): void => {
    kingOf(state).x = x;
    kingOf(state).y = y;
  };

  it('lets his soldiers through, and is not moved by them', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'W1', variantId: CONTENT.buildings.wall.variants[0].id }).ok).toBe(true);
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI2', variantId: 'shieldbearers' }).ok).toBe(true);
    // The pass of the west road between the two barracks' spots and the wall: cell (11, 9), the king in the middle of it.
    kingAt(state, 11.5, 9.5);
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI2'], x: 7.5, y: 9.5 }).ok).toBe(true);
    walk(state, 30);
    expect(Math.max(...astray(state, 'BI2'))).toBeLessThan(1);
    expect(applyCommand(state, WORLD, { type: 'squadHome', squads: ['BI2'] }).ok).toBe(true);
    walk(state, 30);
    expect(Math.max(...astray(state, 'BI2'))).toBeLessThan(1);
    expect([kingOf(state).x, kingOf(state).y]).toEqual([11.5, 9.5]);
  });

  it('is not stood upon: a soldier whose place the king has taken stands beside him', () => {
    const state = createGame(WORLD, { seed: 1 });
    state.gold = 1000;
    expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI2', variantId: 'shieldbearers' }).ok).toBe(true);
    const first = state.units.find((u) => u.soldier?.squad === 'BI2' && u.soldier.slot === 0)!;
    const place = { x: first.x, y: first.y };
    expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI2'], x: 22.5, y: 12.5 }).ok).toBe(true);
    walk(state, 20);
    kingAt(state, place.x, place.y);
    expect(applyCommand(state, WORLD, { type: 'squadHome', squads: ['BI2'] }).ok).toBe(true);
    walk(state, 30);
    expect([kingOf(state).x, kingOf(state).y]).toEqual([place.x, place.y]);
    // By his place and not on the king.
    expect(Math.hypot(first.x - place.x, first.y - place.y)).toBeLessThan(1);
    expect(Math.hypot(first.x - kingOf(state).x, first.y - kingOf(state).y)).toBeGreaterThan(0.3);
  });

  it('who walks is still a body to them', () => {
    // The same step twice, a soldier on his way with the king upon him: the king still, and the king walking.
    const after = (walking: boolean): { x: number; y: number } => {
      const state = createGame(WORLD, { seed: 1 });
      state.gold = 1000;
      expect(applyCommand(state, WORLD, { type: 'build', spotId: 'BI2', variantId: 'shieldbearers' }).ok).toBe(true);
      expect(applyCommand(state, WORLD, { type: 'squadHold', squads: ['BI2'], x: 22.5, y: 12.5 }).ok).toBe(true);
      walk(state, 1);
      const first = state.units.find((u) => u.soldier?.squad === 'BI2' && u.soldier.slot === 0)!;
      kingAt(state, first.x + 0.3, first.y + 0.1);
      if (walking) expect(applyCommand(state, WORLD, { type: 'move', x: 0, y: -1 }).ok).toBe(true);
      const from = { x: first.x, y: first.y };
      step(state, WORLD);
      return { x: first.x - from.x, y: first.y - from.y };
    };
    const through = after(false), shoved = after(true);
    // Through the standing king the soldier makes a full step of his own; the walking king shoves him back, west.
    // (All but a hair of it: his own squad's men beside him give him a little push.)
    expect(Math.hypot(through.x, through.y)).toBeGreaterThan((CONTENT.units.shieldbearer.speed / 30) * 0.9);
    expect(shoved.x).toBeLessThan(through.x - 0.01);
  });
});
