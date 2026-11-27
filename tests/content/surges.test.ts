/** Plan 13: a night is a few surges; in a surge every gate of the night sends its pack at the same moment. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { night, surgesOf } from '../../src/content/lands/surges';
import { createGame, createWorld, nightSchedule } from '../../src/sim';

describe('a night\'s record', () => {
  const gates = { W: 'west', E: 'east' };

  it('is read surge by surge: one group a gate, the kinds in the order they come out', () => {
    expect(night('0: W m4 h2 | E m3; 20: W a1 r1 | E c1', gates)).toEqual([
      { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 4 }, { enemy: 'hound', count: 2 }] },
      { atSec: 0, gateId: 'east', units: [{ enemy: 'marauder', count: 3 }] },
      { atSec: 20, gateId: 'west', units: [{ enemy: 'armored', count: 1 }, { enemy: 'ram', count: 1 }] },
      { atSec: 20, gateId: 'east', units: [{ enemy: 'chief', count: 1 }] },
    ]);
  });

  it('is refused when a gate, a kind or a count is not one', () => {
    for (const bad of ['0: N m3', '0: W x3', '0: W m0', '0: W', 'W m3', 'soon: W m3']) expect(() => night(bad, gates), bad).toThrow();
  });

  it('is gathered back into its surges for a screen: which surge of how many, when, through which gates, how many of what', () => {
    const surges = surgesOf(night('20: W a1 | E m2; 0: W m4 h2 | E m3', gates));
    expect(surges).toEqual([
      { index: 1, of: 2, atSec: 0, gates: [{ gateId: 'west', units: [{ enemy: 'marauder', count: 4 }, { enemy: 'hound', count: 2 }] }, { gateId: 'east', units: [{ enemy: 'marauder', count: 3 }] }] },
      { index: 2, of: 2, atSec: 20, gates: [{ gateId: 'west', units: [{ enemy: 'armored', count: 1 }] }, { gateId: 'east', units: [{ enemy: 'marauder', count: 2 }] }] },
    ]);
    // Two groups of one gate at one moment are one pack.
    expect(surgesOf([{ atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 2 }] }, { atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 1 }] }])[0].gates)
      .toEqual([{ gateId: 'west', units: [{ enemy: 'hound', count: 3 }] }]);
  });
});

describe.each(Object.keys(CONTENT.lands))('the nights of %s', (landId) => {
  const land = CONTENT.lands[landId];
  const gatesOf = (n: number): string[] => [...new Set(land.nights[n - 1].map((w) => w.gateId))].sort();

  it.skipIf(land.march)('come through one gate on nights 1 and 2, through two on night 3, and through three or more from night 5', () => {
    expect(gatesOf(1)).toHaveLength(1);
    expect(gatesOf(2)).toHaveLength(1);
    expect(gatesOf(3)).toHaveLength(2);
    for (let n = 5; n <= 10; n += 1) expect(gatesOf(n).length, `night ${n}`).toBeGreaterThanOrEqual(3);
  });

  // A land of the march has one road and, later, a second way into it: every gate sends from the night it opens.
  it.runIf(land.march)('come through every gate that is open, from the night it opens: one on the first night, two after', () => {
    for (let n = 1; n <= 10; n += 1) expect(gatesOf(n), `night ${n}`).toEqual(land.gates.filter((g) => g.firstNight <= n).map((g) => g.id).sort());
    expect(gatesOf(1), 'night 1').toHaveLength(1);
    for (let n = 2; n <= 10; n += 1) expect(gatesOf(n), `night ${n}`).toHaveLength(2);
  });

  // The pass from its sixth night (the owner, 2026-10-08: "что это за волны когда под конец игры выходят по 5
  // самых слабых мобов на линии"): a surge comes by one gate or by two, never by all four, and the night by all.
  const byTwo = (n: number): boolean => landId === 'stonepass' && n >= 6;
  it('send a pack through every gate of the night in every surge; on the pass from the sixth night, through two gates at most', () => {
    land.nights.forEach((schedule, i) => {
      const surges = surgesOf(schedule);
      expect(surges.length, `night ${i + 1}`).toBeGreaterThanOrEqual(3);
      for (const s of surges) {
        const gates = s.gates.map((g) => g.gateId).sort();
        if (!byTwo(i + 1)) expect(gates, `night ${i + 1} surge ${s.index}`).toEqual(gatesOf(i + 1));
        else expect(gates.length, `night ${i + 1} surge ${s.index}`).toBeLessThanOrEqual(2);
      }
      if (byTwo(i + 1)) expect([...new Set(surges.flatMap((s) => s.gates.map((g) => g.gateId)))].sort(), `night ${i + 1}`).toEqual(gatesOf(i + 1));
    });
  });

  // The owner's word after playing the first land: the pauses between the surges were twice too long.
  // Its surges come 6 to 12 seconds apart; the second land keeps 10 to 24 until its own pass.
  // On a land of the march the step goes by the road: no longer than half of what a marauder takes to
  // walk the first road, so that a pack is still on the road when the next comes in.
  const half = Math.round(createWorld(CONTENT, landId).lanes.get(land.lanes[0].gateId)!.track.length / CONTENT.units.marauder.speed / 2);
  const [nearest, furthest] = landId === 'greenford' ? [6, 12] : land.march ? [8, half] : [10, 24];
  it(`keep the surges ${nearest} to ${furthest} seconds apart`, () => {
    land.nights.forEach((schedule, i) => {
      const at = surgesOf(schedule).map((s) => s.atSec);
      expect(at[0]).toBe(0);
      for (let k = 1; k < at.length; k += 1) {
        expect(at[k] - at[k - 1], `night ${i + 1}`).toBeGreaterThanOrEqual(nearest);
        expect(at[k] - at[k - 1], `night ${i + 1}`).toBeLessThanOrEqual(furthest);
      }
    });
  });

  it('can be read from the battle before the night: the schedule of the coming night gives the same surges', () => {
    const world = createWorld(CONTENT, landId);
    const state = createGame(world, { seed: 1 });
    expect(surgesOf(nightSchedule(state, world))).toEqual(surgesOf(land.nights[0]));
  });
});
