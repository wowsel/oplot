import { describe, expect, it } from 'vitest';
import { isOpen, squadReport } from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, nightWith, order, post, refused, run, squad } from '../squads/helpers';

const places = (x: number, y: number) => [[x - 0.35, y - 0.35], [x + 0.35, y - 0.35], [x - 0.35, y + 0.35], [x + 0.35, y + 0.35]];

describe('an order to hold a point', () => {
  it('moves the squad\'s post there, and the soldiers walk to it and stay', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    s.events = [];
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 9.5, y: 9.5 }]);
    run(s, 6);
    expect(squad(s, 'BI1').map(at)).toEqual(places(9.5, 9.5));
  });

  it('is refused for squads that do not exist, for no squads and for a squad named twice', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    // Soldiers that belong to no barracks take no orders.
    s.squads.militia = { post: { x: 12.5, y: 10.5 }, mode: 'hold' };
    const before = JSON.stringify(s);
    for (const squads of [['BI2'], ['T1'], ['nowhere'], ['constructor'], ['militia'], [], ['BI1', 'BI1'], ['BI1', 'BI2']]) {
      refused(s, { type: 'squadHold', squads, x: 9.5, y: 9.5 }, 'unknown-squad');
      refused(s, { type: 'squadHome', squads }, 'unknown-squad');
    }
    refused(s, { type: 'squadHold', squads: 'BI1' as unknown as string[], x: 9.5, y: 9.5 }, 'unknown-squad');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('is refused for a point where nobody can stand', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    const before = JSON.stringify(s);
    const bad: [number, number][] = [[NaN, 5], [5, Infinity], [-0.5, 5], [26.2, 5], [5, 15.5], [7.5, 4.5], [5.5, 14.5], [12.5, 7.5], [15.5, 5.5], [5.5, 9.5]];
    for (const [x, y] of bad) refused(s, { type: 'squadHold', squads: ['BI1'], x, y }, 'bad-point');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('on a wall or on a spot for a building is taken for the open cell nearest to it, on the castle\'s side', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'W1:wall']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 7.5, y: 7.5 });    // the middle of the west pass
    expect(s.squads.BI1.post).toEqual({ x: 8.5, y: 7.5 });               // behind the wall, not in it
    run(s, 8);
    expect(squad(s, 'BI1').map(at)).toEqual(places(8.5, 7.5));           // the whole squad on one side
    order(s, { type: 'squadHold', squads: ['BI1'], x: 10.5, y: 9.5 });   // the spot of the tower T2, not built
    expect(s.squads.BI1.post).toEqual({ x: 11.5, y: 9.5 });
  });

  it('is refused once the battle is over', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    s.phase = 'lost';
    refused(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 }, 'wrong-phase');
    refused(s, { type: 'squadHome', squads: ['BI1'] }, 'wrong-phase');
  });

  it('puts the blades at the point and the shooters a row behind them, away from the gate, whoever was named first', () => {
    // Plan 13: squads sent together used to stand around the point in the order they were named.
    for (const squads of [['BA2', 'BI1', 'BI2'], ['BI2', 'BA2', 'BI1'].reverse()]) {
      const s = battle();
      build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
      order(s, { type: 'squadHold', squads, x: 4.5, y: 12.5 });
      // The west road runs along y = 7.5 and its gate is to the west: the row lies north to south, behind is east.
      const first = squads.filter((id) => id !== 'BA2')[0], second = squads.filter((id) => id !== 'BA2')[1];
      expect(s.squads[first].post).toEqual({ x: 4.5, y: 12.5 });
      expect(s.squads[second].post.x).toBeCloseTo(4.5);
      expect(Math.abs(s.squads[second].post.y - 12.5)).toBeCloseTo(1.6);
      expect(s.squads.BA2.post.x).toBeCloseTo(6.1);
      expect(s.squads.BA2.post.y).toBeCloseTo(12.5);
    }
  });

  it('never puts a squad across a rock, a hedge or a wall from the point: it takes another side', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'W1:wall']);
    const open = (id: string): void => { const p = s.squads[id].post; expect(isOpen(WORLD, p.x, p.y), `${id} at ${p.x}, ${p.y}`).toBe(true); };
    // East of the point is a rock: the shooters' row behind the blades cannot be there.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 5.9, y: 4.5 });
    expect(s.squads.BI1.post).toEqual({ x: 5.9, y: 4.5 });
    expect(s.squads.BA2.post.x).toBeLessThan(6);
    open('BA2');
    // East is the yard beyond the rocks.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 6.5, y: 9.5 });
    expect(s.squads.BI1.post).toEqual({ x: 6.5, y: 9.5 });
    expect(s.squads.BA2.post.x).toBeLessThan(7);
    open('BA2');
    // By the pass: east is beyond the wall.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 6.5, y: 7.5 });
    expect(s.squads.BI1.post).toEqual({ x: 6.5, y: 7.5 });
    expect(s.squads.BA2.post.x).toBeLessThan(7);
    open('BA2');
  });

  it('holds by night too: the squad fights around its new post and leaves its old one alone', () => {
    const s = nightWith(['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 4.5, y: 12.5 });
    run(s, 3);
    expect(squad(s, 'BI1').map(at)).toEqual(places(4.5, 12.5));
    const far = post(s, 'ram', 4.5, 7.5);                 // by the old post: 5 cells from the new one
    far.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
    const near = post(s, 'ram', 4.5, 10.5);
    near.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === near.id)).toBe(true);
  });

  it('is remembered: in the morning the fallen are back at the post the squad was given, not at the barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    run(s, 6);
    emptyNight(s);
    squad(s, 'BI1')[1].hp = 0;
    s.spawns = [];
    foe(s, 'marauder', 'east', 1).hp = 0;
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    expect(squad(s, 'BI1').map(at)).toEqual(places(9.5, 9.5));
  });

  it('gives way to a building: a post that is built over or repaired over moves to the nearest open cell', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'R1:goldmine']);
    s.squads.BI1.post = { x: 10.5, y: 9.5 };                             // the spot of the tower T2, as an old save may have it
    build(s, ['T2:arrowtower']);
    expect(s.squads.BI1.post).toEqual({ x: 10.5, y: 8.5 });
    run(s, 8);
    expect(squad(s, 'BI1').map(at)).toEqual(places(10.5, 8.5));
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    s.squads.BI1.post = { x: 2.5, y: 6.5 };                              // on the ruin of the mine
    order(s, { type: 'repair', spotId: 'R1' });
    expect(s.squads.BI1.post).toEqual({ x: 2.5, y: 5.5 });
  });
});

describe('an order to go back to the barracks', () => {
  it('returns the post to its place beside the barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    s.events = [];
    order(s, { type: 'squadHome', squads: ['BI1'] });
    expect(s.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 4.5, y: 8.5 }]);
  });
});

describe('the report on a squad', () => {
  it('says who its soldiers are, how many of them stand, and what the squad is doing', () => {
    const s = nightWith(['BI1:spearmen', 'T1:arrowtower']);
    expect(squadReport(s, WORLD, 'BI1')).toEqual({ unit: 'spearman', size: 4, alive: 4, mode: 'hold', fighting: false });
    squad(s, 'BI1')[0].hp = 0;
    const m = post(s, 'ram', 4.5, 7.0);
    m.cooldown = 100000;
    run(s, 0.5);
    expect(squadReport(s, WORLD, 'BI1')).toEqual({ unit: 'spearman', size: 4, alive: 3, mode: 'hold', fighting: true });
    expect(squadReport(s, WORLD, 'T1')).toBeNull();
    expect(squadReport(s, WORLD, 'BI2')).toBeNull();
    expect(squadReport(s, WORLD, 'constructor')).toBeNull();
  });
});
