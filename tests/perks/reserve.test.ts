/** Plan 14, part C: «Резерв». */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, damageBuilding, damageUnit, defaultPost, digestOf, dist, drainEvents, issue, kingOf, replay, sealLog, slotPoint, soldierId,
  soldiersOf, startLog, step,
  type Command, type GameState, type UnitState,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, foe, night, quiet, tell } from './fixtures';

const HIT = { via: 'effect' } as const;
const BUILT: [string, string][] = [['BI1', 'spearmen']];
const soldier = (s: GameState, slot: number): UnitState | undefined => s.units.find((u) => u.id === soldierId(WORLD, 'BI1', slot));
/** Fells the soldier of a slot and plays the step that tells of it. */
function fell(s: GameState, slot: number): number {
  damageUnit(s, WORLD, soldierId(WORLD, 'BI1', slot), 1e9, 'normal', HIT);
  step(s, WORLD);
  expect(soldier(s, slot)).toBeUndefined();
  return s.tick;
}
const stepTo = (s: GameState, tick: number): void => { while (s.tick < tick) step(s, WORLD); };

describe('«Резерв»', () => {
  it('brings a fallen soldier back forty seconds later to the step: beside his barracks, in full health', () => {
    const s = night(['reserve'], BUILT);
    const size = soldiersOf(s, 'BI1').length;
    const at = fell(s, 2);
    expect(s.timers).toEqual([{ modId: 'reserve', ticksLeft: 1200, data: { spotId: 'BI1', slot: 2 } }]);
    stepTo(s, at + 1199);
    expect(soldier(s, 2)).toBeUndefined();
    drainEvents(s);
    step(s, WORLD);
    const back = soldier(s, 2)!;
    const place = slotPoint(WORLD, defaultPost(s, WORLD, 'BI1'), 2);
    expect(back).toMatchObject({ hp: back.maxHp, soldier: { squad: 'BI1', slot: 2 } });
    expect(back.maxHp).toBe(CONTENT.units.spearman.hp);
    expect(dist(back, place)).toBeLessThan(0.2);
    expect(drainEvents(s).filter((e) => e.type === 'soldierReturned')).toEqual([{ type: 'soldierReturned', unitId: back.id, spotId: 'BI1', slot: 2, x: place.x, y: place.y }]);
    expect(soldiersOf(s, 'BI1')).toHaveLength(size);
    expect(s.timers).toEqual([]);
  });

  it('does not bring him back to a barracks that has fallen; the morning makes the squad whole as it always did', () => {
    const s = night(['reserve'], BUILT);
    const size = soldiersOf(s, 'BI1').length;
    const at = fell(s, 0);
    damageBuilding(s, WORLD, 'BI1', 1e9, HIT);
    stepTo(s, at + 1300);
    expect(soldier(s, 0)).toBeUndefined();
    s.spawns = [];
    step(s, WORLD);
    expect(s.phase).toBe('day');
    expect(soldiersOf(s, 'BI1')).toHaveLength(size);
  });

  it('leaves it to the morning when the night ends first: the timer is wiped and nobody comes twice', () => {
    const s = night(['reserve'], BUILT);
    const size = soldiersOf(s, 'BI1').length;
    fell(s, 1);
    s.spawns = [];
    step(s, WORLD);
    expect(s).toMatchObject({ phase: 'day', timers: [] });
    expect(soldiersOf(s, 'BI1')).toHaveLength(size);
    quiet(s);
    stepTo(s, 1300);
    expect(soldiersOf(s, 'BI1')).toHaveLength(size);
    expect(new Set(s.units.map((u) => u.id)).size).toBe(s.units.length);
  });

  it('brings back twice one who falls twice', () => {
    const s = night(['reserve'], BUILT);
    const slot = 1;
    const first = fell(s, slot);
    stepTo(s, first + 1200);
    expect(soldier(s, slot)).toBeDefined();
    const second = fell(s, slot);
    stepTo(s, second + 1200);
    expect(soldier(s, slot)).toMatchObject({ hp: CONTENT.units.spearman.hp });
  });

  it('gives him the numbers of the barracks as it was raised by day', () => {
    const s = battle(['reserve'], BUILT);
    tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    tell(s, { type: 'upgrade', spotId: 'BI1' });
    quiet(s);
    const at = fell(s, 0);
    stepTo(s, at + 1200);
    expect(soldier(s, 0)!.maxHp).toBe(Math.round(CONTENT.units.spearman.hp * CONTENT.combat.squadLevelMul[1]));
  });

  it('starts no timer for the king, for an enemy, or for a soldier of no barracks', () => {
    const s = night(['reserve'], BUILT);
    const enemy = foe(s, 'marauder', 2, 2);
    const stray: UnitState = { ...soldier(s, 0)!, id: -999, x: 3, y: 3, soldier: { squad: 'militia', slot: 0, targetUnit: null }, effects: [] };
    s.units.push(stray);
    damageUnit(s, WORLD, enemy.id, 1e9, 'normal', HIT);
    damageUnit(s, WORLD, stray.id, 1e9, 'normal', HIT);
    damageUnit(s, WORLD, KING_ID, 1e9, 'normal', HIT);
    step(s, WORLD);
    expect(kingOf(s)).toBeUndefined();
    expect(s.timers).toEqual([]);
  });

  it('puts him by the barracks and not by the king when the squad follows the king', () => {
    const s = night(['reserve'], BUILT);
    tell(s, { type: 'squadFollow', squads: ['BI1'] });
    const king = kingOf(s)!;
    const at = fell(s, 0);
    drainEvents(s);
    stepTo(s, at + 1200);
    const returned = drainEvents(s).find((e) => e.type === 'soldierReturned') as { x: number; y: number };
    const place = slotPoint(WORLD, defaultPost(s, WORLD, 'BI1'), 0);
    expect(returned).toMatchObject({ x: place.x, y: place.y });
    expect(dist(returned, king)).toBeGreaterThan(4);
  });

  it('plays one seed as one night: twice the same step for step, and a journal of it plays back', () => {
    const play = (): { digests: string[]; returned: number } => {
      const s = battle(['reserve'], [['BI1', 'spearmen'], ['BA1', 'bowmen']], 21);
      tell(s, { type: 'squadHold', squads: ['BI1'], x: 3.5, y: 7.5 });
      tell(s, { type: 'startNight' });
      const digests: string[] = [];
      let returned = 0;
      for (let i = 0; i < 3000 && s.phase === 'night'; i += 1) {
        step(s, WORLD);
        returned += s.events.filter((e) => e.type === 'soldierReturned').length;
        digests.push(digestOf(s) + JSON.stringify(s.events.splice(0)));
      }
      return { digests, returned };
    };
    const a = play();
    expect(a.digests.length).toBeGreaterThan(300);
    expect(play()).toEqual(a);

    const s = battle(['reserve'], [['BI1', 'spearmen']], 21);
    const log = startLog(s);
    const cmds: Command[] = [{ type: 'squadHold', squads: ['BI1'], x: 3.5, y: 7.5 }, { type: 'startNight' }];
    for (const cmd of cmds) expect(issue(s, WORLD, log, cmd)).toEqual({ ok: true });
    step(s, WORLD);
    damageUnit(s, WORLD, soldierId(WORLD, 'BI1', 0), 1e9, 'normal', HIT);
    // The journal starts anew after what no command did, as the game does after a load.
    step(s, WORLD);
    const later = startLog(s);
    for (let i = 0; i < 640 && s.phase === 'night'; i += 1) step(s, WORLD);
    sealLog(s, later);
    expect(digestOf(replay(PERK_CONTENT, JSON.parse(JSON.stringify(later)) as typeof later).state)).toBe(later.outcome!.digest);
  });
});
