import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { applyCommand, createGame, createWorld, digestOf, fromSave, issue, replay, sealLog, startLog, step, toSave, type Content } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

describe('the journal', () => {
  it('plays a stretch of a battle back to the same state', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = createGame(world, { seed: 5 });
    const log = startLog(s);
    for (let i = 0; i < 40; i += 1) step(s, world);
    expect(issue(s, world, log, { type: 'build', spotId: 'W1', variantId: 'wall' })).toEqual({ ok: true });
    expect(issue(s, world, log, { type: 'build', spotId: 'W1', variantId: 'wall' })).toEqual({ ok: false, reason: 'occupied' });
    for (let i = 0; i < 20; i += 1) step(s, world);
    issue(s, world, log, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    issue(s, world, log, { type: 'startNight' });
    for (let i = 0; i < 400; i += 1) step(s, world);
    sealLog(s, log);

    expect(log.entries.map((e) => [e.day, e.phase, e.tick, e.cmd.type])).toEqual([
      [1, 'day', 40, 'build'], [1, 'day', 60, 'build'], [1, 'day', 60, 'startNight'],
    ]);
    expect(log.outcome).toEqual({ day: 1, phase: 'night', tick: 400, digest: digestOf(s) });
    expect(log.outcome!.digest).toMatch(/^[0-9a-f]{8}$/);
    const again = replay(CONTENT, JSON.parse(JSON.stringify(log))).state;
    expect(again).toEqual(s);
    expect(again.buildings.W1.hp).toBeLessThan(300);
  });

  it('starts in the middle of a day, after a load, and still plays back', () => {
    const world = createWorld(CONTENT, 'greenford');
    const first = createGame(world, { seed: 9 });
    expect(applyCommand(first, world, { type: 'build', spotId: 'W2', variantId: 'wall' })).toEqual({ ok: true });
    for (let i = 0; i < 500; i += 1) step(first, world);
    const s = fromSave(JSON.parse(JSON.stringify(toSave(first, world))), CONTENT)!;
    expect(s.tick).toBe(0);                               // the step counter is not saved
    for (let i = 0; i < 20; i += 1) step(s, world);

    const log = startLog(s);
    expect(log.base.tick).toBe(20);
    issue(s, world, log, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    for (let i = 0; i < 10; i += 1) step(s, world);
    issue(s, world, log, { type: 'startNight' });
    for (let i = 0; i < 300; i += 1) step(s, world);
    sealLog(s, log);
    expect(log.entries.map((e) => e.tick)).toEqual([20, 30]);
    expect(replay(CONTENT, log).state).toEqual(s);
  });

  it('can start in the middle of a night, and is not changed by what happens to the battle afterwards', () => {
    const s = createGame(WORLD, { seed: 5 });
    applyCommand(s, WORLD, { type: 'startNight' });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    const log = startLog(s);
    expect(log.base).toMatchObject({ phase: 'night', tick: 200, events: [] });
    expect(log.base.units.length).toBeGreaterThan(0);
    const there = log.base.units[0].x;
    for (let i = 0; i < 300; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(log.base.units[0].x).toBe(there);
    const again = replay(CONTENT, JSON.parse(JSON.stringify(log))).state;
    expect(again.units).toEqual(s.units);
    expect(again.buildings).toEqual(s.buildings);
  });

  it('says so when a journal does not belong to the battle', () => {
    const s = createGame(WORLD, { seed: 5 });
    const log = startLog(s);
    log.entries.push({ day: 1, phase: 'day', tick: 0, cmd: { type: 'upgrade', spotId: 'M1' } });
    expect(() => replay(CONTENT, log)).toThrow(/refused at day 1, step 0: not-built/);
    log.entries[0] = { day: 3, phase: 'night', tick: 5, cmd: { type: 'startNight' } };
    expect(() => replay(CONTENT, log)).toThrow(/does not fit the battle at day 3/);
    expect(() => replay(CONTENT, { ...log, base: { ...log.base, landId: 'nowhere' } })).toThrow('unknown land: nowhere');
  });

  it('notices when the same commands now play out differently, as after a change of the numbers', () => {
    const s = createGame(WORLD, { seed: 5 });
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'startNight' });
    for (let i = 0; i < 600; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(replay(CONTENT, log).state).toEqual(s);

    const marauder = CONTENT.units.marauder;
    const stronger: Content = { ...CONTENT, units: { ...CONTENT.units, marauder: { ...marauder, attack: { ...marauder.attack, damage: 10 } } } };
    expect(() => replay(stronger, log)).toThrow('the journal played out differently by day 1, night, step 600');
  });
});
