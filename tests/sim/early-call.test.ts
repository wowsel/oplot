/** The early call: a night's schedule is pulled forward when the field is clear and the next enemy is far off. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  TICKS_PER_SECOND, applyCommand, createGame, createWorld, endNight, fromSave, nightSchedule, step, toSave,
  type Content, type GameState, type World,
} from '../../src/sim';

const LAND = CONTENT.lands.greenford;
const GATE = LAND.gates[0].id;
const LEAD = 2.5;
const LEAD_TICKS = LEAD * TICKS_PER_SECOND;

/** The first land with a first night of three lone marauders: at once, at 20 s and at 30 s. */
function worldWith(earlyCallSec: number | undefined, first = [0, 20, 30]): World {
  const night = first.map((atSec) => ({ atSec, gateId: GATE, units: [{ enemy: 'marauder', count: 1 }] }));
  const content: Content = {
    ...CONTENT,
    combat: { ...CONTENT.combat, earlyCallSec },
    lands: { ...CONTENT.lands, greenford: { ...LAND, nights: [night, ...LAND.nights.slice(1)] } },
  };
  return createWorld(content, 'greenford');
}

function night(world: World): GameState {
  const s = createGame(world, { seed: 7 });
  expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
  return s;
}
const enemies = (s: GameState): number => s.units.filter((u) => u.side === 'enemy').length;
/** The field is cleared as a quick player clears it. */
const clear = (s: GameState): void => { s.units = s.units.filter((u) => u.side !== 'enemy'); };
const steps = (s: GameState, world: World, n: number): void => { for (let i = 0; i < n; i += 1) step(s, world); };

describe('the early call', () => {
  it('brings the next enemy to two and a half seconds from now once the field is clear, and the rest with it', () => {
    const world = worldWith(LEAD);
    const s = night(world);
    steps(s, world, 30);
    expect(enemies(s)).toBe(1);
    expect(s.spawns.map((x) => x.atTick)).toEqual([600, 900]);
    clear(s);
    step(s, world);
    expect(s.tick).toBe(31);
    expect(s.spawns.map((x) => x.atTick)).toEqual([31 + LEAD_TICKS, 31 + LEAD_TICKS + 300]);
    expect(s.pulledTicks).toBe(600 - 31 - LEAD_TICKS);
    // The called enemy comes on that step and no sooner.
    steps(s, world, LEAD_TICKS - 1);
    expect(enemies(s)).toBe(0);
    step(s, world);
    expect(enemies(s)).toBe(1);
    // And the one after it is called in its turn.
    clear(s);
    step(s, world);
    expect(s.spawns.map((x) => x.atTick)).toEqual([s.tick + LEAD_TICKS]);
  });

  it('does not come while an enemy is alive on the field', () => {
    const world = worldWith(LEAD);
    const s = night(world);
    steps(s, world, 90);
    expect(enemies(s)).toBe(1);
    expect(s.spawns.map((x) => x.atTick)).toEqual([600, 900]);
    expect(s.pulledTicks).toBe(0);
  });

  it('does not come while the next enemy is due within the two and a half seconds anyway', () => {
    const world = worldWith(LEAD, [0, 2, 30]);
    const s = night(world);
    step(s, world);
    clear(s);
    step(s, world);
    // The second is 2 s off: it stays where it was, and so does everything behind it.
    expect(s.spawns.map((x) => x.atTick)).toEqual([60, 900]);
    expect(s.pulledTicks).toBe(0);
  });

  it('never makes an enemy come later than the schedule has it', () => {
    const world = worldWith(LEAD);
    const s = night(world);
    for (let i = 0; i < 400 && s.phase === 'night'; i += 1) {
      if (i % 50 === 0) clear(s);
      step(s, world);
      const left = [600, 900].slice(2 - s.spawns.length);
      s.spawns.forEach((x, k) => expect(x.atTick).toBeLessThanOrEqual(left[k]));
    }
  });

  it('is off where the content does not name it', () => {
    const world = worldWith(undefined);
    const s = night(world);
    step(s, world);
    clear(s);
    steps(s, world, 60);
    expect(s.spawns.map((x) => x.atTick)).toEqual([600, 900]);
    expect(s.pulledTicks).toBe(0);
  });

  it('plays the same night the same way twice', () => {
    const run = (): GameState => {
      const world = worldWith(LEAD);
      const s = night(world);
      for (let i = 0; i < 300 && s.phase === 'night'; i += 1) { if (i === 40 || i === 160) clear(s); step(s, world); }
      return s;
    };
    expect(run()).toEqual(run());
  });

  it('shows in the night\'s schedule: a group still to come is `atSec − tick / 30` seconds away', () => {
    const world = worldWith(LEAD);
    const s = createGame(world, { seed: 7 });
    expect(nightSchedule(s, world).map((w) => w.atSec)).toEqual([0, 20, 30]);
    applyCommand(s, world, { type: 'startNight' });
    steps(s, world, 30);
    expect(nightSchedule(s, world).map((w) => w.atSec)).toEqual([0, 20, 30]);
    clear(s);
    step(s, world);
    const at = nightSchedule(s, world).map((w) => w.atSec);
    expect(at[1] - s.tick / TICKS_PER_SECOND).toBeCloseTo(LEAD, 9);
    expect(at[2] - at[1]).toBeCloseTo(10, 9);
    // The schedule's times and the steps the enemies really come on are the same thing.
    expect(s.spawns.map((x) => x.atTick)).toEqual(at.slice(1).map((sec) => Math.round(sec * TICKS_PER_SECOND)));
  });

  it('is forgotten by the morning, and a saved battle loads without it', () => {
    const world = worldWith(LEAD);
    const s = night(world);
    step(s, world);
    clear(s);
    step(s, world);
    expect(s.pulledTicks).toBeGreaterThan(0);
    s.spawns = [];
    endNight(s, world);
    expect(s).toMatchObject({ phase: 'day', pulledTicks: 0 });
    const save = JSON.parse(JSON.stringify(toSave(s, world))) as Record<string, unknown>;
    // A save holds no trace of the rule: one written before it is the same save.
    expect(Object.keys(save)).not.toContain('pulledTicks');
    const loaded = fromSave(save, world.content);
    expect(loaded).not.toBeNull();
    expect(loaded!.pulledTicks).toBe(0);
    s.events = [];
    expect(loaded).toEqual(s);
  });
});
