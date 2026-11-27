/** Plan 26: the six mutations of the game, each by what it changes. */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import { MUTATIONS } from '../../src/content/mutations';
import { BOSSES, RANK_AND_FILE } from '../../src/content/mutations/enemies';
import { hordeOf } from '../../src/content/mutations/horde';
import { PERKS } from '../../src/content/perks';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, damageBuilding, endNight, incomeOf, kingRespawnTicks, loadoutProblem, repairCost,
  scout, spawnsOf, nightSchedule, unitStats, type Command, type GameState, type NightSchedule,
} from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const game = (mutations: string[], perks: string[] = []): GameState => createGame(WORLD, { seed: 7, loadout: { perks, mutations } });
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
const stats = (s: GameState, unit: string) => unitStats(s, WORLD, CONTENT.units[unit]);

describe('the mutations of the game', () => {
  it('are six, after the perks in the record of modifiers, each a mutation with a score', () => {
    expect(Object.keys(MUTATIONS)).toEqual(['horde', 'hardened', 'swift', 'poverty', 'fragileKing', 'costOfError']);
    expect(Object.keys(CONTENT.mods)).toEqual([...Object.keys(PERKS), ...Object.keys(MUTATIONS)]);
    for (const [id, mod] of Object.entries(MUTATIONS)) {
      expect(mod.id, id).toBe(id);
      expect(mod.kind, id).toBe('mutation');
      expect(mod.group, id).toBeUndefined();
      expect([10, 20, 30, 40, 50], id).toContain(mod.scorePct);
    }
  });

  it('have a name and a description for the player', () => {
    const names = { horde: 'Орда', hardened: 'Закалённые', swift: 'Скороходы', poverty: 'Нищета', fragileKing: 'Хрупкий король', costOfError: 'Цена ошибки' };
    for (const id of Object.keys(MUTATIONS)) {
      expect(STR[`mutation.${id}.name`], id).toBe(names[id as keyof typeof names]);
      expect(STR[`mutation.${id}.desc`], id).toMatch(/[А-Яа-я]/);
    }
  });

  it('go three to a loadout, in the mutations\' half only', () => {
    expect(loadoutProblem(CONTENT, { perks: [], mutations: ['horde', 'hardened', 'swift'] })).toBeNull();
    expect(loadoutProblem(CONTENT, { perks: [], mutations: ['horde', 'hardened', 'swift', 'poverty'] })).toBe('too many mutations: 4, at most 3');
    expect(loadoutProblem(CONTENT, { perks: ['horde'], mutations: [] })).toBe('horde is not a perk');
    expect(loadoutProblem(CONTENT, { perks: [], mutations: ['loan'] })).toBe('loan is not a mutation');
    expect(loadoutProblem(CONTENT, { perks: [], mutations: ['horde', 'horde'] })).toBe('a modifier is listed twice');
  });

  it('leave out the bosses and nobody else of the enemies', () => {
    expect(BOSSES).toEqual(['chief', 'brute']);
    expect([...RANK_AND_FILE].sort()).toEqual(['armored', 'bat', 'hound', 'marauder', 'ram']);
  });
});

describe('«Орда»', () => {
  const group = (units: [string, number][], bound = false): NightSchedule[number] =>
    ({ atSec: 0, gateId: 'west', units: units.map(([enemy, count]) => ({ enemy, count })), ...(bound ? { bound: true as const } : {}) });
  const counts = (s: NightSchedule) => s.map((w) => w.units.map((u) => u.count));

  it('makes every group 1.4 times as many, rounded the ordinary way: one stays one, two become three', () => {
    const out = hordeOf([group([['marauder', 10], ['hound', 3], ['ram', 1], ['armored', 2]])], 150);
    expect(counts(out)).toEqual([[14, 4, 1, 3]]);
  });

  it('leaves the chief and the brute as they are', () => {
    expect(counts(hordeOf([group([['chief', 1], ['brute', 5], ['marauder', 5]])], 150))).toEqual([[1, 5, 7]]);
  });

  it('grows a bound pack and leaves it bound, and does not change the schedule it was given', () => {
    const given = [group([['hound', 5]], true)];
    const out = hordeOf(given, 150);
    expect(out[0]).toEqual({ atSec: 0, gateId: 'west', units: [{ enemy: 'hound', count: 7 }], bound: true });
    expect(given[0].units[0].count).toBe(5);
  });

  it('never grows a night past the limit: what is over is taken back from the last groups, none below what it was', () => {
    const given = [group([['marauder', 50]]), group([['hound', 40]]), group([['marauder', 10]])];
    const out = hordeOf(given, 120);                    // 70 + 56 + 14 = 140: twenty too many
    expect(counts(out).flat().reduce((a, b) => a + b, 0)).toBe(120);
    counts(out).forEach((row, i) => expect(row[0]).toBeGreaterThanOrEqual(given[i].units[0].count));
    // Round and round from the end: the last group gives up its four, then the two before it eight each.
    expect(counts(out)).toEqual([[62], [48], [10]]);
  });

  it('leaves a night that was over the limit before it as it was', () => {
    expect(counts(hordeOf([group([['marauder', 130]])], 120))).toEqual([[130]]);
    expect(counts(hordeOf([group([['marauder', 100]])], 120))).toEqual([[120]]);
  });

  it('shows in the scouts\' report and comes on the night', () => {
    const plain = game([]), s = game(['horde']);
    const sum = (g: GameState) => scout(g, WORLD).reduce((a, r) => a + r.count, 0);
    expect(sum(s)).toBeGreaterThan(sum(plain));
    for (const row of scout(plain, WORLD)) {
      const with_ = scout(s, WORLD).find((r) => r.gateId === row.gateId && r.enemy === row.enemy)!;
      expect(with_.count).toBeGreaterThanOrEqual(row.count);
    }
    expect(spawnsOf(WORLD, nightSchedule(s, WORLD)).length).toBe(sum(s));
  });

  it('grows the pack a deep mine draws', () => {
    const packs = (mutations: string[]): number => {
      const s = game(mutations, ['farming']);
      s.gold = 999;
      tell(s, { type: 'build', spotId: 'R1', variantId: 'deepmine' });
      return nightSchedule(s, WORLD).filter((w) => w.bound).reduce((a, w) => a + w.units[0].count, 0);
    };
    expect(packs([])).toBe(3);
    expect(packs(['horde'])).toBe(4);
  });
});

describe('«Закалённые» and «Скороходы»', () => {
  it('«Закалённые»: 40% more health for the enemies, the ram among them; not the chief, the brute or the player\'s own', () => {
    const plain = game([]), s = game(['hardened']);
    for (const unit of RANK_AND_FILE) expect(stats(s, unit).maxHp, unit).toBe(Math.round(CONTENT.units[unit].hp * 1.4));
    for (const unit of ['chief', 'brute', 'king', 'spearman', 'bowman']) expect(stats(s, unit), unit).toEqual(stats(plain, unit));
    for (const unit of RANK_AND_FILE) expect(stats(s, unit).speed, unit).toBe(stats(plain, unit).speed);
  });

  it('«Скороходы»: two fifths faster, the ram among them; not the chief, the brute or the player\'s own', () => {
    const plain = game([]), s = game(['swift']);
    for (const unit of RANK_AND_FILE) expect(stats(s, unit).speed, unit).toBeCloseTo(CONTENT.units[unit].speed * 1.4, 9);
    for (const unit of ['chief', 'brute', 'king', 'knight']) expect(stats(s, unit), unit).toEqual(stats(plain, unit));
    // The price of the mutation: the hounds outrun the king.
    expect(stats(s, 'hound').speed).toBeGreaterThan(stats(s, 'king').speed);
  });
});

describe('«Нищета»', () => {
  it('leaves the gold a battle begins with as it is, a perk\'s addition too', () => {
    expect(game([]).gold).toBe(17);
    expect(game(['poverty']).gold).toBe(17);
    expect(game(['poverty'], ['loan']).gold).toBe(27);
  });

  it('gives fifty points in a hundred', () => {
    expect(CONTENT.mods.poverty.scorePct).toBe(50);
    expect(STR['mutation.poverty.desc']).toBe('Доход замка вдвое меньше.');
  });

  it('halves the castle\'s income, rounded: 5, 7, 10 become 3, 4, 5, and the court\'s addition is halved too', () => {
    const at = (mutations: string[], level: 1 | 2 | 3, variantId: string | null): number => {
      const s = game(mutations);
      Object.assign(s.buildings[CASTLE_SPOT], { level, variantId });
      return incomeOf(s, WORLD, s.buildings[CASTLE_SPOT]);
    };
    expect([at([], 1, null), at([], 2, 'citadel'), at([], 3, 'citadel')]).toEqual([5, 7, 10]);
    expect([at(['poverty'], 1, null), at(['poverty'], 2, 'citadel'), at(['poverty'], 3, 'citadel')]).toEqual([3, 4, 5]);
    expect([at([], 2, 'court'), at(['poverty'], 2, 'court')]).toEqual([11, 6]);
    expect([at([], 3, 'court'), at(['poverty'], 3, 'court')]).toEqual([16, 8]);
  });

  it('leaves the farms their income, and with «Ссуда» never takes the gold below zero', () => {
    const s = game(['poverty'], ['loan']);
    tell(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(incomeOf(s, WORLD, s.buildings.M1)).toBe(3);
    s.gold = 0;
    for (let day = 1; day <= 6; day += 1) {
      const before = s.gold;
      tell(s, { type: 'startNight' });
      s.spawns = [];
      endNight(s, WORLD);
      // The castle's 3 less the loan's 2 for five mornings, and the mill's 3.
      expect(s.gold - before, `morning ${day}`).toBe(day <= 5 ? 4 : 6);
    }
  });
});

describe('«Хрупкий король» and «Цена ошибки»', () => {
  it('«Хрупкий король»: a fallen king does not come back before the morning', () => {
    expect(kingRespawnTicks(game([]), WORLD)).toBeGreaterThan(0);
    expect(kingRespawnTicks(game(['fragileKing']), WORLD)).toBeNull();
  });

  /** A tower, a mill and a wall built and brought down in one night; the morning after. */
  const afterTheFall = (mutations: string[]): GameState => {
    const s = game(mutations);
    s.gold = 999;
    tell(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    tell(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    tell(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    tell(s, { type: 'startNight' });
    s.spawns = [];
    for (const id of ['T1', 'M1', 'W1']) damageBuilding(s, WORLD, id, 99999, { via: 'effect' });
    endNight(s, WORLD);
    return s;
  };

  it('«Цена ошибки»: what fell in the night is a ruin in the morning — but not a wall', () => {
    const plain = afterTheFall([]), s = afterTheFall(['costOfError']);
    for (const id of ['T1', 'M1', 'W1']) expect(plain.buildings[id].ruined, id).toBe(false);
    expect(s.buildings.T1).toMatchObject({ ruined: true, hp: 0 });
    expect(s.buildings.M1).toMatchObject({ ruined: true, hp: 0 });
    expect(s.buildings.W1.ruined).toBe(false);
    expect(s.buildings.W1.hp).toBe(CONTENT.buildings.wall.hp[0]);
  });

  it('«Цена ошибки»: a ruin is raised for half of what was put into it, and cannot be upgraded before', () => {
    const s = afterTheFall(['costOfError']);
    expect(repairCost(s, WORLD, s.buildings.T1)).toBe(CONTENT.buildings.tower.costs[0] / 2);
    expect(applyCommand(s, WORLD, { type: 'upgrade', spotId: 'T1' })).toEqual({ ok: false, reason: 'ruined' });
    const before = s.gold;
    tell(s, { type: 'repair', spotId: 'T1' });
    expect(before - s.gold).toBe(2);
    expect(s.buildings.T1).toMatchObject({ ruined: false, variantId: 'arrowtower', level: 1 });
  });
});
