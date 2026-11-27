import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, KING_ID, damageUnit, type GameEvent } from '../../src/sim';
import { WORLD, battle, emptyNight, foe, king, order, put, run } from './helpers';

const blowsOn = (events: GameEvent[], unitId: number) =>
  events.filter((e) => e.type === 'unitStruck' && e.unitId !== KING_ID && e.targetIds.includes(unitId)).length;
const attacksOn = (events: GameEvent[], spotId: string) => events.filter((e) => e.type === 'unitAttacked' && e.spotId === spotId).length;

/** A night with a king who does not fight back: his blows are put off for a long time. */
function night() {
  const s = battle();
  emptyNight(s);
  return s;
}
const peaceful = (s: ReturnType<typeof battle>) => { king(s).cooldown = 100000; };

describe('raiders and the king', () => {
  it('go for him when he is within 3 cells, and strike him: a marauder takes 5 a blow', () => {
    const s = night();
    put(s, 6.5, 9.5);                                     // 2 cells off the west lane
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 5);              // at (5.5, 7.5): 2.2 cells from him
    const events = run(s, 3);
    expect(m.enemy).toMatchObject({ mode: 'chase', targetUnit: KING_ID, targetSpot: null });
    expect(blowsOn(events, KING_ID)).toBeGreaterThan(0);
    expect(200 - king(s).hp).toBe(5 * blowsOn(events, KING_ID));
    expect(events.find((e) => e.type === 'unitHit' && e.unitId === KING_ID)).toMatchObject({ source: { unitId: m.id, via: 'attack' } });
  });

  it('pass him by when he is further than 3 cells', () => {
    const s = night();
    put(s, 6.5, 11);                                      // 3.5 cells off the lane
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 4);
    run(s, 4);
    expect(m.enemy!.targetUnit).toBeNull();
    expect(m.x).toBeGreaterThan(9);
    expect(king(s).hp).toBe(200);
  });

  it('let him go once he is more than 4 cells away, return to the lane and go on to the castle', () => {
    const s = night();
    put(s, 6.5, 9.5);
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 5);
    run(s, 0.5);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    put(s, 6.5, 13.5);                                    // he steps away, faster than a marauder walks
    run(s, 1 / 30);
    expect(m.enemy!.targetUnit).toBeNull();
    expect(m.enemy!.mode).not.toBe('chase');
    const events = run(s, 12);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
  });

  it('chase him for as long as he stays near, without being taken for stuck', () => {
    const s = night();
    put(s, 4.5, 9.5);
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 2);
    // He walks away at a marauder's pace, round and round the west field, never further than 3 cells.
    const events: GameEvent[] = [];
    for (let i = 0; i < 12 * 30; i += 1) {
      const dx = king(s).x - m.x, dy = king(s).y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      const near = d < 2.2;
      // Away from the marauder while it is near, across its way otherwise; turned back from the edges.
      let x = near ? dx / d : -dy / d, y = near ? dy / d : dx / d;
      if (king(s).x < 1.5) x = 1; if (king(s).x > 5.5) x = -1;
      if (king(s).y < 4.5) y = 1; if (king(s).y > 12.5) y = -1;
      order(s, { type: 'move', x: x * 0.47, y: y * 0.47 });   // 1.6 cells a second
      events.push(...run(s, 1 / 30));
    }
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    expect(m.enemy).toMatchObject({ targetUnit: KING_ID, stuckRetried: false });
  });

  it('turn from a wall they are breaking to the king who comes up to them', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    emptyNight(s);
    put(s, 2.5, 12.5);
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 5.4);
    expect(attacksOn(run(s, 2), 'W1')).toBeGreaterThan(0);
    put(s, 5.5, 9);
    const events = run(s, 3);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    expect(blowsOn(events, KING_ID)).toBeGreaterThan(0);
  });

  it('leave him alone behind a standing wall, and keep at the wall', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    emptyNight(s);
    put(s, 8.5, 7.5);                                     // right behind the wall, 2.5 cells from the marauder
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 5.4);
    const events = run(s, 4);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'W1' });
    expect(attacksOn(events, 'W1')).toBeGreaterThanOrEqual(3);
    expect(king(s).hp).toBe(200);
  });

  it('follow him in and out of their reach as he steps into the wall and back behind it', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    emptyNight(s);
    put(s, 8.5, 7.5);
    peaceful(s);
    const m = foe(s, 'marauder', 'west', 5.4);
    expect(attacksOn(run(s, 2), 'W1')).toBeGreaterThan(0);
    put(s, 7.3, 7.5);                                     // into the wall
    expect(blowsOn(run(s, 2), KING_ID)).toBeGreaterThan(0);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    put(s, 8.5, 7.5);                                     // and back behind it
    const after = run(s, 3);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'W1' });
    expect(attacksOn(after, 'W1')).toBeGreaterThanOrEqual(2);
    expect(blowsOn(after.slice(30), KING_ID)).toBe(0);
  });

  it('reach him when he stands inside the wall itself', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    emptyNight(s);
    put(s, 7.3, 7.5);
    peaceful(s);
    foe(s, 'marauder', 'west', 5.4);
    const events = run(s, 3);
    expect(blowsOn(events, KING_ID)).toBeGreaterThan(0);
  });

  it('kill him, and the hand is named', () => {
    const s = battle();
    emptyNight(s);
    put(s, 8.5, 7.5);
    king(s).hp = 10;
    const chief = foe(s, 'chief', 'west', 7);
    const events = run(s, 1);
    expect(events.find((e) => e.type === 'unitDied')).toMatchObject({ unitId: KING_ID, source: { unitId: chief.id, via: 'attack' } });
    expect(events.find((e) => e.type === 'kingFell')).toEqual({ type: 'kingFell', source: { unitId: chief.id, via: 'attack' } });
  });

  it('go back to their business when he falls', () => {
    const s = night();
    put(s, 6.5, 8.5);
    peaceful(s);
    king(s).hp = 5;
    const m = foe(s, 'marauder', 'west', 5);
    const events = run(s, 3);
    expect(events.some((e) => e.type === 'kingFell')).toBe(true);
    expect(m.enemy!.targetUnit).toBeNull();
    expect(attacksOn(run(s, 6), CASTLE_SPOT)).toBeGreaterThan(0);   // before the king is back
  });
});

describe('the chief', () => {
  it('strikes everyone around the one he goes for: 40 each', () => {
    const s = night();
    put(s, 6.5, 8.5);
    peaceful(s);
    // A second man beside the king, and a third out of the blow's reach.
    const beside = { ...king(s), id: 901, x: 7.3, y: 8.5, effects: [] };
    const apart = { ...king(s), id: 902, x: 6.5, y: 10.6, effects: [] };
    s.units.push(beside, apart);
    foe(s, 'chief', 'west', 5.6);
    const events = run(s, 0.5);
    const blow = events.find((e) => e.type === 'unitStruck' && e.unitId !== KING_ID) as Extract<GameEvent, { type: 'unitStruck' }>;
    expect([...blow.targetIds].sort()).toEqual([KING_ID, 901]);
    expect(king(s).hp).toBe(160);
    expect(beside.hp).toBe(160);
    expect(apart.hp).toBe(200);
  });
});

describe('hounds and rams', () => {
  it('a hound runs past the king, and runs on when he has hurt it: his blade does not draw', () => {
    const s = night();
    put(s, 6.5, 8.5);
    peaceful(s);
    const h = foe(s, 'hound', 'west', 5);
    run(s, 0.3);
    expect(h.enemy!.targetUnit).toBeNull();
    damageUnit(s, WORLD, h.id, 1, 'normal', { unitId: KING_ID, via: 'attack' });
    expect(h.enemy!.provokedBy).toBeNull();
    const events = run(s, 1);
    expect(h.enemy!.targetUnit).toBeNull();
    expect(blowsOn(events, KING_ID)).toBe(0);
  });

  it('a hound drawn on him that lost him forgets the grudge: it does not turn on him again unless drawn again', () => {
    const s = night();
    put(s, 6.5, 8.5);
    peaceful(s);
    const h = foe(s, 'hound', 'west', 5);
    // As a blow of a weapon that draws leaves it: the king named as the one to turn on.
    h.enemy!.provokedBy = KING_ID;
    run(s, 0.2);
    expect(h.enemy!.targetUnit).toBe(KING_ID);
    put(s, 6.5, 13.5);                                    // out of its leash
    run(s, 1 / 30);
    expect(h.enemy).toMatchObject({ targetUnit: null, provokedBy: null });
    put(s, h.x + 1, h.y + 1);                             // right beside it again
    run(s, 0.5);
    expect(h.enemy!.targetUnit).toBeNull();
  });

  it('a hound hurt by something else does not blame the king', () => {
    const s = night();
    put(s, 6.5, 8.5);
    peaceful(s);
    const h = foe(s, 'hound', 'west', 5);
    damageUnit(s, WORLD, h.id, 1, 'normal', { spotId: 'T3', via: 'attack' });
    run(s, 1);
    expect(h.enemy).toMatchObject({ provokedBy: null, targetUnit: null });
  });

  it('a ram never looks at the king, whatever he does to it', () => {
    const s = night();
    put(s, 6.5, 7.5);
    const ram = foe(s, 'ram', 'west', 5);
    const events = run(s, 6);
    expect(ram.hp).toBeLessThan(220);
    expect(ram.enemy!.targetUnit).toBeNull();
    expect(blowsOn(events, KING_ID)).toBe(0);
    expect(king(s).hp).toBe(200);
  });
});

describe('whole nights with the king on the field', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('night %i ends by itself and nobody gets stuck, the king standing by his castle', (night) => {
    const s = battle();
    s.day = night;
    order(s, { type: 'startNight' });
    const events = run(s, 300);
    expect(s.phase).not.toBe('night');
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });

  it('keeps a step well under four milliseconds with 150 enemies around the king', () => {
    const s = battle();
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    s.day = 9;
    order(s, { type: 'startNight' });
    put(s, 9.5, 7.5);
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    king(s).maxHp = king(s).hp = 1e9;                     // he is there to be looked for: he neither falls nor fells
    peaceful(s);
    s.buildings[CASTLE_SPOT].hp = 1e9;                    // and the castle stands through it
    run(s, 6);
    const started = performance.now();
    for (let i = 0; i < 300; i += 1) {
      if (i % 10 === 0) order(s, { type: 'move', x: Math.cos(i), y: Math.sin(i) });
      run(s, 1 / 30);
    }
    expect((performance.now() - started) / 300).toBeLessThan(4);
    expect(s.units).toHaveLength(151);
  });

  it('the first night is won by a king who stands in the enemies\' way', () => {
    const s = battle();
    put(s, 9.5, 7.5);
    order(s, { type: 'startNight' });
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'marauder')).toHaveLength(6);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });
});
