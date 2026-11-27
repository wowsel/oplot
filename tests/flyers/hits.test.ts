/** Plan 29: who can hit one that flies — decided where a target is picked and where a blow lands. */
import { describe, expect, it } from 'vitest';
import { KING_ID, airborne, applyCommand, canBeSheep, nearestEnemies, sheepify } from '../../src/sim';
import { WORLD, hitsOn, hung, night, of, post, run, squad } from './helpers';

describe('one that flies', () => {
  it('is known by its behaviour, and is no sheep for anybody', () => {
    const s = night();
    const bat = hung(s, 4.5, 7.5), m = post(s, 'marauder', 5.5, 7.5);
    expect([airborne(WORLD, bat), airborne(WORLD, m)]).toEqual([true, false]);
    expect(canBeSheep(WORLD, bat)).toBe(false);
    expect(sheepify(s, WORLD, bat, 120, 0.5)).toBe(false);
  });

  it('is left out by whoever asks for the nearest enemies, unless they ask for it: first of all, or as anybody', () => {
    const s = night();
    const m = post(s, 'marauder', 4.5, 7.5), far = hung(s, 7.5, 7.5), near = hung(s, 6.5, 7.5);
    const ids = (air?: 'skip' | 'first' | 'any') => nearestEnemies(s, WORLD, { x: 4, y: 7.5 }, { range: 9, count: 5, ...(air ? { air } : {}) }).map((u) => u.id);
    expect(ids()).toEqual([m.id]);
    expect(ids('skip')).toEqual([m.id]);
    expect(ids('first')).toEqual([near.id, far.id, m.id]);
    expect(ids('any')).toEqual([m.id, near.id, far.id]);
    // Out of range it is out of range, first or not.
    expect(nearestEnemies(s, WORLD, { x: 4, y: 7.5 }, { range: 1, air: 'first' }).map((u) => u.id)).toEqual([m.id]);
  });

  it('is not gone for nor struck by blades: spearmen with a bat among them stand as with nobody', () => {
    const s = night(['BI1:spearmen']);
    const bat = hung(s, 4.5, 8.5);
    const places = squad(s, 'BI1').map((u) => [u.x, u.y]);
    const events = run(s, 3);
    expect(of(events, 'unitStruck')).toEqual([]);
    expect(hitsOn(events, bat)).toEqual([]);
    expect(squad(s, 'BI1').map((u) => [u.x, u.y])).toEqual(places);
    expect(squad(s, 'BI1').every((u) => !u.attacking && u.soldier!.targetUnit === null && !u.effects.some((e) => e.kind === 'charge'))).toBe(true);
    // And with one of the ground beside it they fight that one alone.
    const m = post(s, 'marauder', 4.5, 7.6);
    const fight = run(s, 3);
    expect(hitsOn(fight, m).length).toBeGreaterThan(0);
    expect(hitsOn(fight, bat)).toEqual([]);
    expect(bat.effects.some((e) => e.kind === 'slow')).toBe(false);
  });

  it('is what the bowmen shoot before anybody on the ground, and what they leave one on the ground for', () => {
    const s = night(['BA2:bowmen']);
    const ram = post(s, 'ram', 4.5, 7.5);
    run(s, 0.5);
    expect(squad(s, 'BA2').map((u) => u.soldier!.targetUnit)).toEqual([ram.id, ram.id, ram.id, ram.id]);
    const bat = hung(s, 4.5, 8.5);
    const events = run(s, 2);
    expect(squad(s, 'BA2').map((u) => u.soldier!.targetUnit)).toEqual([bat.id, bat.id, bat.id, bat.id]);
    expect(hitsOn(events, bat).length).toBeGreaterThan(4);
    expect(hitsOn(events, bat)[0].amount).toBe(6);
    // The bat down, they are back on the ram.
    bat.hp = 0;
    run(s, 1);
    expect(squad(s, 'BA2').map((u) => u.soldier!.targetUnit)).toEqual([ram.id, ram.id, ram.id, ram.id]);
  });

  it('is shot first by an arrow tower, and never aimed at by a catapult, whose stone spares it where it lands', () => {
    const arrows = night(['T3:arrowtower']);
    const m = post(arrows, 'marauder', 3.5, 7.5), bat = hung(arrows, 5.5, 7.5);
    const shots = of(run(arrows, 2), 'buildingShot');
    expect(shots.length).toBeGreaterThan(1);
    expect(shots.every((e) => e.targetId === bat.id)).toBe(true);
    expect(m.hp).toBe(m.maxHp);

    const stones = night(['T3:catapult']);
    const alone = hung(stones, 3.5, 5.5);
    expect(of(run(stones, 4), 'buildingShot')).toEqual([]);
    const under = post(stones, 'marauder', 3.5, 5.5), beside = post(stones, 'marauder', 4.1, 5.5);
    const events = run(stones, 8);
    const landed = of(events, 'projectileLanded');
    expect(landed.length).toBeGreaterThan(0);
    for (const e of landed) expect([...e.hitIds].sort()).toEqual([under.id, beside.id].sort());
    expect(alone.hp).toBe(alone.maxHp);
  });

  it('is above the king\'s sword and his rush: neither the swing nor the rush takes it, nor throws it', () => {
    const s = night();
    const king = s.units.find((u) => u.id === KING_ID)!;
    const bat = hung(s, 13.5, 12.9);
    expect(of(run(s, 2), 'unitStruck')).toEqual([]);
    expect(king.attacking).toBe(false);
    const m = post(s, 'marauder', 13.5, 12.6);
    const swings = of(run(s, 2), 'unitStruck').filter((e) => e.unitId === KING_ID);
    expect(swings.length).toBeGreaterThan(0);
    expect(swings.every((e) => e.targetIds.length === 1 && e.targetIds[0] === m.id)).toBe(true);
    // The rush, straight through both.
    expect(applyCommand(s, WORLD, { type: 'move', x: 0, y: -1 })).toEqual({ ok: true });
    expect(applyCommand(s, WORLD, { type: 'ability' })).toEqual({ ok: true });
    const rush = run(s, 1);
    expect(hitsOn(rush, m).some((h) => h.source.via === 'ability')).toBe(true);
    expect(hitsOn(rush, bat)).toEqual([]);
    expect(bat.effects.some((e) => e.kind === 'knockback')).toBe(false);
    expect([bat.x, bat.y]).toEqual([13.5, 12.9]);
    expect(bat.hp).toBe(bat.maxHp);
  });

  it('is pushed by nobody on the ground and pushes nobody: it hangs in the middle of a squad', () => {
    const s = night(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    const bat = hung(s, a.x, a.y);
    const before = [a.x, a.y];
    run(s, 1);
    expect([a.x, a.y]).toEqual(before);
    expect([bat.x, bat.y]).toEqual(before);
  });
});
