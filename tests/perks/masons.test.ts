/** Plan 15: «Каменщики» — stronger walls and towers, and walls that mend when left alone. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { MASONS } from '../../src/content/perks/masons';
import { CASTLE_SPOT, damageBuilding, endNight, fromSave, maxHp, step, toSave, type GameState } from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, night } from './fixtures';

const HIT = { via: 'effect' } as const;
const BUILT: [string, string][] = [['W1', 'wall'], ['T1', 'arrowtower'], ['M1', 'windmill']];
const steps = (s: GameState, n: number): void => { for (let i = 0; i < n; i += 1) step(s, WORLD); };
const hp = (s: GameState, id: string): number => s.buildings[id].hp;

describe('«Каменщики»', () => {
  it('give walls and towers two fifths more health, and nothing else any', () => {
    const plain = battle([], BUILT), s = battle(['masons'], BUILT);
    expect([hp(plain, 'W1'), hp(plain, 'T1')]).toEqual([300, 250]);
    expect([hp(s, 'W1'), hp(s, 'T1')]).toEqual([420, 350]);
    expect([hp(s, 'M1'), hp(s, CASTLE_SPOT)]).toEqual([hp(plain, 'M1'), hp(plain, CASTLE_SPOT)]);
    expect(maxHp(s, WORLD, s.buildings.W1)).toBe(420);
  });

  it('mend a struck wall after three quiet seconds: eight of 420 then, and eight more every second', () => {
    const s = night(['masons'], BUILT);
    steps(s, 5);
    damageBuilding(s, WORLD, 'W1', 100, HIT);
    expect(hp(s, 'W1')).toBe(320);
    steps(s, 89);
    expect(hp(s, 'W1')).toBe(320);
    step(s, WORLD);
    expect(hp(s, 'W1')).toBe(328);
    steps(s, 29);
    expect(hp(s, 'W1')).toBe(328);
    step(s, WORLD);
    expect(hp(s, 'W1')).toBe(336);
  });

  it('start the count again when the wall is struck again', () => {
    const s = night(['masons'], BUILT);
    damageBuilding(s, WORLD, 'W1', 100, HIT);
    steps(s, 80);
    damageBuilding(s, WORLD, 'W1', 10, HIT);
    steps(s, 89);
    expect(hp(s, 'W1')).toBe(310);
    step(s, WORLD);
    expect(hp(s, 'W1')).toBe(318);
  });

  it('never mend above the full health', () => {
    const s = night(['masons'], BUILT);
    damageBuilding(s, WORLD, 'W1', 5, HIT);
    steps(s, 200);
    expect(hp(s, 'W1')).toBe(420);
  });

  it('do not raise a fallen wall by night, and mend no tower', () => {
    const s = night(['masons'], BUILT);
    damageBuilding(s, WORLD, 'W1', 1e9, HIT);
    damageBuilding(s, WORLD, 'T1', 100, HIT);
    steps(s, 200);
    expect(hp(s, 'W1')).toBe(0);
    expect(hp(s, 'T1')).toBe(250);
  });

  it('do nothing to a wall without the perk', () => {
    const s = night([], BUILT);
    damageBuilding(s, WORLD, 'W1', 100, HIT);
    steps(s, 200);
    expect(hp(s, 'W1')).toBe(200);
  });

  it('keep the steps of the blows in their own cell, wiped by the morning', () => {
    const s = night(['masons'], BUILT);
    steps(s, 7);
    damageBuilding(s, WORLD, 'W1', 100, HIT);
    damageBuilding(s, WORLD, 'T1', 100, HIT);
    expect(s.modState.masons).toEqual({ struck: { W1: 7 } });
    endNight(s, WORLD);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.modState.masons).toEqual({ struck: {} });
    expect(hp(s, 'W1')).toBe(420);
  });

  it('live through a save and a load; a spoilt cell is refused', () => {
    const s = battle(['masons'], BUILT);
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(fromSave(save, PERK_CONTENT)!.modState.masons).toEqual({ struck: {} });
    expect(fromSave({ ...save, modState: { masons: { struck: { W1: -1 } } } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: { masons: {} } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: {} }, PERK_CONTENT)).toBeNull();
  });

  it('say their numbers to the player', () => {
    const text = STR['perk.masons.desc'];
    expect(text).toContain(`+${Math.round((MASONS.hpMul - 1) * 100)}%`);
    expect(text).toContain(`${MASONS.quietSec} секунды`);
    expect(text).toContain(`${MASONS.mendPctPerSec}% в секунду`);
  });
});
