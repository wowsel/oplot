/** Plan 16, the economy part: the bakery and the deep mine, opened by the perk «Хозяйство». */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import { BAKERY_HP_MUL, SQUAD_UNITS, deepminePack } from '../../src/content/variant-mods';
import {
  allowedVariants, applyCommand, createGame, createWorld, damageBuilding, endNight, fromSave, gateOfSpot, incomeOf, nightSchedule, scout, soldiersOf,
  spawnsOf, squadOf, startNight, step, toSave,
  type GameState, type World,
} from '../../src/sim';

const LANDS = ['greenford', 'stonepass'];
const game = (world: World, perks: string[] = ['farming']): GameState => {
  const s = createGame(world, { seed: 3, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  return s;
};
const tell = (s: GameState, world: World, cmd: Parameters<typeof applyCommand>[2]): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
const GREENFORD = createWorld(CONTENT, 'greenford');
const spotOf = (world: World, kind: string, n = 0): string => world.land.spots.filter((s) => s.kind === kind)[n].id;

describe('the third variants of the farms', () => {
  it('are a locked bakery and a locked deep mine, with their texts', () => {
    const third = (kind: 'mill' | 'mine') => CONTENT.buildings[kind].variants[2];
    expect(third('mill')).toMatchObject({ id: 'bakery', locked: true });
    expect(third('mine')).toMatchObject({ id: 'deepmine', locked: true });
    for (const id of ['bakery', 'deepmine']) {
      expect(STR[`variant.${id}.name`], id).toMatch(/\S/);
      expect(STR[`variant.${id}.desc`], id).toMatch(/\S/);
    }
  });

  it('are not on offer and cannot be built without the perk; with it they are', () => {
    for (const [kind, id] of [['mill', 'bakery'], ['mine', 'deepmine']] as const) {
      const plain = game(GREENFORD, []), spotId = spotOf(GREENFORD, kind);
      expect(allowedVariants(plain, GREENFORD, kind).map((v) => v.id)).not.toContain(id);
      const before = JSON.stringify(plain);
      expect(applyCommand(plain, GREENFORD, { type: 'build', spotId, variantId: id })).toEqual({ ok: false, reason: 'unknown-variant' });
      expect(JSON.stringify(plain)).toBe(before);
      const s = game(GREENFORD);
      expect(allowedVariants(s, GREENFORD, kind).map((v) => v.id)).toContain(id);
      tell(s, GREENFORD, { type: 'build', spotId, variantId: id });
      expect(s.buildings[spotId].variantId).toBe(id);
    }
  });

  it('are refused in a save whose loadout does not open them, and loaded as saved with one that does', () => {
    const s = game(GREENFORD);
    tell(s, GREENFORD, { type: 'build', spotId: spotOf(GREENFORD, 'mill'), variantId: 'bakery' });
    tell(s, GREENFORD, { type: 'build', spotId: spotOf(GREENFORD, 'mine'), variantId: 'deepmine' });
    const save = JSON.parse(JSON.stringify(toSave(s, GREENFORD)));
    const loaded = fromSave(save, CONTENT)!;
    expect(JSON.parse(JSON.stringify(toSave(loaded, GREENFORD)))).toEqual(save);
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, CONTENT)).toBeNull();
  });

  it('are opened by one perk each, and every flag of a perk opens a variant that is there', () => {
    const locked = Object.values(CONTENT.buildings).flatMap((def) => def.variants.filter((v) => v.locked).map((v) => v.id));
    const flags = Object.values(CONTENT.mods).flatMap((m) => (m.flags ?? []).filter((f) => f.startsWith('unlock.')).map((f) => f.slice('unlock.'.length)));
    // The arsenal is locked and no perk of version 2 opens it.
    expect([...flags, 'arsenal'].sort()).toEqual([...locked].sort());
    expect(CONTENT.mods.farming).toMatchObject({ kind: 'perk', group: 'economy', flags: ['unlock.bakery', 'unlock.deepmine'] });
  });
});

describe('the bakery', () => {
  const mills = [spotOf(GREENFORD, 'mill', 0), spotOf(GREENFORD, 'mill', 1)];
  const built = (bakeries: number): GameState => {
    const s = game(GREENFORD);
    for (let i = 0; i < bakeries; i += 1) tell(s, GREENFORD, { type: 'build', spotId: mills[i], variantId: 'bakery' });
    return s;
  };

  it('pays 3, 6 and 10: as the windmill at the first level, one less at the second and the third', () => {
    const s = built(1), b = s.buildings[mills[0]];
    const windmill = CONTENT.buildings.mill.variants[0].income as { perLevel: readonly number[] };
    for (const level of [1, 2, 3] as const) {
      b.level = level;
      expect(incomeOf(s, GREENFORD, b)).toBe([3, 6, 10][level - 1]);
      expect(incomeOf(s, GREENFORD, b)).toBe(windmill.perLevel[level - 1] - (level === 1 ? 0 : 1));
    }
  });

  it('feeds the soldiers of every barracks and nobody else', () => {
    const squads = Object.values(CONTENT.buildings).flatMap((def) => def.variants.flatMap((v) => (v.squad ? [v.squad.unit] : [])));
    expect([...SQUAD_UNITS].sort()).toEqual([...new Set(squads)].sort());
    expect(SQUAD_UNITS).not.toContain('king');
  });

  it('makes the soldiers sturdier by 15% for each bakery that stands: two multiply', () => {
    for (const [spotKind, variantId] of [['infantry', 'spearmen'], ['infantry', 'shieldbearers'], ['archers', 'bowmen'], ['archers', 'crossbowmen']] as const) {
      const spotId = spotOf(GREENFORD, spotKind);
      const hp = (bakeries: number): number => {
        const s = built(bakeries);
        tell(s, GREENFORD, { type: 'build', spotId, variantId });
        const squad = squadOf(s, GREENFORD, s.buildings[spotId])!;
        // The soldiers on the field have what the rule says.
        for (const u of soldiersOf(s, spotId)) expect(u.maxHp, variantId).toBe(squad.maxHp);
        return squad.maxHp;
      };
      const plain = hp(0);
      // The health of a soldier is a whole number: the product, rounded once.
      expect(hp(1), variantId).toBe(Math.round(plain * BAKERY_HP_MUL));
      expect(hp(2), variantId).toBe(Math.round(plain * BAKERY_HP_MUL * BAKERY_HP_MUL));
      expect(hp(2), variantId).toBeGreaterThan(hp(1));
    }
  });

  it('gives the king nothing', () => {
    const king = (s: GameState): number => s.units.find((u) => u.kind === 'king')!.maxHp;
    expect(king(built(2))).toBe(king(built(0)));
  });

  it('feeds a squad raised before it as well, once the squad is mustered again', () => {
    const s = game(GREENFORD), spotId = spotOf(GREENFORD, 'infantry');
    tell(s, GREENFORD, { type: 'build', spotId, variantId: 'spearmen' });
    const plain = soldiersOf(s, spotId)[0].maxHp;
    tell(s, GREENFORD, { type: 'build', spotId: mills[0], variantId: 'bakery' });
    startNight(s, GREENFORD);
    expect(soldiersOf(s, spotId)[0].maxHp).toBe(Math.round(plain * BAKERY_HP_MUL));
  });
});

describe('the deep mine', () => {
  /** What a mine of the variant pays on nine mornings in a row at a level, never falling. */
  function payouts(variantId: string, level: 1 | 2 | 3): number[] {
    const s = game(GREENFORD), spotId = spotOf(GREENFORD, 'mine');
    tell(s, GREENFORD, { type: 'build', spotId, variantId });
    s.buildings[spotId].level = level;
    const out: number[] = [];
    for (let i = 0; i < 9; i += 1) {
      out.push(incomeOf(s, GREENFORD, s.buildings[spotId]));
      startNight(s, GREENFORD);
      s.spawns = [];
      endNight(s, GREENFORD);
    }
    return out;
  }

  it('pays 3, 4, then 5 a morning at the first level; grown, 5, 10 and 16', () => {
    expect(payouts('deepmine', 1)).toEqual([3, 4, 5, 5, 5, 5, 5, 5, 5]);
    expect(payouts('deepmine', 2)).toEqual([8, 10, 10, 10, 10, 10, 10, 10, 10]);
    expect(payouts('deepmine', 3)).toEqual([14, 16, 16, 16, 16, 16, 16, 16, 16]);
  });

  it('against the gold mine at the first level: behind for two mornings, level on the third, six ahead by the ninth', () => {
    const deep = payouts('deepmine', 1), gold = payouts('goldmine', 1);
    let sum = 0;
    expect(deep.map((d, i) => (sum += d - gold[i]))).toEqual([-1, -1, 0, 1, 2, 3, 4, 5, 6]);
  });

  it('counts from three again after a night it fell', () => {
    const s = game(GREENFORD), spotId = spotOf(GREENFORD, 'mine');
    tell(s, GREENFORD, { type: 'build', spotId, variantId: 'deepmine' });
    for (let i = 0; i < 3; i += 1) { startNight(s, GREENFORD); s.spawns = []; endNight(s, GREENFORD); }
    expect(incomeOf(s, GREENFORD, s.buildings[spotId])).toBe(5);
    startNight(s, GREENFORD);
    s.spawns = [];
    damageBuilding(s, GREENFORD, spotId, 1e9, { via: 'effect' });
    const gold = s.gold;
    endNight(s, GREENFORD);
    // The castle alone paid that morning; the mine counts anew.
    expect(s.gold - gold).toBe(incomeOf(s, GREENFORD, s.buildings.castle));
    expect(incomeOf(s, GREENFORD, s.buildings[spotId])).toBe(4);
  });

  it('draws three hounds on nights 1–3, four on 4–6, five on 7–9 and six on the tenth', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(deepminePack)).toEqual([3, 3, 3, 4, 4, 4, 5, 5, 5, 6]);
  });

  const GATES: Record<string, Record<string, string>> = {
    greenford: { R1: 'west', R2: 'east' },
    stonepass: { R1: 'north', R2: 'east' },
  };

  it('stands by the gate the table says, on both lands', () => {
    for (const land of LANDS) {
      const world = createWorld(CONTENT, land);
      const mines = world.land.spots.filter((s) => s.kind === 'mine').map((s) => s.id);
      expect(Object.fromEntries(mines.map((id) => [id, gateOfSpot(world, id)])), land).toEqual(GATES[land]);
    }
  });

  it('brings its pack every night through its own gate, with the second surge, as a group of its own — unless the gate is still shut', () => {
    for (const land of LANDS) {
      const world = createWorld(CONTENT, land);
      for (const [mine, gateId] of Object.entries(GATES[land])) {
        const s = game(world);
        tell(s, world, { type: 'build', spotId: mine, variantId: 'deepmine' });
        const gate = world.land.gates.find((g) => g.id === gateId)!;
        for (let day = 1; day <= world.land.nights.length; day += 1) {
          s.day = day;
          const own = world.land.nights[day - 1], before = JSON.stringify(own);
          const schedule = nightSchedule(s, world);
          expect(JSON.stringify(own)).toBe(before);
          const where = `${land} ${mine} night ${day}`;
          if (gate.firstNight > day) { expect(schedule, where).toEqual(own); continue; }
          const times = [...new Set(own.map((w) => w.atSec))].sort((a, b) => a - b);
          expect(schedule.slice(0, -1), where).toEqual(own);
          expect(schedule.at(-1), where).toEqual({ atSec: times[1] ?? times[0], gateId, units: [{ enemy: 'hound', count: deepminePack(day) }], bound: true });
          // The scouts see it by day.
          const told = scout(s, world).find((r) => r.gateId === gateId && r.enemy === 'hound')!.count;
          const ownHounds = own.filter((w) => w.gateId === gateId).reduce((sum, w) => sum + w.units.filter((u) => u.enemy === 'hound').reduce((a, u) => a + u.count, 0), 0);
          expect(told, where).toBe(ownHounds + deepminePack(day));
        }
      }
    }
  });

  it('has a shut gate on the first night for the second mine of Stonepass only', () => {
    const shut: string[] = [];
    for (const land of LANDS) {
      const world = createWorld(CONTENT, land);
      for (const [mine, gateId] of Object.entries(GATES[land])) {
        if (world.land.gates.find((g) => g.id === gateId)!.firstNight > 1) shut.push(`${land} ${mine}`);
      }
    }
    expect(shut).toEqual(['stonepass R2']);
  });

  it('keeps the night as it is when the mine falls in the middle of it', () => {
    const s = game(GREENFORD);
    tell(s, GREENFORD, { type: 'build', spotId: 'R1', variantId: 'deepmine' });
    startNight(s, GREENFORD);
    const before = JSON.stringify(nightSchedule(s, GREENFORD));
    damageBuilding(s, GREENFORD, 'R1', 1e9, { via: 'effect' });
    expect(s.buildings.R1.hp).toBe(0);
    expect(JSON.stringify(nightSchedule(s, GREENFORD))).toBe(before);
  });

  it('keeps every night of both lands, with a deep mine on each mine, within what the game is built for', () => {
    const most: Record<string, number> = {};
    for (const land of LANDS) {
      const world = createWorld(CONTENT, land);
      const s = game(world);
      for (const mine of Object.keys(GATES[land])) tell(s, world, { type: 'build', spotId: mine, variantId: 'deepmine' });
      most[land] = 0;
      for (let day = 1; day <= world.land.nights.length; day += 1) {
        s.day = day;
        most[land] = Math.max(most[land], spawnsOf(world, nightSchedule(s, world)).length);
      }
      expect(most[land], land).toBeLessThanOrEqual(CONTENT.combat.maxNightEnemies);
    }
    // Written down as it is, for the report: a change of the lands shows here.
    expect(most).toEqual({ greenford: MOST.greenford, stonepass: MOST.stonepass });
  });

  it('sends its pack to a farm first: the mine itself when it is the only one on the way', () => {
    const s = game(GREENFORD);
    tell(s, GREENFORD, { type: 'build', spotId: 'R1', variantId: 'deepmine' });
    startNight(s, GREENFORD);
    // Only the pack is left of the night; the king is away.
    s.spawns = s.spawns.filter((x) => x.enemy === 'hound' && x.gateId === 'west').slice(-deepminePack(1));
    s.units = s.units.filter((u) => u.kind !== 'king');
    s.king.onField = false; s.king.respawnTicks = null;
    let first: string | null = null;
    for (let i = 0; i < 3000 && first === null && s.phase === 'night'; i += 1) {
      step(s, GREENFORD);
      first = s.units.find((u) => u.kind === 'hound' && u.enemy!.targetSpot !== null)?.enemy!.targetSpot ?? null;
    }
    expect(first).toBe('R1');
  });
});

/** The most enemies of a night with a deep mine on each mine, by land. */
const MOST = { greenford: 87, stonepass: 104 };
