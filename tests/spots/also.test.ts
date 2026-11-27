/**
 * Plan 32, review item 10: a spot that takes buildings of more than one kind (`SpotDef.also`). What is
 * built on it is of the kind its variant belongs to: its price, its squad, its upgrades and its save
 * go by that kind. No land of the game has such a spot yet; the land and the prices are this file's own.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  applyCommand, buildingAt, createGame, createWorld, fromSave, kindsOf, offersAt, price, soldiersOf, toSave,
  type Command, type Content, type GameState, type LandDef, type ModDef,
} from '../../src/sim';
import { SENSIBLE, TROOPS, nextPurchase, type Strategy, type Wish } from '../../src/balance';

const BASE = CONTENT.lands.greenford;
/** The ford with one barracks spot of each kind taking the other kind too, and one of each left as it is. */
const spotsWith = (also: boolean): LandDef['spots'] => BASE.spots.map((s) => (!also ? s : s.id === 'BI1' ? { ...s, also: ['archers'] as const } : s.id === 'BA1' ? { ...s, also: ['infantry'] as const } : s));
const LOCK: ModDef = { id: 'nobows', kind: 'perk', group: 'fort', flags: ['lock.bowmen'] };
const content = (also: boolean): Content => ({
  ...CONTENT,
  // The two kinds at two prices: which one is paid tells which kind was built.
  buildings: { ...CONTENT.buildings, archers: { ...CONTENT.buildings.archers, costs: [7, 8, 11] } },
  mods: { ...CONTENT.mods, nobows: LOCK },
  lands: { greenford: { ...BASE, spots: spotsWith(also) } },
});
const BOTH = content(true), PLAIN = content(false);
const WORLD = createWorld(BOTH, 'greenford'), OLD = createWorld(PLAIN, 'greenford');

const game = (world = WORLD, perks: string[] = []): GameState => { const s = createGame(world, { seed: 1, loadout: { perks, mutations: [] } }); s.gold = 100; return s; };
const tell = (s: GameState, cmd: Command, world = WORLD) => applyCommand(s, world, cmd);
const ids = (s: GameState, spotId: string, world = WORLD): string[] => offersAt(s, world, spotId).map((o) => `${o.kind}:${o.variant.id}`);

describe('a spot of two kinds', () => {
  it('offers the variants of its own kind first and of the other after, and a spot of one kind what it always did', () => {
    const s = game();
    expect(kindsOf(WORLD.spots.get('BI1')!)).toEqual(['infantry', 'archers']);
    expect(kindsOf(WORLD.spots.get('BI2')!)).toEqual(['infantry']);
    expect(ids(s, 'BI1')).toEqual(['infantry:spearmen', 'infantry:shieldbearers', 'archers:bowmen', 'archers:crossbowmen']);
    expect(ids(s, 'BA1')).toEqual(['archers:bowmen', 'archers:crossbowmen', 'infantry:spearmen', 'infantry:shieldbearers']);
    expect(ids(s, 'BI2')).toEqual(['infantry:spearmen', 'infantry:shieldbearers']);
    expect(ids(s, 'BA2')).toEqual(['archers:bowmen', 'archers:crossbowmen']);
    expect(ids(s, 'castle').every((x) => x.startsWith('castle:'))).toBe(true);
    expect(ids(s, 'nowhere')).toEqual([]);
    // A perk that shuts a variant shuts it on every spot.
    expect(ids(game(WORLD, ['nobows']), 'BI1')).toEqual(['infantry:spearmen', 'infantry:shieldbearers', 'archers:crossbowmen']);
  });

  it('is built on with a variant of either kind: the building is of that kind, at that kind\'s price, with that kind\'s squad and upgrades', () => {
    const s = game();
    expect(tell(s, { type: 'build', spotId: 'BI1', variantId: 'bowmen' })).toEqual({ ok: true });
    expect(buildingAt(s, 'BI1')).toMatchObject({ kind: 'archers', variantId: 'bowmen', level: 1 });
    expect(s.gold).toBe(100 - 7);
    expect(soldiersOf(s, 'BI1').map((u) => u.kind)).toEqual(['bowman', 'bowman', 'bowman', 'bowman']);
    expect(tell(s, { type: 'build', spotId: 'BA1', variantId: 'shieldbearers' })).toEqual({ ok: true });
    expect(buildingAt(s, 'BA1')).toMatchObject({ kind: 'infantry', variantId: 'shieldbearers' });
    expect(s.gold).toBe(100 - 7 - 5);
    expect(soldiersOf(s, 'BA1').map((u) => u.kind)).toEqual(['shieldbearer', 'shieldbearer', 'shieldbearer']);
    // Its own kind as ever.
    expect(tell(s, { type: 'build', spotId: 'BI2', variantId: 'spearmen' })).toEqual({ ok: true });
    expect(buildingAt(s, 'BI2')!.kind).toBe('infantry');
    // The upgrade is priced by what stands there.
    tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
    const before = s.gold;
    expect(tell(s, { type: 'upgrade', spotId: 'BI1' })).toEqual({ ok: true });
    expect(before - s.gold).toBe(price(s, WORLD, 'archers', 2, 'bowmen'));
    expect(before - s.gold).toBe(8);
    // Occupied is occupied, whatever the kind.
    expect(tell(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' })).toEqual({ ok: false, reason: 'occupied' });
  });

  it('refuses a variant of a kind it does not take, and one a perk has shut; a spot without `also` refuses the other kind as before', () => {
    const s = game(), before = JSON.stringify(s);
    expect(tell(s, { type: 'build', spotId: 'BI2', variantId: 'bowmen' })).toEqual({ ok: false, reason: 'unknown-variant' });
    expect(tell(s, { type: 'build', spotId: 'BA2', variantId: 'spearmen' })).toEqual({ ok: false, reason: 'unknown-variant' });
    expect(tell(s, { type: 'build', spotId: 'BI1', variantId: 'arrowtower' })).toEqual({ ok: false, reason: 'unknown-variant' });
    expect(JSON.stringify(s)).toBe(before);
    expect(tell(game(WORLD, ['nobows']), { type: 'build', spotId: 'BI1', variantId: 'bowmen' })).toEqual({ ok: false, reason: 'unknown-variant' });
    const old = game(OLD);
    expect(tell(old, { type: 'build', spotId: 'BI1', variantId: 'bowmen' }, OLD)).toEqual({ ok: false, reason: 'unknown-variant' });
    expect(tell(old, { type: 'build', spotId: 'BA1', variantId: 'shieldbearers' }, OLD)).toEqual({ ok: false, reason: 'unknown-variant' });
  });
});

describe('a save', () => {
  it('with archers on an infantry spot that also takes archery loads, and plays on as it was', () => {
    const s = game();
    tell(s, { type: 'build', spotId: 'BI1', variantId: 'bowmen' });
    tell(s, { type: 'build', spotId: 'BA1', variantId: 'spearmen' });
    tell(s, { type: 'build', spotId: 'BI2', variantId: 'shieldbearers' });
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    const loaded = fromSave(save, BOTH);
    expect(loaded).not.toBeNull();
    expect(buildingAt(loaded!, 'BI1')).toMatchObject({ kind: 'archers', variantId: 'bowmen' });
    expect(buildingAt(loaded!, 'BA1')).toMatchObject({ kind: 'infantry', variantId: 'spearmen' });
    expect(buildingAt(loaded!, 'BI2')).toMatchObject({ kind: 'infantry', variantId: 'shieldbearers' });
    expect(soldiersOf(loaded!, 'BI1').map((u) => u.kind)).toEqual(['bowman', 'bowman', 'bowman', 'bowman']);
    expect(JSON.parse(JSON.stringify(toSave(loaded!, WORLD)))).toEqual(save);
  });

  it('with archers on an infantry spot that takes infantry alone is refused, as before', () => {
    const s = game();
    tell(s, { type: 'build', spotId: 'BI1', variantId: 'bowmen' });
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(fromSave(save, PLAIN)).toBeNull();
    // And one a perk of the save's loadout shuts is refused on the spot of two kinds too.
    expect(fromSave({ ...save, loadout: { perks: ['nobows'], mutations: [] } }, BOTH)).toBeNull();
  });
});

describe('the bots\' buying', () => {
  const wants = (...list: [string, string, number][]): Strategy => ({ id: 'test', title: 'test', king: 'lane', wishes: () => list.map(([spotId, variantId, level]): Wish => ({ spotId, variantId, level: level as 1 | 2 | 3 })) });
  it('takes a wish for the other kind on a spot of two kinds, at that kind\'s price, and raises what stands there', () => {
    const s = game();
    s.gold = 6;
    // Six is enough for infantry (5) and not for archers (7): the wish waits.
    expect(nextPurchase(s, WORLD, wants(['BI1', 'bowmen', 1]))).toBeNull();
    s.gold = 7;
    expect(nextPurchase(s, WORLD, wants(['BI1', 'bowmen', 1]))).toEqual({ type: 'build', spotId: 'BI1', variantId: 'bowmen' });
    expect(nextPurchase(s, WORLD, wants(['BI2', 'spearmen', 1]))).toEqual({ type: 'build', spotId: 'BI2', variantId: 'spearmen' });
    // A variant the spot does not take is passed over, as a locked one is.
    expect(nextPurchase(s, WORLD, wants(['BI2', 'bowmen', 1], ['BA2', 'bowmen', 1]))).toEqual({ type: 'build', spotId: 'BA2', variantId: 'bowmen' });
    tell(s, { type: 'build', spotId: 'BI1', variantId: 'bowmen' });
    s.gold = 100;
    tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
    s.gold = 7;
    expect(nextPurchase(s, WORLD, wants(['BI1', 'bowmen', 2]))).toBeNull();
    s.gold = 8;
    expect(nextPurchase(s, WORLD, wants(['BI1', 'bowmen', 2]))).toEqual({ type: 'upgrade', spotId: 'BI1' });
  });

  it('goes by a spot\'s own kind as ever: the strategies build on a spot of two kinds what they built on it before', () => {
    for (const strategy of [SENSIBLE, TROOPS]) {
      const built = (world: typeof WORLD): string[] => {
        const s = createGame(world, { seed: 1 });
        s.gold = 500;
        const out: string[] = [];
        for (let i = 0; i < 60; i += 1) {
          const cmd = nextPurchase(s, world, strategy);
          if (!cmd) break;
          expect(applyCommand(s, world, cmd), JSON.stringify(cmd)).toEqual({ ok: true });
          out.push(JSON.stringify(cmd));
        }
        return out;
      };
      const both = built(WORLD);
      expect(both.length).toBeGreaterThan(8);
      expect(both, strategy.id).toEqual(built(OLD));
    }
  });
});
