/**
 * The owner's word after his fifth game (9848, «довольно легко, но интересно»): the chiefs are too strong
 * at the end, a lesser boss is wanted about the fifth night, the chiefs a little weaker and everyone else
 * a little stronger.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';

const { units, lands } = CONTENT;
/** The gates of a night and what comes through each, surge by surge. */
const surges = (landId: string, night: number): { atSec: number; gateId: string; enemy: string; count: number }[] =>
  lands[landId].nights[night - 1].flatMap((w) => w.units.map((u) => ({ atSec: w.atSec, gateId: w.gateId, ...u })));

describe('the brute, a lesser boss', () => {
  it('is a raider in heavy armour: about a third of the chief in health, about six tenths of his blow, a little faster', () => {
    const { brute, chief } = units;
    expect(brute).toMatchObject({ id: 'brute', side: 'enemy', behaviour: 'raider', armor: 'heavy', base: 'chief' });
    expect(brute.hp / chief.hp).toBeGreaterThan(0.28);
    expect(brute.hp / chief.hp).toBeLessThan(0.4);
    expect(brute.attack.damage / chief.attack.damage).toBeGreaterThan(0.5);
    expect(brute.attack.damage / chief.attack.damage).toBeLessThan(0.7);
    expect(brute.speed).toBeGreaterThan(chief.speed);
    expect(brute.speed).toBeLessThan(units.marauder.speed);
    // Not a wall-breaker: his blow is a raider's, not a ram's.
    expect(brute.attack.damageType).toBe('normal');
    expect(brute.traits ?? []).not.toContain('siege');
    expect(brute.attack.intervalSec).toBeGreaterThanOrEqual(0.6);
  });

  it('has a name and a line for the scouts', () => {
    expect(STR['unit.brute']).toBe('Громила');
    expect(STR['unit.brute.desc'].length).toBeGreaterThan(20);
    expect(STR['unit.brute.desc']).not.toMatch(/\n/);
  });

  for (const landId of ['greenford', 'stonepass']) {
    it(`${landId}: one comes on the fifth night, in the third surge, by a gate that is not the hounds' gate of that night`, () => {
      const night = surges(landId, 5);
      const brutes = night.filter((g) => g.enemy === 'brute');
      expect(brutes.map((g) => g.count)).toEqual([1]);
      const times = [...new Set(night.map((g) => g.atSec))].sort((a, b) => a - b);
      expect(brutes[0].atSec).toBe(times[2]);
      // The hounds' gate: the one most of the night's hounds come by.
      const hounds = new Map<string, number>();
      for (const g of night) if (g.enemy === 'hound') hounds.set(g.gateId, (hounds.get(g.gateId) ?? 0) + g.count);
      const houndGate = [...hounds].sort((a, b) => b[1] - a[1])[0][0];
      expect(brutes[0].gateId).not.toBe(houndGate);
      // And no brute before the fifth night.
      for (let n = 1; n < 5; n += 1) expect(surges(landId, n).filter((g) => g.enemy === 'brute')).toEqual([]);
    });

  }
});

describe('the enemies after the owner\'s fifth game', () => {
  it('the chief is cut by about fifteen in a hundred, in health and in his blow, and in nothing else', () => {
    expect(units.chief).toMatchObject({ hp: 1530, armor: 'heavy', speed: 0.85, radius: 0.45 });
    expect(units.chief.attack).toEqual({ damage: 34, damageType: 'normal', intervalSec: 1.8, range: 1.6, area: 1.5 });
  });

  // Asked for: about a tenth more health and five to ten in a hundred more of a blow. Measured, that and
  // the brute took the bots' rows without perks from 34 / 22 to 18 / 4 in a hundred, so it was softened, as
  // the task said to do first: about a twentieth of both. The marauder stays within four bolts of a crossbow.
  it('the rest are a little stronger: about a twentieth more health and as much more of a blow', () => {
    const was = { marauder: [54, 5], hound: [32, 5], armored: [200, 12], ram: [280, 28] } as const;
    for (const [id, [hp, damage]] of Object.entries(was)) {
      expect([id, units[id].hp / hp > 1.03 && units[id].hp / hp < 1.08]).toEqual([id, true]);
      expect([id, units[id].attack.damage / damage >= 1.04 && units[id].attack.damage / damage <= 1.06]).toEqual([id, true]);
    }
    expect(units.marauder.hp).toBeLessThanOrEqual(4 * units.crossbowman.attack.damage);
    // The hound is as fast as it was.
    expect(units.hound.speed).toBe(2.5);
  });
});
