/**
 * The mages' two attacks (the owner: «если в радиусе атаки больше 3 целей — цепная молния, а если
 * меньше — точечный фаербол»): the chain, the shot with a look, the aim at the one with the most
 * health, and the sheep on every third cast of either kind. The numbers are this file's own.
 */
import { describe, expect, it } from 'vitest';
import { createWorld, drainEvents, soldiersOf, spawnEnemy, step, type Content, type GameEvent, type GameState, type UnitState } from '../../src/sim';
import { WITH_ORDER, game, tell } from './helpers';

const TWO: Content = {
  ...WITH_ORDER,
  units: {
    ...WITH_ORDER.units,
    mage: {
      ...WITH_ORDER.units.mage,
      attack: {
        damage: 60, damageType: 'normal', intervalSec: 2.4, range: 5, projectileSpeed: 10, look: 'fireball', aim: 'most-health',
        chain: { atLeast: 4, damage: 22, jump: 2.5, targets: 5 }, sheep: { every: 3, sec: 4, speedMul: 0.5 },
      },
    },
  },
};
const WORLD = createWorld(TWO, 'greenford');
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e) => e.type === type) as Extract<GameEvent, { type: T }>[];

/** The night of one mage of T3, at level `level`; he stands south of the west lane. */
function oneMage(level: 1 | 2 = 1): { s: GameState; mage: UnitState } {
  const s = game(['order'], WORLD);
  if (level >= 2) tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' }, WORLD);
  tell(s, { type: 'build', spotId: 'T3', variantId: 'mages' }, WORLD);
  if (level >= 2) tell(s, { type: 'upgrade', spotId: 'T3' }, WORLD);
  tell(s, { type: 'startNight' }, WORLD);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 13.5; king.y = 13.5;
  const [mage, ...others] = soldiersOf(s, 'T3');
  for (const o of others) o.hp = 0;
  step(s, WORLD);
  drainEvents(s);
  return { s, mage };
}
function post(s: GameState, kind: string, dx: number, dy: number, mage: UnitState, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x: mage.x + dx, y: mage.y + dy, hp, maxHp: hp, speed: 0 });
  return u;
}
function run(s: GameState, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) { step(s, WORLD); events.push(...drainEvents(s)); }
  return events;
}

describe('a mage with four enemies or more within his range', () => {
  it('casts a chain: six marauders, and one cast hurts five of them, 22 each, the nearest first and on by the nearest', () => {
    const { s, mage } = oneMage();
    // A row going away from him, half a cell apart; the sixth is the far one.
    const row = [0, 1, 2, 3, 4, 5].map((i) => post(s, 'marauder', 0, -(1.5 + i * 0.5), mage));
    const events = run(s, 1);
    expect(of(events, 'unitChained')).toEqual([{ type: 'unitChained', unitId: mage.id, hitIds: row.slice(0, 5).map((u) => u.id) }]);
    expect(of(events, 'unitShot')).toEqual([]);
    expect(s.projectiles).toEqual([]);
    // (The nearest marauder strikes back: his blow on the mage is not the chain's.)
    const hits = of(events, 'unitHit').filter((h) => h.unitId !== mage.id);
    expect(hits.map((h) => [h.unitId, h.amount])).toEqual(row.slice(0, 5).map((u) => [u.id, 22]));
    expect(hits.every((h) => h.source.unitId === mage.id && h.source.via === 'attack')).toBe(true);
    expect(row[5].hp).toBe(row[5].maxHp);
  });

  it('casts once in the weapon\'s interval, a chain as a shot', () => {
    const { s, mage } = oneMage();
    for (let i = 0; i < 4; i += 1) post(s, 'ram', 0.3 * i, -2, mage);
    expect(of(run(s, 9.5), 'unitChained')).toHaveLength(4);
  });

  it('the chain leaps no further than its leap, and may end beyond the weapon\'s range', () => {
    const { s, mage } = oneMage();
    const near = [post(s, 'marauder', 0, -3, mage), post(s, 'marauder', 0.5, -3.2, mage), post(s, 'marauder', -0.5, -3.3, mage), post(s, 'marauder', 0, -4.6, mage)];
    // Beyond his range of five, and within two and a half of the last; and one more, too far from everybody.
    const beyond = post(s, 'marauder', 0, -6.6, mage), lost = post(s, 'marauder', 4.5, 1, mage);
    const chained = of(run(s, 1), 'unitChained');
    expect(chained).toHaveLength(1);
    expect(chained[0].hitIds).toEqual([near[0].id, near[1].id, near[2].id, near[3].id, beyond.id]);
    expect(lost.hp).toBe(lost.maxHp);
  });

  it('the chain grows with the house\'s level as the shot does', () => {
    const { s, mage } = oneMage(2);
    const four = [0, 1, 2, 3].map((i) => post(s, 'marauder', 0, -(2 + i * 0.5), mage));
    expect(of(run(s, 1), 'unitHit').map((h) => h.amount)).toEqual(four.map(() => 22 * 1.25));
  });
});

describe('a mage with three enemies or fewer within his range', () => {
  it('looses a fireball at each cast: two armoured, each shot hits one, 60 less the armour, and the shot says what it is', () => {
    const { s, mage } = oneMage();
    const a = post(s, 'armored', 0, -2, mage, 5000), b = post(s, 'armored', -0.5, -2, mage, 5000);
    const events = run(s, 4);
    expect(of(events, 'unitChained')).toEqual([]);
    const shots = of(events, 'unitShot');
    expect(shots).toHaveLength(2);
    expect(shots.every((e) => e.unitId === mage.id && e.look === 'fireball')).toBe(true);
    // No splash: the one beside is not touched.
    expect(of(events, 'projectileLanded').map((e) => e.hitIds)).toEqual([[a.id], [a.id]]);
    expect(of(events, 'unitHit').map((h) => [h.unitId, h.amount])).toEqual([[a.id, 36], [a.id, 36]]);
    expect(b.hp).toBe(5000);
  });

  it('marks the shot in the air', () => {
    const { s, mage } = oneMage();
    post(s, 'armored', 0, -4, mage);
    run(s, 0.1);
    expect(s.projectiles.map((p) => p.look)).toEqual(['fireball']);
  });

  it('aims at the one with the most health, not at the nearest, and keeps to it', () => {
    const { s, mage } = oneMage();
    const nearest = post(s, 'marauder', 0, -1.5, mage, 56), ram = post(s, 'ram', 0, -4, mage, 295), mid = post(s, 'armored', 1, -3, mage, 210);
    const shots = of(run(s, 5.5), 'unitShot');
    expect(shots.map((e) => e.targetId)).toEqual([ram.id, ram.id, ram.id]);
    void nearest; void mid;
  });
});

describe('the count, cast by cast', () => {
  it('flips as the enemies fall: a chain while there are four, a fireball when one is dead', () => {
    const { s, mage } = oneMage();
    // The nearest has health for one chain only.
    const weak = post(s, 'marauder', 0, -2, mage, 20);
    const rest = [post(s, 'marauder', 0, -2.6, mage, 5000), post(s, 'marauder', 0.5, -2.8, mage, 4000), post(s, 'marauder', -0.5, -2.9, mage, 3000)];
    const first = run(s, 1);
    expect(of(first, 'unitChained')).toHaveLength(1);
    expect(weak.hp).toBe(0);
    const second = run(s, 2.4);
    expect(of(second, 'unitChained')).toEqual([]);
    expect(of(second, 'unitShot').map((e) => e.targetId)).toEqual([rest[0].id]);
    // And back, when a fourth comes.
    post(s, 'marauder', 1, -2, mage);
    const third = run(s, 2.4);
    expect(of(third, 'unitChained')).toHaveLength(1);
    expect(of(third, 'unitShot')).toEqual([]);
  });
});

describe('the sheep, on every third cast of either kind', () => {
  it('falls on the first one a chain hits', () => {
    const { s, mage } = oneMage();
    const row = [0, 1, 2, 3].map((i) => post(s, 'marauder', 0, -(2 + i * 0.5), mage));
    const two = run(s, 4.5);
    expect(of(two, 'unitChained')).toHaveLength(2);
    expect(of(two, 'unitSheeped')).toEqual([]);
    expect(mage.soldier!.shots).toBe(2);
    const third = run(s, 1.5);
    expect(of(third, 'unitChained')).toHaveLength(1);
    expect(of(third, 'unitSheeped')).toEqual([{ type: 'unitSheeped', unitId: row[0].id, ticks: 120 }]);
    expect(mage.soldier!.shots).toBe(0);
  });

  it('rides the third fireball', () => {
    const { s, mage } = oneMage();
    const a = post(s, 'marauder', 0, -2, mage);
    const events = run(s, 6);
    expect(of(events, 'unitShot')).toHaveLength(3);
    expect(of(events, 'unitSheeped')).toEqual([{ type: 'unitSheeped', unitId: a.id, ticks: 120 }]);
  });

  it('is counted over both kinds: a fireball, a chain, and the third cast turns', () => {
    const { s, mage } = oneMage();
    const a = post(s, 'marauder', 0, -2, mage);
    expect(of(run(s, 1), 'unitShot')).toHaveLength(1);
    const more = [1, 2, 3].map((i) => post(s, 'marauder', 0.4 * i, -2.5, mage));
    expect(of(run(s, 2.4), 'unitChained')).toHaveLength(1);
    for (const u of more) u.hp = 0;
    const third = run(s, 3);
    expect(of(third, 'unitShot')).toHaveLength(1);
    expect(of(third, 'unitSheeped')).toEqual([{ type: 'unitSheeped', unitId: a.id, ticks: 120 }]);
  });

  it('is kept back by a chain whose first is in armour, and spent by the next cast that begins with a light one', () => {
    const { s, mage } = oneMage();
    const armoured = post(s, 'armored', 0, -1.5, mage);
    const row = [0, 1, 2].map((i) => post(s, 'marauder', 0, -(2.5 + i * 0.5), mage));
    const events = run(s, 9.5);
    expect(of(events, 'unitChained')).toHaveLength(4);
    expect(of(events, 'unitSheeped')).toEqual([]);
    expect(mage.soldier!.shots).toBe(2);
    armoured.hp = 0;
    post(s, 'marauder', 0, -4.2, mage);
    const next = of(run(s, 2.4), 'unitSheeped');
    expect(next).toEqual([{ type: 'unitSheeped', unitId: row[0].id, ticks: 120 }]);
  });
});
