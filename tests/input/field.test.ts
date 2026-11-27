import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { BODY_UP, MAN_TARGET, MIN_TARGET, manReachAt, reachAt, soldierAt, spotAt } from '../../src/input/hit';
import { moveVector } from '../../src/input/keyboard';
import { readTap, type TapContext } from '../../src/input/pointer';
import { applyCommand, createGame, createWorld, soldiersOf } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');
const fresh = () => createGame(world, { seed: 1 });
const EXACT = { minW: 0, minH: 0, bodyUp: 0 };

describe('which spot a point belongs to', () => {
  it('finds a spot by its footprint, and nothing on open ground', () => {
    const state = fresh();
    expect(spotAt(state, world, 8.5, 7.5, EXACT)).toBe('M1');
    expect(spotAt(state, world, 10.5, 10.9, EXACT)).toBe('W1');
    expect(spotAt(state, world, 15.2, 5.5, EXACT)).toBe('W3');
    expect(spotAt(state, world, 16.9, 10.9, EXACT)).toBe('castle');
    expect(spotAt(state, world, 20.5, 14.5, EXACT)).toBeNull();
    expect(spotAt(state, world, 9.01, 7.5, EXACT)).toBeNull();
  });

  it('widens a spot to the least size a finger needs', () => {
    const state = fresh();
    // On a phone a cell is about 47 by 35 points: a spot of one cell is lower than 48 points.
    const reach = reachAt(47.3, 35.5);
    expect(reach.minW * 47.3).toBeCloseTo(MIN_TARGET, 9);
    expect(reach.minH * 35.5).toBeCloseTo(MIN_TARGET, 9);
    expect(spotAt(state, world, 8.5, 6.9, reach)).toBe('M1');
    expect(spotAt(state, world, 8.5, 6.9, EXACT)).toBeNull();
    // On the laptop a cell is larger than the least target, and nothing is widened.
    const big = reachAt(85.7, 64.3);
    expect(big.minW).toBeLessThan(1);
    expect(spotAt(state, world, 8.5, 6.9, { ...big, bodyUp: 0 })).toBeNull();
  });

  it('gives a point between two spots to the nearer one', () => {
    const state = fresh();
    const wide = { minW: 3, minH: 3, bodyUp: 0 };
    // T2 is at (13, 11) and the castle at (15, 9), two cells wide: near each other.
    expect(spotAt(state, world, 14.4, 11.2, wide)).toBe('T2');
    expect(spotAt(state, world, 14.9, 10.6, wide)).toBe('castle');
  });

  it('answers to the body of a standing building above its footprint', () => {
    const state = fresh();
    const reach = { minW: 0, minH: 0, bodyUp: 0.7 };
    expect(spotAt(state, world, 18.5, 6.6, reach)).toBeNull();
    state.gold = 100;
    expect(applyCommand(state, world, { type: 'build', spotId: 'T1', variantId: 'arrowtower' }).ok).toBe(true);
    expect(spotAt(state, world, 18.5, 6.6, reach)).toBe('T1');
    expect(spotAt(state, world, 18.5, 6.2, reach)).toBeNull();
    // The castle stands from the start.
    expect(spotAt(state, world, 16, 8.5, reach)).toBe('castle');
  });
});

describe('what a tap means', () => {
  const tap = (over: Partial<TapContext>): TapContext => ({
    phase: 'day', selection: [], x: 3.5, y: 4.5, spotId: null, spotIsBarracks: false, spotCore: false, onKing: false, squad: null, squadClear: false, ...over,
  });

  it('opens the card of a spot or a building by day, with no squad chosen', () => {
    expect(readTap(tap({ spotId: 'T1' }))).toEqual({ type: 'card', spotId: 'T1' });
    expect(readTap(tap({ spotId: 'castle' }))).toEqual({ type: 'card', spotId: 'castle' });
  });

  it('does nothing on open ground, and nothing at all by night without a squad', () => {
    expect(readTap(tap({}))).toEqual({ type: 'none' });
    expect(readTap(tap({ phase: 'night', spotId: 'T1' }))).toEqual({ type: 'none' });
    expect(readTap(tap({ phase: 'night' }))).toEqual({ type: 'none' });
  });

  it('gives an order when a squad is chosen, by day and by night, and opens no card', () => {
    for (const phase of ['day', 'night'] as const) {
      expect(readTap(tap({ phase, selection: ['BI1'] }))).toEqual({ type: 'squadHold', x: 3.5, y: 4.5 });
      expect(readTap(tap({ phase, selection: ['BI1'], onKing: true }))).toEqual({ type: 'squadFollow' });
      expect(readTap(tap({ phase, selection: ['BI1'], spotId: 'BI1', spotIsBarracks: true }))).toEqual({ type: 'squadHome' });
      // Another building, or an empty spot, is a place to hold like any other.
      expect(readTap(tap({ phase, selection: ['BI1'], spotId: 'T1' }))).toEqual({ type: 'squadHold', x: 3.5, y: 4.5 });
      expect(readTap(tap({ phase, selection: ['BI1'], spotId: 'BA1', spotIsBarracks: true }))).toEqual({ type: 'squadHold', x: 3.5, y: 4.5 });
    }
  });

  it('on a soldier chooses his squad, by day and by night, as its badge does', () => {
    for (const phase of ['day', 'night'] as const) {
      expect(readTap(tap({ phase, squad: 'BI1' }))).toEqual({ type: 'select', squad: 'BI1' });
      expect(readTap(tap({ phase, squad: 'BI1', squadClear: true }))).toEqual({ type: 'select', squad: 'BI1' });
    }
  });

  it('with a building under the soldier: the building by day unless the press is clearly on the man, the soldier by night', () => {
    expect(readTap(tap({ spotId: 'T1', squad: 'BI1' }))).toEqual({ type: 'card', spotId: 'T1' });
    expect(readTap(tap({ spotId: 'T1', squad: 'BI1', squadClear: true }))).toEqual({ type: 'select', squad: 'BI1' });
    expect(readTap(tap({ phase: 'night', spotId: 'T1', squad: 'BI1' }))).toEqual({ type: 'select', squad: 'BI1' });
    // A press on the plot itself is the building's by day, however near a man: the men stand at their houses.
    expect(readTap(tap({ spotId: 'BI1', spotIsBarracks: true, spotCore: true, squad: 'BI1', squadClear: true }))).toEqual({ type: 'card', spotId: 'BI1' });
    expect(readTap(tap({ phase: 'night', spotId: 'BI1', spotCore: true, squad: 'BI1', squadClear: true }))).toEqual({ type: 'select', squad: 'BI1' });
  });

  it('with a squad chosen: a soldier of another squad switches to it, the ground and the squad\'s own men are a place to hold', () => {
    for (const phase of ['day', 'night'] as const) {
      // Clearly on a man of another squad: that squad, and no order is given.
      expect(readTap(tap({ phase, selection: ['BI1'], squad: 'BA1', squadClear: true }))).toEqual({ type: 'select', squad: 'BA1' });
      // Beside him only: the ground, as before.
      expect(readTap(tap({ phase, selection: ['BI1'], squad: 'BA1' }))).toEqual({ type: 'squadHold', x: 3.5, y: 4.5 });
      // A man of the squad chosen is no obstacle to sending it where he stands.
      expect(readTap(tap({ phase, selection: ['BI1'], squad: 'BI1', squadClear: true }))).toEqual({ type: 'squadHold', x: 3.5, y: 4.5 });
      // With several chosen a press on a man of one of them narrows the choice to his squad.
      expect(readTap(tap({ phase, selection: ['BI1', 'BA1'], squad: 'BA1', squadClear: true }))).toEqual({ type: 'select', squad: 'BA1' });
      // The king still means «за мной», and the squad's own house «домой».
      expect(readTap(tap({ phase, selection: ['BI1'], onKing: true, squad: 'BA1', squadClear: true }))).toEqual({ type: 'squadFollow' });
      expect(readTap(tap({ phase, selection: ['BI1'], spotId: 'BI1', spotIsBarracks: true }))).toEqual({ type: 'squadHome' });
    }
  });

  it('means nothing once the battle is over', () => {
    expect(readTap(tap({ phase: 'won', squad: 'BI1', squadClear: true }))).toEqual({ type: 'none' });
    expect(readTap(tap({ phase: 'won', spotId: 'T1' }))).toEqual({ type: 'none' });
    expect(readTap(tap({ phase: 'lost', selection: ['BI1'] }))).toEqual({ type: 'none' });
  });
});

describe('the keys of movement', () => {
  const held = (...codes: string[]) => moveVector(new Set(codes));

  it('reads WASD and the arrows by where the keys are', () => {
    expect(held('KeyW')).toEqual({ x: 0, y: -1 });
    expect(held('ArrowUp')).toEqual({ x: 0, y: -1 });
    expect(held('KeyS')).toEqual({ x: 0, y: 1 });
    expect(held('KeyA')).toEqual({ x: -1, y: 0 });
    expect(held('ArrowRight')).toEqual({ x: 1, y: 0 });
    expect(held()).toEqual({ x: 0, y: 0 });
  });

  it('keeps a diagonal to length 1', () => {
    const v = held('KeyW', 'KeyD');
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 12);
    expect(v.x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(v.y).toBeCloseTo(-Math.SQRT1_2, 12);
  });

  it('cancels opposite keys out, and counts two keys for one direction once', () => {
    expect(held('KeyA', 'KeyD')).toEqual({ x: 0, y: 0 });
    expect(held('KeyW', 'ArrowUp')).toEqual({ x: 0, y: -1 });
    expect(held('KeyA', 'ArrowRight', 'KeyS')).toEqual({ x: 0, y: 1 });
  });

  it('ignores every other key', () => {
    expect(held('Space', 'KeyQ', 'Enter')).toEqual({ x: 0, y: 0 });
  });

  it('gives directions the game accepts', () => {
    const state = fresh();
    for (const codes of [['KeyW'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], []]) {
      const v = held(...codes);
      expect(applyCommand(state, world, { type: 'move', x: v.x, y: v.y }).ok).toBe(true);
    }
  });
});

describe('which soldier a point belongs to', () => {
  const CELL = { w: 64, h: 48 };
  const withSquads = () => {
    const state = fresh();
    state.gold = 500;
    expect(applyCommand(state, world, { type: 'build', spotId: 'BI1', variantId: 'spearmen' }).ok).toBe(true);
    expect(applyCommand(state, world, { type: 'build', spotId: 'BA1', variantId: 'bowmen' }).ok).toBe(true);
    return state;
  };

  it('is the nearest living man of the player\'s within reach, by the middle of his body', () => {
    const state = withSquads();
    const man = soldiersOf(state, 'BI1')[0];
    const reach = manReachAt(CELL.w, false);
    const on = soldierAt(state, man.x, man.y - BODY_UP, CELL, reach);
    expect(on).toMatchObject({ squad: 'BI1', clear: true });
    expect(on!.d).toBeCloseTo(0, 9);
    // Far from everybody: nobody.
    expect(soldierAt(state, 0.5, 0.5, CELL, reach)).toBeNull();
    // A fallen man answers to nothing.
    for (const s of soldiersOf(state, 'BI1')) s.hp = 0;
    expect(soldierAt(state, man.x, man.y - BODY_UP, CELL, reach)?.squad ?? null).not.toBe('BI1');
  });

  it('tells a press clearly on the man from one beside him', () => {
    const state = withSquads();
    // One man alone, so that no neighbour is nearer.
    const [man, ...rest] = soldiersOf(state, 'BA1');
    for (const s of [...rest, ...soldiersOf(state, 'BI1')]) s.hp = 0;
    const reach = manReachAt(CELL.w, false);
    const beside = (reach.clear + reach.near) / 2 / CELL.w;
    expect(soldierAt(state, man.x + beside, man.y - BODY_UP, CELL, reach)).toMatchObject({ squad: 'BA1', clear: false });
    expect(soldierAt(state, man.x + (reach.near + 1) / CELL.w, man.y - BODY_UP, CELL, reach)).toBeNull();
  });

  it('is generous under a finger: a man answers to a circle as wide as a touch target, however small he is drawn', () => {
    const small = manReachAt(24, true);
    expect(small.near * 2).toBeGreaterThanOrEqual(MAN_TARGET);
    expect(small.clear).toBeLessThan(small.near);
    // A mouse needs no more than the body.
    expect(manReachAt(24, false).near).toBeLessThan(small.near);
    // Drawn large, the body itself is wider than the least target.
    expect(manReachAt(120, true).near * 2).toBeGreaterThan(MAN_TARGET);
  });
});
