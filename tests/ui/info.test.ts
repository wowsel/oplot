import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { STR } from '../../src/content/strings.ru';
import { applyCommand, buildingAt, createGame, createWorld, step, type GameState, type Reject } from '../../src/sim';
import { buildOffer, dashDamage, enemiesLeft, upgradeGains, upgradeOffer } from '../../src/ui/cards/info';
import { gainsText } from '../../src/ui/cards/parts';
import { REJECT, UI } from '../../src/ui/strings';

const world = createWorld(CONTENT, 'greenford');
// The numbers of the balance change; the tests read them from the game's data.
const B = CONTENT.buildings;
const fresh = (gold = 100): GameState => {
  const s = createGame(world, { seed: 3 });
  s.gold = gold;
  return s;
};
const ok = (state: GameState, cmd: Parameters<typeof applyCommand>[2]): void => {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
};

describe('what a card offers', () => {
  it('offers the variants of an empty spot at the price of the building', () => {
    const state = fresh();
    const offer = buildOffer(state, world, 'T1')!;
    expect(offer.kind).toBe('tower');
    expect(offer.cost).toBe(B.tower.costs[0]);
    expect(offer.variants.map((v) => v.id)).toEqual(B.tower.variants.filter((v) => !v.locked).map((v) => v.id));
    expect(offer.blocked).toBeNull();
  });

  it('prices every variant at its own price: to build, and each level after', () => {
    for (const kind of ['mill', 'mine', 'tower'] as const) {
      const spot = world.land.spots.find((sp) => sp.kind === kind)!.id;
      for (const v of B[kind].variants.filter((x) => !x.locked)) {
        const state = fresh(10000);
        const costs = v.costs ?? B[kind].costs;
        expect(buildOffer(state, world, spot)!.costs[v.id]).toBe(costs[0]);
        ok(state, { type: 'build', spotId: spot, variantId: v.id });
        buildingAt(state, 'castle')!.level = 3;
        for (const level of [2, 3]) {
          const up = upgradeOffer(state, world, buildingAt(state, spot)!);
          if (!('target' in up)) throw new Error('no upgrade offered');
          const before = state.gold;
          expect(up.cost).toBe(costs[level - 1]);
          ok(state, { type: 'upgrade', spotId: spot });
          expect(before - state.gold).toBe(up.cost);
        }
      }
    }
  });

  it('a variant with a price of its own is the game\'s, not a guess: some variant is priced apart from its building', () => {
    // If the balance drops per-variant prices this fails, and the check above loses its point: look again.
    const apart = Object.values(B).flatMap((b) => b.variants.filter((v) => v.costs && v.costs.some((c, i) => c !== b.costs[i])));
    expect(apart.length).toBeGreaterThan(0);
  });

  it('blocks each variant by its own price', () => {
    const state = fresh(0);
    const offer = buildOffer(state, world, world.land.spots.find((sp) => sp.kind === 'mill')!.id)!;
    for (const v of offer.variants) expect(offer.blockedBy[v.id]).toEqual({ why: 'gold', missing: offer.costs[v.id] });
  });

  it('says how much gold is missing', () => {
    const state = fresh(B.wall.costs[0]);
    expect(B.mine.costs[0]).toBeGreaterThan(B.wall.costs[0]);
    expect(buildOffer(state, world, 'R1')!.blocked).toEqual({ why: 'gold', missing: B.mine.costs[0] - B.wall.costs[0] });
    expect(buildOffer(state, world, 'W1')!.blocked).toBeNull();
  });

  it('offers nothing to build where something stands, or where there is no spot', () => {
    const state = fresh();
    ok(state, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    expect(buildOffer(state, world, 'T1')).toBeNull();
    expect(buildOffer(state, world, 'castle')).toBeNull();
    expect(buildOffer(state, world, 'nowhere')).toBeNull();
  });

  it('holds a building back at the level of the castle, and says which castle is needed', () => {
    const state = fresh(100);
    ok(state, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    const up = upgradeOffer(state, world, buildingAt(state, 'T1')!);
    expect(up).toMatchObject({ target: 2, cost: B.tower.costs[1], variants: null, blocked: { why: 'castle', needs: 2 } });
    // The offer and the game agree.
    expect(applyCommand(state, world, { type: 'upgrade', spotId: 'T1' })).toEqual({ ok: false, reason: 'castle-level' });
  });

  it('makes the castle pick what it becomes at its first upgrade, and only then', () => {
    const state = fresh(100);
    const castle = buildingAt(state, 'castle')!;
    const first = upgradeOffer(state, world, castle);
    expect(first).toMatchObject({ target: 2, cost: B.castle.costs[1], blocked: null });
    expect('variants' in first && first.variants?.map((v) => v.id)).toEqual(B.castle.variants.filter((v) => !v.locked).map((v) => v.id));
    ok(state, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
    const second = upgradeOffer(state, world, castle);
    expect(second).toMatchObject({ target: 3, cost: B.castle.costs[2], variants: null, blocked: null });
  });

  it('lets a building follow the castle up, and stops at the third level', () => {
    const state = fresh(200);
    ok(state, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    ok(state, { type: 'upgrade', spotId: 'castle', variantId: 'citadel' });
    const tower = buildingAt(state, 'T1')!;
    expect(upgradeOffer(state, world, tower)).toMatchObject({ target: 2, blocked: null });
    ok(state, { type: 'upgrade', spotId: 'T1' });
    expect(upgradeOffer(state, world, tower)).toMatchObject({ target: 3, blocked: { why: 'castle', needs: 3 } });
    ok(state, { type: 'upgrade', spotId: 'castle' });
    ok(state, { type: 'upgrade', spotId: 'T1' });
    expect(upgradeOffer(state, world, tower)).toEqual({ blocked: { why: 'max' } });
    expect(upgradeOffer(state, world, buildingAt(state, 'castle')!)).toEqual({ blocked: { why: 'max' } });
  });

  it('names the lack of gold when the castle allows the upgrade', () => {
    const state = fresh(B.castle.costs[1] - 3);
    expect(upgradeOffer(state, world, buildingAt(state, 'castle')!)).toMatchObject({ blocked: { why: 'gold', missing: 3 } });
  });

  it('shows the price with the quarry\'s discount, as the game charges it', () => {
    const state = fresh(100);
    const full = buildOffer(state, world, 'T1')!.cost;
    expect(full).toBe(B.tower.costs[0]);
    ok(state, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    const cheap = buildOffer(state, world, 'T1')!.cost;
    expect(cheap).toBeLessThan(full);
    const gold = state.gold;
    ok(state, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    expect(state.gold).toBe(gold - cheap);
  });

  it('counts the enemies still to come together with those on the field', () => {
    const state = fresh();
    expect(enemiesLeft(state)).toBe(0);
    ok(state, { type: 'startNight' });
    const tonight = CONTENT.lands.greenford.nights[0].reduce((n, w) => n + w.units.reduce((m, u) => m + u.count, 0), 0);
    expect(enemiesLeft(state)).toBe(tonight);
    for (let i = 0; i < 90; i += 1) step(state, world);
    expect(state.units.some((u) => u.side === 'enemy')).toBe(true);
    expect(enemiesLeft(state)).toBe(tonight);
  });
});

describe('texts', () => {
  it('has a line for every refusal', () => {
    const all: Reject[] = [
      'wrong-phase', 'unknown-spot', 'occupied', 'unknown-variant', 'not-built', 'max-level', 'castle-level', 'needs-variant',
      'variant-fixed', 'ruined', 'not-ruined', 'no-gold', 'bad-direction', 'king-down', 'not-ready', 'unknown-squad', 'bad-point',
    ];
    expect(Object.keys(REJECT).sort()).toEqual([...all].sort());
    // What the buttons already show is not said again.
    expect(REJECT['not-ready']).toBe('');
    expect(REJECT['king-down']).toBe('');
    expect(REJECT['no-gold']).not.toBe('');
  });

  it('names every building, variant and unit the cards show', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      expect(STR[`building.${def.kind}`], def.kind).toBeTruthy();
      for (const v of def.variants) {
        expect(STR[`variant.${v.id}.name`], v.id).toBeTruthy();
        expect(STR[`variant.${v.id}.desc`], v.id).toBeTruthy();
      }
    }
    for (const id of Object.keys(CONTENT.units)) expect(STR[`unit.${id}`], id).toBeTruthy();
  });

  it('speaks Russian', () => {
    // A row of a table (a key and what it does) is read as one text.
    const said = (v: unknown): string[] => (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string') ? [v.join(' — ')]
      : typeof v === 'function' ? [String((v as (...a: unknown[]) => unknown)(1, 10))]
      : typeof v === 'string' ? [v] : Object.values(v as object).flatMap(said));
    // The switch of the language names the other one in its own letters; a number and a pair of quotes have no letters.
    const texts = Object.entries(UI).filter(([key]) => !['langSwitch', 'decimal', 'quoted'].includes(key)).flatMap(([, v]) => said(v));
    for (const t of [...texts, ...Object.values(REJECT).filter((r) => r !== '')]) expect(t, t).toMatch(/[А-Яа-яЁё]/);
  });
});

describe('what the next level gives', () => {
  const built = (spotId: string, variantId: string) => {
    const s = fresh(500);
    expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
    return s;
  };
  const gain = (list: ReturnType<typeof upgradeGains>, what: string) => list.find((g) => g.what === what);

  it('is more income and more health for a mill, by the numbers of the game', () => {
    const s = built('M1', 'windmill');
    const mill = CONTENT.buildings.mill;
    const income = mill.variants.find((v) => v.id === 'windmill')!.income as unknown as { perLevel: number[] };
    const gains = upgradeGains(s, world, s.buildings.M1, 2);
    expect(gain(gains, 'income')).toEqual({ what: 'income', from: income.perLevel[0], to: income.perLevel[1] });
    expect(gain(gains, 'hp')).toEqual({ what: 'hp', from: mill.hp[0], to: mill.hp[1] });
  });

  it('is a higher ceiling for an income that grows by itself', () => {
    const s = built('M1', 'granary');
    const caps = (CONTENT.buildings.mill.variants.find((v) => v.id === 'granary')!.income as unknown as { capPerLevel: number[] }).capPerLevel;
    expect(gain(upgradeGains(s, world, s.buildings.M1, 2), 'incomeCap')).toEqual({ what: 'incomeCap', from: caps[0], to: caps[1] });
  });

  it('is one more soldier, and stronger ones, for a barracks', () => {
    const s = built('BA1', 'bowmen');
    const size = CONTENT.buildings.archers.variants.find((v) => v.id === 'bowmen')!.squad!.size;
    const gains = upgradeGains(s, world, s.buildings.BA1, 2);
    expect(gain(gains, 'soldiers')).toEqual({ what: 'soldiers', from: size, to: size + 1 });
    const dmg = gain(gains, 'soldierDamage')!;
    expect(dmg.to / dmg.from).toBeCloseTo(CONTENT.combat.squadLevelMul[1] / CONTENT.combat.squadLevelMul[0], 6);
  });

  it('is a heavier shot for a tower', () => {
    const s = built('T1', 'arrowtower');
    const dmg = gain(upgradeGains(s, world, s.buildings.T1, 2), 'damage')!;
    expect(dmg.to / dmg.from).toBeCloseTo(CONTENT.combat.shotDamageByLevel[1] / CONTENT.combat.shotDamageByLevel[0], 6);
    expect(gain(upgradeGains(s, world, s.buildings.T1, 2), 'income')).toBeUndefined();
  });

  it('depends on what the castle becomes', () => {
    const s = fresh(500);
    const castle = s.buildings.castle;
    const citadel = upgradeGains(s, world, castle, 2, 'citadel');
    const court = upgradeGains(s, world, castle, 2, 'court');
    expect(gain(citadel, 'hp')!.to).toBeGreaterThan(gain(court, 'hp')!.to);
    expect(gain(court, 'income')!.to).toBeGreaterThan(gain(citadel, 'income')?.to ?? gain(court, 'income')!.from);
    // The citadel begins to shoot: a shot where there was none.
    expect(gain(citadel, 'damage')).toMatchObject({ from: 0 });
    expect(gain(court, 'damage')).toBeUndefined();
  });

  it('leaves out what does not change, and leaves the battle as it was', () => {
    const s = built('W1', 'wall');
    const before = structuredClone(s);
    const gains = upgradeGains(s, world, s.buildings.W1, 2);
    expect(gains.map((g) => g.what)).toEqual(['hp']);
    expect(s).toEqual(before);
  });
});

describe('what the next level gives, in words', () => {
  it('is one short line with numbers, the most telling first, three at most', () => {
    const s = fresh(500);
    ok(s, { type: 'build', spotId: 'BA1', variantId: 'bowmen' });
    const line = gainsText(upgradeGains(s, world, s.buildings.BA1, 2));
    expect(line).toMatch(/^Бойцов \d+ → \d+ · их урон [\d,]+ → [\d,]+ · их здоровье [\d,]+ → [\d,]+$/);
    ok(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(gainsText(upgradeGains(s, world, s.buildings.M1, 2))).toMatch(/^Доход \+\d+ → \+\d+ · прочность \d+ → \d+$/);
    expect(gainsText([])).toBe('');
  });

  it('says that the citadel begins to shoot', () => {
    const s = fresh(500);
    expect(gainsText(upgradeGains(s, world, s.buildings.castle, 2, 'citadel'))).toContain('стреляет, урон');
  });

  it('says what a level of the castle gives the king\'s rush, from the numbers of the game', () => {
    const s = fresh(500);
    const by = CONTENT.king!.ability.damageByLevel!;
    for (const variant of CONTENT.buildings.castle.variants) {
      const gains = upgradeGains(s, world, s.buildings.castle, 2, variant.id);
      expect(gains.find((g) => g.what === 'dash'), variant.id).toEqual({ what: 'dash', from: by[0], to: by[1] });
      expect(gainsText(gains), variant.id).toContain(`урон «Натиска» ${by[0]} → ${by[1]}`);
    }
    expect(dashDamage(world, 3)).toBe(by[2]);
    // No other building has a say in it.
    ok(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(upgradeGains(s, world, s.buildings.M1, 2).some((g) => g.what === 'dash')).toBe(false);
  });

  it('has words for every number that can change', () => {
    for (const what of ['income', 'incomeCap', 'damage', 'soldiers', 'soldierDamage', 'soldierHp', 'hp', 'dash']) {
      expect(UI.gain[what]('1', '2'), what).toBeTruthy();
    }
  });
});
