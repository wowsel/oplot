import { describe, expect, it } from 'vitest';
import { KING_ID, createGame, createWorld, damageUnit, type GameEvent, type GameState, type ModDef } from '../../src/sim';
import { WORLD, battle, emptyNight, foe, king, order, put, run, withMods } from './helpers';

const struck = (events: GameEvent[]) => events.filter((e) => e.type === 'unitStruck' && e.unitId === KING_ID);
const hits = (events: GameEvent[], unitId: number) => events.filter((e) => e.type === 'unitHit' && e.unitId === unitId);

/** A night with the king on the west lane, 8 cells from the gate, and rams — who never fight back — placed around him. */
function duel(s: GameState = battle(), world = WORLD): GameState {
  emptyNight(s, world);
  put(s, 8.5, 7.5);
  return s;
}

describe('the king\'s weapon', () => {
  it('swings by itself at an enemy within reach: 14 a blow, every 0.7 s', () => {
    const s = duel();
    const ram = foe(s, 'ram', 'west', 6.7);               // edge 1.8 − 0.45 = 1.35 cells away
    const events = run(s, 1.5);
    expect(struck(events)).toEqual([
      { type: 'unitStruck', unitId: KING_ID, targetIds: [ram.id] },
      { type: 'unitStruck', unitId: KING_ID, targetIds: [ram.id] },
      { type: 'unitStruck', unitId: KING_ID, targetIds: [ram.id] },
    ]);
    expect(hits(events, ram.id)[0]).toEqual({ type: 'unitHit', unitId: ram.id, amount: 14 * 0.6, source: { unitId: KING_ID, via: 'attack' } });
    expect(ram.hp).toBeCloseTo(220 - 3 * 8.4);
    expect(king(s).attacking).toBe(true);
    expect(s.king).toMatchObject({ faceX: -1, faceY: 0 });
  });

  it('does not reach further than its range, measured to the enemy\'s edge', () => {
    const s = duel();
    foe(s, 'ram', 'west', 5.9);                           // edge 2.6 − 0.45 = 2.15 cells away
    const events = run(s, 1 / 30);
    expect(struck(events)).toEqual([]);
    expect(king(s).attacking).toBe(false);
  });

  it('hits everyone inside the swing of 120 degrees, and nobody outside it', () => {
    const s = duel();
    const front = foe(s, 'ram', 'west', 6.8);
    const side = foe(s, 'ram', 'west', 7.0);
    side.x = 7.6; side.y = 8.5;                           // some 48 degrees off the line to the nearest
    const wide = foe(s, 'ram', 'west', 7.0);
    wide.x = 8.1; wide.y = 9.0;                           // 75 degrees off: within reach, outside the swing
    const behind = foe(s, 'ram', 'west', 7.0);
    behind.x = 9.9; behind.y = 7.5;
    // The rams push each other and the king about a little; the first step is what is checked.
    const events = run(s, 1 / 30);
    const blow = struck(events)[0] as Extract<GameEvent, { type: 'unitStruck' }>;
    expect(blow.targetIds).toEqual(expect.arrayContaining([front.id, side.id]));
    expect(blow.targetIds).toHaveLength(2);
    expect(hits(events, wide.id)).toEqual([]);
    expect(hits(events, behind.id)).toEqual([]);
  });

  it('takes the nearest when several are within reach, and turns the king to face it', () => {
    const s = duel();
    foe(s, 'ram', 'west', 6.8);
    const near = foe(s, 'ram', 'west', 7.0);
    near.x = 9.6; near.y = 7.5;
    run(s, 1 / 30);
    expect(s.king.faceX).toBeCloseTo(1);
  });

  it('kills: an enemy with 20 points of health left falls to the third blow, by the king\'s hand', () => {
    const s = duel();
    const m = foe(s, 'ram', 'west', 6.9);
    m.hp = 20;
    const events = run(s, 2);
    expect(events.filter((e) => e.type === 'unitDied')).toEqual([
      { type: 'unitDied', unitId: m.id, kind: 'ram', x: expect.any(Number), y: expect.any(Number), source: { unitId: KING_ID, via: 'attack' } },
    ]);
    expect(s.units.map((u) => u.id)).toEqual([KING_ID]);
    expect(king(s).attacking).toBe(false);
  });

  it('is stronger with a modifier for the king\'s damage, and another weapon altogether with a record', () => {
    const mods: Record<string, ModDef> = {
      arsenal: { id: 'arsenal', stats: [{ stat: 'unit.damage', op: 'mul', value: 1.25, only: { units: ['king'] } }] },
      bow: {
        id: 'bow',
        records: [{ slot: 'king.weapon', value: { damage: 20, damageType: 'piercing', intervalSec: 1.2, range: 6 } }],
      },
    };
    const world = createWorld(withMods(mods), 'greenford');

    const a = duel(createGame(world, { seed: 1, loadout: { perks: ['arsenal'], mutations: [] } }), world);
    const ram = foe(a, 'ram', 'west', 6.8, world);
    expect(king(a).damage).toBe(17.5);
    expect(hits(run(a, 0.1, world), ram.id)[0]).toMatchObject({ amount: 17.5 * 0.6 });

    const b = duel(createGame(world, { seed: 1, loadout: { perks: ['bow'], mutations: [] } }), world);
    const far = foe(b, 'ram', 'west', 3.5, world), other = foe(b, 'ram', 'west', 4.5, world);
    const events = run(b, 1 / 30, world);
    expect(struck(events)).toEqual([{ type: 'unitStruck', unitId: KING_ID, targetIds: [other.id] }]);   // no swing: the nearest alone
    expect(hits(events, other.id)[0]).toMatchObject({ amount: 20 * 1.3 });
    expect(far.hp).toBe(220);
    expect(king(b).cooldown).toBe(36);
  });

  it('rests by day', () => {
    const s = battle();
    order(s, { type: 'move', x: 1, y: 0 });
    expect(run(s, 1)).toEqual([]);
  });
});

describe('hits on a unit and the modifiers', () => {
  const mods: Record<string, ModDef> = {
    // The king takes half.
    plate: { id: 'plate', beforeUnitDamage: (_ctx, hit) => (hit.unit.id === KING_ID ? hit.amount / 2 : hit.amount) },
    // Once, instead of falling, the king is left with half of his health.
    unbroken: {
      id: 'unbroken',
      ownState: { initial: () => false, isValid: (raw) => typeof raw === 'boolean' },
      beforeUnitDeath: (ctx, hit) => {
        if (hit.unit.id !== KING_ID || ctx.state.modState.unbroken) return false;
        ctx.state.modState.unbroken = true;
        return hit.unit.maxHp / 2;
      },
    },
    // Would leave more than there is, and less than one.
    greedy: { id: 'greedy', beforeUnitDeath: (_ctx, hit) => hit.unit.maxHp * 3 },
    stingy: { id: 'stingy', beforeUnitDeath: () => 0.2 },
    whirl: { id: 'whirl', stats: [{ stat: 'king.abilityCooldownSec', op: 'mul', value: 0.5 }] },
    broken: { id: 'broken', beforeUnitDamage: () => NaN },
  };
  const world = createWorld(withMods(mods), 'greenford');
  const start = (perks: string[]) => {
    const s = createGame(world, { seed: 1, loadout: { perks, mutations: [] } });
    emptyNight(s, world);
    put(s, 8.5, 7.5);
    return s;
  };

  const BLOW = { via: 'effect' as const };

  it('may weaken a hit before it lands, and the event tells what was taken in the end', () => {
    const s = start(['plate']);
    damageUnit(s, world, KING_ID, 10, 'normal', BLOW);
    expect(king(s).hp).toBe(195);
    expect(hits(s.events, KING_ID)).toEqual([{ type: 'unitHit', unitId: KING_ID, amount: 5, source: BLOW }]);
    const ram = foe(s, 'ram', 'west', 3, world);
    damageUnit(s, world, ram.id, 10, 'siege', BLOW);
    expect(ram.hp).toBe(210);                             // not the king: untouched by the modifier
  });

  it('may keep a unit alive with the health they name, and are asked only about the blow that would kill', () => {
    const s = start(['unbroken']);
    king(s).hp = 20;
    damageUnit(s, world, KING_ID, 12, 'normal', BLOW);
    expect(king(s).hp).toBe(8);
    expect(s.modState.unbroken).toBe(false);
    s.events = [];
    damageUnit(s, world, KING_ID, 12, 'normal', BLOW);
    expect(king(s).hp).toBe(100);                         // half of his health instead of the fall
    expect(s.modState.unbroken).toBe(true);
    expect(s.events).toEqual([]);                         // he lost nothing, so nothing is reported
    damageUnit(s, world, KING_ID, 500, 'normal', BLOW);
    expect(king(s).hp).toBe(0);
    expect(s.events.filter((e) => e.type === 'unitDied')).toHaveLength(1);
  });

  it('hold what a modifier leaves within one point and full health', () => {
    const a = start(['greedy']);
    damageUnit(a, world, KING_ID, 999, 'normal', BLOW);
    expect(king(a).hp).toBe(200);
    const b = start(['stingy']);
    damageUnit(b, world, KING_ID, 999, 'normal', BLOW);
    expect(king(b).hp).toBe(1);
  });

  it('cancel a hit when a modifier answers with something that is not a number', () => {
    const s = start(['broken']);
    damageUnit(s, world, KING_ID, 50, 'normal', BLOW);
    expect(hits(s.events, KING_ID)).toEqual([]);
    expect(king(s).hp).toBe(200);
  });
});
