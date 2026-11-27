import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { CASTLE_SPOT, buildingsInOrder, fromSave, toSave, type SaveV2 } from '../../src/sim';
import { WORLD, accept, newGame, quietNight } from '../helpers';

/** A battle with a bit of everything: upgrades, a granary mid-count, a ruined mine, scores. */
function busyGame() {
  const s = newGame(100);
  accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
  accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
  accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
  accept(s, { type: 'build', spotId: 'T1', variantId: 'catapult' });
  accept(s, { type: 'upgrade', spotId: 'T1' });
  quietNight(s);
  quietNight(s);
  s.buildings.R1.ruined = true;
  s.buildings.R1.hp = 0;
  s.events = [];
  return s;
}

const roundTrip = (save: SaveV2) => JSON.parse(JSON.stringify(save)) as unknown;

describe('save and load', () => {
  it('restores the same battle after a trip through JSON', () => {
    const s = busyGame();
    const loaded = fromSave(roundTrip(toSave(s, WORLD)), CONTENT);
    expect(loaded).toEqual(s);
  });

  it('restores the health a variant gives: a level 2 citadel comes back with 1690', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    s.events = [];
    const loaded = fromSave(roundTrip(toSave(s, WORLD)), CONTENT)!;
    expect(loaded.buildings[CASTLE_SPOT].hp).toBe(1690);
    expect(loaded).toEqual(s);
  });

  it('saves only during the day', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    expect(() => toSave(s, WORLD)).toThrow(/cannot save during night/);
  });

  it('does not share arrays or objects with the live state', () => {
    const s = busyGame();
    const save = toSave(s, WORLD);
    s.nightScores.push(1);
    s.loadout.perks.push('x');
    expect(save.nightScores).toHaveLength(2);
    expect(save.loadout.perks).toEqual([]);
  });
});

describe('a loaded battle', () => {
  it('plays on exactly like the one that was saved', () => {
    const live = busyGame();
    const loaded = fromSave(roundTrip(toSave(live, WORLD)), CONTENT)!;
    for (const s of [live, loaded]) {
      accept(s, { type: 'repair', spotId: 'R1' });
      quietNight(s);
      s.events = [];
    }
    expect(loaded).toEqual(live);
    // The order of keys differs (build order against land order); the order of iteration must not.
    expect(buildingsInOrder(loaded, WORLD).map((b) => b.spotId)).toEqual(buildingsInOrder(live, WORLD).map((b) => b.spotId));
  });
});

describe('fromSave rejects anything that is not a valid save', () => {
  const good = () => roundTrip(toSave(busyGame(), WORLD)) as Record<string, any>;
  const broken: [string, (s: Record<string, any>) => unknown][] = [
    ['not an object', () => 'hello'],
    ['null', () => null],
    ['an array', () => []],
    ['another version', (s) => ({ ...s, version: 1 })],
    ['an unknown land', (s) => ({ ...s, landId: 'nowhere' })],
    ['a fractional seed', (s) => ({ ...s, seed: 1.5 })],
    ['a seed that does not fit 32 bits', (s) => ({ ...s, seed: 2 ** 40 })],
    ['a land named like a built-in property', (s) => ({ ...s, landId: 'constructor' })],
    ['day zero', (s) => ({ ...s, day: 0 })],
    ['a day past the last night', (s) => ({ ...s, day: 11 })],
    ['negative gold', (s) => ({ ...s, gold: -1 })],
    ['gold as text', (s) => ({ ...s, gold: '12' })],
    ['scores that do not match the day', (s) => ({ ...s, nightScores: [] })],
    ['no buildings list', (s) => ({ ...s, buildings: undefined })],
    ['no castle', (s) => ({ ...s, buildings: s.buildings.filter((b: any) => b.spotId !== 'castle') })],
    ['an unknown spot', (s) => ({ ...s, buildings: [...s.buildings, { spotId: 'Z9', variantId: 'wall', level: 1, ruined: false, growth: 0 }] })],
    ['the same spot twice', (s) => ({ ...s, buildings: [...s.buildings, s.buildings[1]] })],
    ['a variant of another building', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'M1' ? { ...b, variantId: 'quarry' } : b)) })],
    ['level 4', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, level: 4 } : b)) })],
    ['a building above the castle level', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, level: 3 } : b)) })],
    ['a ruined tower', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, ruined: true } : b)) })],
    ['a level 1 castle with a variant', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, level: 1 } : b)) })],
    ['a level 2 castle without a variant', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, variantId: null } : b)) })],
    ['negative growth', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'M1' ? { ...b, growth: -1 } : b)) })],
    ['a broken loadout', (s) => ({ ...s, loadout: { perks: [1], mutations: [] } })],
    ['a missing modifier state', (s) => ({ ...s, modState: null })],
    ['a negative day timer', (s) => ({ ...s, dayTicksLeft: -5 })],
    ['a fractional day timer', (s) => ({ ...s, dayTicksLeft: 1.5 })],
    ['a ruined castle', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, ruined: true } : b)) })],
  ];

  it.each(broken)('%s', (_name, mutate) => {
    expect(fromSave(mutate(good()), CONTENT)).toBeNull();
  });

  it('accepts the untouched save, so the cases above fail for their own reason', () => {
    expect(fromSave(good(), CONTENT)).not.toBeNull();
  });
});
