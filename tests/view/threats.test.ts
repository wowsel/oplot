import { describe, expect, it } from 'vitest';
import { edgeBox, edgeMarks, inBox, stackPlates, toEdge } from '../../src/view/threats';

const box = edgeBox({ w: 844, h: 390 }, { top: 60, side: 20, bottom: 20 });

describe('marks at the edge of the screen', () => {
  it('are put inside the edges, clear of the top panel', () => {
    expect(box).toEqual({ left: 20, top: 60, right: 824, bottom: 370 });
    expect(inBox({ x: 400, y: 200 }, box)).toBe(true);
    expect(inBox({ x: 400, y: 40 }, box)).toBe(false);
    expect(inBox({ x: 830, y: 200 }, box)).toBe(false);
  });

  it('sit where the way from the middle of the screen to the point crosses the edge', () => {
    const cy = (60 + 370) / 2;
    const right = toEdge({ x: 2000, y: cy }, box);
    expect(right.x).toBe(824);
    expect(right.y).toBeCloseTo(cy, 9);
    expect(right.angle).toBeCloseTo(0, 9);
    const left = toEdge({ x: -500, y: cy }, box);
    expect(left.x).toBe(20);
    expect(Math.abs(left.angle)).toBeCloseTo(Math.PI, 9);
    const up = toEdge({ x: 422, y: -900 }, box);
    expect(up.y).toBe(60);
    expect(up.x).toBeCloseTo(422, 9);
    expect(up.angle).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('stay on the edge for a point off a corner', () => {
    const e = toEdge({ x: 5000, y: 5000 }, box);
    expect(e.x <= 824 && e.y <= 370).toBe(true);
    expect(e.x === 824 || e.y === 370).toBe(true);
  });

  it('are not made for what is in sight', () => {
    expect(edgeMarks([{ x: 100, y: 100 }, { x: 800, y: 300 }], box, 50)).toEqual([]);
  });

  it('stand one for a bunch, counting it', () => {
    const marks = edgeMarks([{ x: -100, y: 200 }, { x: -140, y: 215 }, { x: -90, y: 230 }, { x: 1500, y: 215 }], box, 50);
    expect(marks).toHaveLength(2);
    const west = marks.find((m) => m.x === 20)!;
    const east = marks.find((m) => m.x === 824)!;
    expect(west.count).toBe(3);
    expect(east.count).toBe(1);
    expect(Math.cos(west.angle)).toBeLessThan(-0.9);
    expect(Math.cos(east.angle)).toBeGreaterThan(0.9);
  });

  it('stay apart for bunches far from each other on the same edge', () => {
    const marks = edgeMarks([{ x: -100, y: 80 }, { x: -100, y: 360 }], box, 50);
    expect(marks).toHaveLength(2);
    expect(marks.every((m) => m.count === 1)).toBe(true);
  });
});

describe('plates at the gates', () => {
  const over = (a: { x0: number; y0: number; w: number; h: number }, b: typeof a): boolean =>
    a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w && a.y0 < b.y0 + b.h && b.y0 < a.y0 + a.h;

  it('are stacked where two gates lie side by side, and left alone where they do not touch', () => {
    const plates = [{ x0: 300, y0: 70, w: 120, h: 34 }, { x0: 360, y0: 72, w: 120, h: 34 }, { x0: 700, y0: 70, w: 100, h: 34 }];
    stackPlates(plates, 60, 386);
    expect(plates[0]).toEqual({ x0: 300, y0: 70, w: 120, h: 34 });
    expect(plates[1].y0).toBe(70 + 34 + 4);
    expect(plates[2].y0).toBe(70);
    for (let i = 0; i < plates.length; i += 1) for (let j = 0; j < i; j += 1) expect(over(plates[i], plates[j])).toBe(false);
  });

  it('go up where the screen ends below, and three in one place make a column', () => {
    const low = [{ x0: 10, y0: 350, w: 100, h: 34 }, { x0: 40, y0: 350, w: 100, h: 34 }, { x0: 60, y0: 348, w: 100, h: 34 }];
    stackPlates(low, 60, 386);
    for (const p of low) expect(p.y0 + p.h).toBeLessThanOrEqual(386);
    for (let i = 0; i < low.length; i += 1) for (let j = 0; j < i; j += 1) expect(over(low[i], low[j])).toBe(false);
  });
});
