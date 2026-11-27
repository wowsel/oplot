import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, buildingAt, createGame, createWorld, incomeOf, price, squadReport, type GameState } from '../../src/sim';
import { pillOf, pillsOf, spread, type Box } from '../../src/ui/hud/pills';

const world = createWorld(CONTENT, 'greenford');
const fresh = (gold = 2000): GameState => {
  const s = createGame(world, { seed: 5 });
  s.gold = gold;
  return s;
};
const ok = (state: GameState, cmd: Parameters<typeof applyCommand>[2]): void => {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
};

describe('the notes over the buildings', () => {
  it('are one for each building, the castle first, and none for an empty spot', () => {
    const s = fresh();
    expect(pillsOf(s, world).map((p) => p.spotId)).toEqual(['castle']);
    expect(pillOf(s, world, 'T1')).toBeNull();
    ok(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    ok(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    const ids = pillsOf(s, world).map((p) => p.spotId);
    expect(ids[0]).toBe('castle');
    expect([...ids].sort()).toEqual(['BI1', 'T1', 'castle']);
  });

  it('name the variant, the level, and the price of the next level as the game takes it', () => {
    const s = fresh();
    ok(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    const b = buildingAt(s, 'T1')!;
    const p = pillOf(s, world, 'T1')!;
    expect(p.nameKey).toBe('variant.arrowtower.name');
    expect(p.level).toBe(1);
    expect(p.maxLevel).toBe(3);
    expect(p.next).toEqual({ cost: price(s, world, b.kind, 2, b.variantId), short: true });
    expect(pillOf(s, world, 'castle')!.nameKey).toBe('building.castle');
  });

  it('grey the price when gold is short or the castle is too low, and say the top is the top', () => {
    const s = fresh();
    ok(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    // The castle of the first level lets nothing go to the second.
    expect((pillOf(s, world, 'M1')!.next as { short: boolean }).short).toBe(true);
    const castle = pillOf(s, world, 'castle')!.next as { cost: number; short: boolean };
    expect(castle.short).toBe(false);
    s.gold = castle.cost - 1;
    expect((pillOf(s, world, 'castle')!.next as { short: boolean }).short).toBe(true);
    buildingAt(s, 'M1')!.level = 3;
    expect(pillOf(s, world, 'M1')!.next).toBe('max');
  });

  it('give a squad house its squad and a mill its income, and no price by night', () => {
    const s = fresh();
    ok(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    ok(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    const report = squadReport(s, world, 'BI1')!;
    expect(pillOf(s, world, 'BI1')!.squad).toEqual({ alive: report.alive, size: report.size });
    expect(pillOf(s, world, 'BI1')!.income).toBeNull();
    const mill = pillOf(s, world, 'M1')!;
    expect(mill.squad).toBeNull();
    const income = incomeOf(s, world, buildingAt(s, 'M1')!);
    expect(mill.income).toBe(income > 0 ? income : null);
    ok(s, { type: 'startNight' });
    expect(pillOf(s, world, 'BI1')!.next).toBeNull();
    expect(pillOf(s, world, 'castle')!.next).toBeNull();
  });

  it('a building in ruins says so and offers nothing', () => {
    const s = fresh();
    ok(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    buildingAt(s, 'T1')!.hp = 0;
    expect(pillOf(s, world, 'T1')).toMatchObject({ ruined: true, next: null, squad: null, income: null });
  });
});

describe('where the notes go', () => {
  const BOUNDS = { w: 800, h: 400 };
  const overlap = (a: { left: number; top: number }, b: { left: number; top: number }, w: number, h: number): boolean =>
    a.left < b.left + w && b.left < a.left + w && a.top < b.top + h && b.top < a.top + h;

  it('stand on their points when there is room: the middle of the lower edge', () => {
    const boxes: Box[] = [{ id: 'a', x: 200, y: 200, w: 100, h: 36 }, { id: 'b', x: 500, y: 200, w: 100, h: 36 }];
    expect(spread(boxes, BOUNDS)).toEqual([{ id: 'a', left: 150, top: 164 }, { id: 'b', left: 450, top: 164 }]);
  });

  it('are moved apart when they would lie on one another, and stay in the answer in the order asked', () => {
    const boxes: Box[] = [];
    for (let i = 0; i < 8; i += 1) boxes.push({ id: `p${i}`, x: 300 + i * 12, y: 220 + (i % 3) * 5, w: 110, h: 36 });
    const out = spread(boxes, BOUNDS);
    expect(out.map((o) => o.id)).toEqual(boxes.map((b) => b.id));
    for (let i = 0; i < out.length; i += 1) for (let j = i + 1; j < out.length; j += 1) expect(overlap(out[i], out[j], 110, 36), `${i} on ${j}`).toBe(false);
  });

  it('are kept on the screen', () => {
    const out = spread([{ id: 'a', x: 5, y: 10, w: 100, h: 36 }, { id: 'b', x: 795, y: 399, w: 100, h: 36 }], BOUNDS);
    for (const o of out) {
      expect(o.left).toBeGreaterThanOrEqual(0);
      expect(o.left + 100).toBeLessThanOrEqual(BOUNDS.w);
      expect(o.top).toBeGreaterThanOrEqual(0);
      expect(o.top + 36).toBeLessThanOrEqual(BOUNDS.h);
    }
  });

  it('one pushed off the top goes under instead', () => {
    const out = spread([{ id: 'low', x: 400, y: 45, w: 100, h: 36 }, { id: 'high', x: 410, y: 40, w: 100, h: 36 }], BOUNDS);
    expect(overlap(out[0], out[1], 100, 36)).toBe(false);
    for (const o of out) expect(o.top).toBeGreaterThanOrEqual(0);
  });
});
