import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, createGame, createWorld, damageUnit, frameOf, spawnEnemy, type Content, type GameEvent, type LandDef } from '../../src/sim';
import { QUIET, WORLD, battle, build, hp, nightWith, order, run } from './helpers';

const attacksOn = (events: GameEvent[], spotId: string) => events.filter((e) => e.type === 'unitAttacked' && e.spotId === spotId).length;
const firstAttack = (events: GameEvent[], spotId: string) => events.findIndex((e) => e.type === 'unitAttacked' && e.spotId === spotId);

describe('raiders', () => {
  it('walk their lane to the castle and strike it: a marauder takes 2.5 per blow', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    run(s, 6);
    expect(hp(s, CASTLE_SPOT)).toBe(800);                 // 11 cells at 1.6 cells a second: not there yet
    const events = run(s, 6);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(800 - hp(s, CASTLE_SPOT)).toBe(2.5 * attacksOn(events, CASTLE_SPOT));
  });

  it('strike once per interval', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    run(s, 12);
    const before = hp(s, CASTLE_SPOT);
    expect(attacksOn(run(s, 10), CASTLE_SPOT)).toBe(10);
    expect(before - hp(s, CASTLE_SPOT)).toBe(25);
  });

  it('stop at the wall of their lane, break it, and only then go on', () => {
    const s = battle();
    build(s, 'W1:wall');
    nightWith(s, [['west', 'marauder', 3]]);
    const events = run(s, 60);
    expect(attacksOn(events, 'W1')).toBe(120);            // 300 health at 2.5 a blow
    expect(hp(s, 'W1')).toBe(0);
    expect(firstAttack(events, CASTLE_SPOT)).toBeGreaterThan(firstAttack(events, 'W1'));
    expect(events.filter((e) => e.type === 'buildingDestroyed')).toEqual([
      { type: 'buildingDestroyed', spotId: 'W1', source: expect.objectContaining({ via: 'attack' }) },
    ]);
  });

  it('never stand beyond a standing wall', () => {
    const s = battle();
    build(s, 'W1:wall');
    nightWith(s, [['west', 'marauder', 6]]);
    for (let i = 0; i < 20 && hp(s, 'W1') > 0; i += 1) {
      run(s, 1);
      if (hp(s, 'W1') > 0) for (const u of s.units) expect(u.x).toBeLessThan(7);
    }
  });

  it('turn on buildings within reach of the lane, the nearer to the gate first', () => {
    const s = battle();
    build(s, 'R1:goldmine', 'T3:arrowtower', 'M1:windmill');
    nightWith(s, [['west', 'marauder', 4]]);
    const events = run(s, 90);
    expect(hp(s, 'R1')).toBe(0);
    expect(hp(s, 'T3')).toBe(0);
    expect(firstAttack(events, 'R1')).toBeLessThan(firstAttack(events, 'T3'));
    expect(firstAttack(events, 'T3')).toBeLessThan(firstAttack(events, CASTLE_SPOT));
  });

  it.each([
    ['west', ['R1', 'T3', 'BA2', 'BI1', 'W1', 'T2']],
    ['east', ['R2', 'T4', 'BI2', 'BA1', 'W2', 'T1']],
  ])('take everything within reach of the %s lane in the order it comes: field, barracks, wall, inner tower, castle', (gate, spots) => {
    const s = battle();
    build(
      s, 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'M1:windmill', 'M2:granary', 'T1:arrowtower', 'T2:catapult',
      'T3:arrowtower', 'T4:catapult', 'BA1:bowmen', 'BA2:crossbowmen', 'BI1:spearmen', 'BI2:shieldbearers',
    );
    nightWith(s, [[gate, 'marauder', 10]]);
    const events = run(s, 300);
    expect(s.phase).toBe('lost');
    const [mine, tower, barracksA, barracksB, wall, inner, castle] = [...spots, CASTLE_SPOT].map((id) => firstAttack(events, id));
    expect(mine).toBeGreaterThanOrEqual(0);
    expect(mine).toBeLessThan(tower);
    expect(tower).toBeLessThan(Math.min(barracksA, barracksB));
    // The barracks stand before the wall: they are attacked while it still stands, and it waits for them.
    expect(Math.max(barracksA, barracksB)).toBeLessThan(wall);
    expect(wall).toBeLessThan(inner);
    expect(inner).toBeLessThan(castle);
    for (const id of spots) expect(hp(s, id), id).toBe(0);
    expect([hp(s, 'M1'), hp(s, 'M2')]).toEqual([150, 150]);
  });

  it('leave alone what is out of reach of the lane: a mill in the yard stands while the castle is under attack', () => {
    const s = battle();
    build(s, 'M1:windmill', 'M2:granary');
    nightWith(s, [['west', 'marauder', 4], ['east', 'armored', 2]]);
    const events = run(s, 40);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect([hp(s, 'M1'), hp(s, 'M2')]).toEqual([150, 150]);
  });

  it('go back to the lane and on to the castle once the building is down', () => {
    const s = battle();
    build(s, 'R2:quarry');
    nightWith(s, [['east', 'armored', 2]]);
    const events = run(s, 60);
    expect(hp(s, 'R2')).toBe(0);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'unitUnstuck')).toBe(false);
  });
});

describe('rams', () => {
  it('break buildings with siege damage: 120 a blow', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'ram', 1]]);
    const events = run(s, 30);
    expect(attacksOn(events, 'T3')).toBe(3);              // 250 health
    expect(hp(s, 'T3')).toBe(0);
  });
});

describe('hounds', () => {
  it('leave the lane for a mine nearby and ignore a tower beside it', () => {
    const s = battle();
    build(s, 'R1:goldmine', 'T3:arrowtower', 'BI1:spearmen');
    nightWith(s, [['west', 'hound', 3]]);
    const events = run(s, 25);
    expect(hp(s, 'R1')).toBe(0);
    expect(attacksOn(events, 'T3') + attacksOn(events, 'BI1')).toBe(0);
    expect([hp(s, 'T3'), hp(s, 'BI1')]).toEqual([250, 250]);
  });

  it('run for the castle when there is no mill or mine to hunt', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'hound', 2]]);
    const events = run(s, 8);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(hp(s, 'T3')).toBe(250);
  });

  it('go through an open pass to a mill in the yard', () => {
    const s = battle(5);
    build(s, 'M1:windmill');
    nightWith(s, [['north', 'hound', 3]]);
    const events = run(s, 15);
    expect(firstAttack(events, 'M1')).toBeGreaterThanOrEqual(0);
    expect(firstAttack(events, 'M1')).toBeLessThan(firstAttack(events, CASTLE_SPOT) < 0 ? Infinity : firstAttack(events, CASTLE_SPOT));
  });

  it('attack the wall that stands between them and the mill', () => {
    const s = battle(5);
    build(s, 'M1:windmill', 'W3:wall');
    nightWith(s, [['north', 'hound', 3]]);
    const events = run(s, 10);
    expect(attacksOn(events, 'W3')).toBeGreaterThan(0);
    expect(attacksOn(events, 'M1')).toBe(0);
    for (const u of s.units) expect(u.y).toBeLessThan(3);
  });
});

describe('the ground', () => {
  it('is never entered where it is rock, water, a wall or a building', () => {
    const s = battle(9, 3);
    build(s, 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'T1:catapult', 'T2:arrowtower', 'T3:arrowtower', 'M1:windmill', 'M2:granary', 'BA1:bowmen');
    order(s, { type: 'startNight' });
    for (let i = 0; i < 60 * 30 && s.phase === 'night'; i += 5) {
      run(s, 5 / 30);
      const frame = frameOf(s, WORLD);
      for (const u of s.units) {
        expect(u.x >= 0 && u.x < WORLD.grid.w && u.y >= 0 && u.y < WORLD.grid.h, `unit ${u.id} at ${u.x},${u.y}`).toBe(true);
        expect(frame.solid[Math.floor(u.y) * WORLD.grid.w + Math.floor(u.x)], `unit ${u.id} at ${u.x},${u.y}`).toBe(0);
      }
    }
  });

  it('keeps enemies apart: no two share a spot once they have had room to spread', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 6]]);
    run(s, 5);
    const units = s.units;
    for (let i = 0; i < units.length; i += 1) {
      for (let j = i + 1; j < units.length; j += 1) {
        expect(Math.hypot(units[i].x - units[j].x, units[i].y - units[j].y)).toBeGreaterThan(0.45);   // radii add up to 0.6
      }
    }
  });

  it('parts two enemies that stand on the very same spot, even in the gate at the edge of the land', () => {
    const s = battle();
    nightWith(s, []);
    const a = spawnEnemy(s, WORLD, 'marauder', 'west'), b = spawnEnemy(s, WORLD, 'marauder', 'west');
    b.x = a.x; b.y = a.y; b.enemy!.offset = a.enemy!.offset;
    run(s, 1 / 30);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.25);
    const frame = frameOf(s, WORLD);
    for (const u of [a, b]) {
      expect(u.x >= 0 && u.x < WORLD.grid.w && u.y >= 0 && u.y < WORLD.grid.h, `unit ${u.id} at ${u.x},${u.y}`).toBe(true);
      expect(frame.solid[Math.floor(u.y) * WORLD.grid.w + Math.floor(u.x)]).toBe(0);
    }
  });

  it('does not let a second enemy strike a building the first one has just brought down', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'ram', 2]]);
    const events = run(s, 40);
    expect(attacksOn(events, 'T3')).toBe(3);              // 250 health at 120 a blow, whoever deals it
    expect(events.filter((e) => e.type === 'buildingDestroyed' && e.spotId === 'T3')).toHaveLength(1);
  });

  it('does not let the fallen strike', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    s.spawns.push({ atTick: 100000, gateId: 'west', enemy: 'marauder' });   // keeps the night going
    run(s, 1 / 30);
    const u = () => s.units[0];
    for (let i = 0; i < 20 * 30 && !(u().attacking && u().cooldown === 1); i += 1) run(s, 1 / 30);
    expect(u().attacking && u().cooldown === 1).toBe(true);                // the next step would bring a blow
    damageUnit(s, WORLD, u().id, 9999, 'normal', { via: 'effect' });
    expect(attacksOn(run(s, 1 / 30), CASTLE_SPOT)).toBe(0);
    expect(s.units).toEqual([]);
  });
});

describe('the end of a night', () => {
  it('comes on the first step when nobody is due', () => {
    const s = battle();
    nightWith(s, []);
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
  });

  it('comes with the morning once every enemy has come and fallen', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 2]]);
    run(s, 1);
    expect(s.phase).toBe('night');
    for (const u of [...s.units]) damageUnit(s, WORLD, u.id, 9999, 'normal', { via: 'effect' });
    expect(s.spawns).toHaveLength(0);
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2, units: [], tick: 0 });
  });

  it('does not come while enemies are still due', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    s.spawns.push({ atTick: 300, gateId: 'east', enemy: 'hound' });
    run(s, 1);
    damageUnit(s, WORLD, 1, 9999, 'normal', { via: 'effect' });
    run(s, 2);
    expect(s.phase).toBe('night');
  });

  it('is a defeat when the castle falls, and the field is cleared', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 6]]);
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'lost', units: [], spawns: [] });
    expect(events.at(-1)).toEqual({ type: 'battleEnded', result: 'lost' });
  });
});

describe('a lane with a bend', () => {
  // The lane runs east along the top, turns south and ends at the castle; the wall spot bars the way down.
  const land: LandDef = {
    id: 'bend',
    width: 8,
    height: 7,
    cells: [
      '.......#',
      '.......#',
      '.......#',
      '####...#',
      '####...#',
      '####...#',
      '#####.##',
    ],
    castle: { x: 5, y: 6, w: 1, h: 1 },
    spots: [{ id: 'W', kind: 'wall', x: 4, y: 4, w: 3 }],
    gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 1.5 }, { x: 5.5, y: 1.5 }, { x: 5.5, y: 5.5 }] }],
    nights: [[]],
    kingStart: { x: 0.5, y: 0.5 },
  };
  const content: Content = { ...QUIET, lands: { bend: land } };
  const world = createWorld(content, 'bend');

  function night(wall: boolean) {
    const s = createGame(world, { seed: 3 });
    s.gold = 99;
    if (wall) order(s, { type: 'build', spotId: 'W', variantId: 'wall' }, world);
    nightWith(s, [['west', 'marauder', 6]], world);
    return s;
  }

  it('is walked round the bend to the castle, each enemy on its own side of the middle, nobody stuck or in the rock', () => {
    const s = night(false);
    const events: GameEvent[] = [];
    for (let i = 0; i < 400 && s.phase === 'night'; i += 1) {
      events.push(...run(s, 0.5, world));
      const frame = frameOf(s, world);
      for (const u of s.units) expect(frame.solid[Math.floor(u.y) * world.grid.w + Math.floor(u.x)], `unit ${u.id} at ${u.x},${u.y}`).toBe(0);
    }
    expect(s.phase).toBe('lost');
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });

  it('is barred by its wall beyond the bend', () => {
    const s = night(true);
    const events = run(s, 20, world);
    expect(attacksOn(events, 'W')).toBeGreaterThan(0);
    expect(attacksOn(events, CASTLE_SPOT)).toBe(0);
    for (const u of s.units) expect(u.y).toBeLessThan(4);
  });
});
