import { describe, expect, it } from 'vitest';
import { at, battle, build, king, order, put, run, squad } from './helpers';

describe('soldiers off their places', () => {
  it('walk back by day, at their own pace, and stand still once there', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    a.x = 4.15; a.y = 4.15;                               // 4 cells north
    run(s, 1);
    expect(a.y).toBeCloseTo(4.15 + 2.1, 1);
    run(s, 2);
    expect(at(a)).toEqual([4.15, 8.15]);
    const before = squad(s, 'BI1').map(at);
    run(s, 1);
    expect(squad(s, 'BI1').map(at)).toEqual(before);
  });

  it('go through their own wall and round a building in the way', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'W1:wall', 'T3:arrowtower']);
    const [a, b] = squad(s, 'BI1');
    a.x = 9.5; a.y = 7.5;                                 // in the yard, behind the wall
    b.x = 3.5; b.y = 10.5;                                // south of the tower on T3: the tower is in the way
    run(s, 5);
    expect(at(a)).toEqual([4.15, 8.15]);
    expect(at(b)).toEqual([4.85, 8.15]);
  });

  it('make room for the king who walks through them, and close up again', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 4.5, 7.2);
    order(s, { type: 'move', x: 0, y: 1 });
    run(s, 0.6);
    order(s, { type: 'move', x: 0, y: 0 });
    expect(king(s).y).toBeGreaterThan(8.5);
    put(s, 13, 9.5);
    run(s, 2);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
  });
});
