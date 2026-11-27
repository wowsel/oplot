import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { allRoles, holdingNote, roleWords, rolesOf } from '../../src/ui/roles';
import { UI } from '../../src/ui/strings';

const squads = Object.values(CONTENT.buildings).flatMap((b) => b.variants.filter((v) => v.squad).map((v) => v.squad!.unit));

describe('what a squad is for, read from the game data', () => {
  it('every squad of the game has a role, and at most two are shown as tags', () => {
    expect(squads.length).toBeGreaterThan(0);
    for (const unit of squads) {
      expect(allRoles(CONTENT, unit).length, unit).toBeGreaterThan(0);
      expect(rolesOf(CONTENT, unit).length, unit).toBeLessThanOrEqual(2);
    }
  });

  it('every role has its tag and its line of «Как играть»', () => {
    for (const unit of squads) for (const r of allRoles(CONTENT, unit)) {
      expect(UI.roles[r], r).toMatch(/[а-я]/);
      expect(UI.roleLines[r], r).toMatch(/[а-я]/);
    }
  });

  it('follows the data: who draws the enemy, who holds the fast, who dashes, who shoots, who pierces', () => {
    for (const unit of squads) {
      const u = CONTENT.units[unit];
      const roles = allRoles(CONTENT, unit);
      expect(roles.includes('shield'), unit).toBe((u.taunt ?? 0) > 0);
      expect(roles.includes('charge'), unit).toBe(u.attack?.charge !== undefined);
      expect(roles.includes('leap'), unit).toBe(u.attack?.leap !== undefined);
      expect(roles.includes('shoot'), unit).toBe(u.attack?.projectileSpeed !== undefined);
      expect(roles.includes('pierce'), unit).toBe(u.attack?.damageType === 'piercing');
      expect(roles.includes('armor'), unit).toBe(u.armor === 'heavy');
    }
  });

  it('two squads are not told apart by nothing: no two have the same tags', () => {
    const seen = new Map<string, string>();
    for (const unit of new Set(squads)) {
      const key = rolesOf(CONTENT, unit).join();
      expect(seen.get(key), `${unit} and ${seen.get(key)}`).toBeUndefined();
      seen.set(key, unit);
    }
  });

  it('a unit the game does not know has no role', () => {
    expect(allRoles(CONTENT, 'nobody')).toEqual([]);
  });
});

describe('what a level of the castle gives back', () => {
  it('says it pays back only when the income returns the price', () => {
    expect(UI.castlePays(2, 16, 13)).toBe('Окупится: +16 золота до конца боя');
    expect(UI.castlePays(2, 13, 13)).toMatch(/^Окупится/);
    expect(UI.castlePays(2, 6, 13)).toMatch(/^Не окупится доходом: \+6 .* из 13$/);
  });
});

describe('with what a record was set', () => {
  it('on a result is said to be another battle\'s, so that its perks are not taken for this battle\'s', () => {
    expect(UI.recordElsewhere('Ссуда, Вихрь')).toBe('взят в другом бою, с перками: Ссуда, Вихрь');
    expect(UI.recordElsewhere('')).toBe('взят в другом бою, без перков');
  });
  it('on a land\'s card is said of the record alone', () => {
    expect(UI.recordWith('Ссуда, Вихрь')).toBe('взят с перками: Ссуда, Вихрь');
    expect(UI.recordWith('')).toBe('взят без перков');
  });
});

describe('the tags of a squad on a land where infantry holds enemies', () => {
  const blades = Object.keys(CONTENT.units).filter((id) => (CONTENT.units[id].pins ?? 0) > 0);
  const HOLDS = { pinning: true as const };

  it('the game has blades that hold', () => {
    expect(blades.length).toBeGreaterThan(0);
  });

  it('say first how many a man holds, by the game\'s data, and nothing of buildings or hounds', () => {
    for (const id of blades) {
      const words = roleWords(CONTENT, HOLDS, id);
      expect(words[0]).toBe(UI.holdsTag(CONTENT.units[id].pins!));
      expect(words.length).toBeLessThanOrEqual(2);
      expect(words).not.toContain(UI.roles.shield);
      expect(words).not.toContain(UI.roles.hounds);
    }
  });

  it('are the usual ones on any other land, and for one that holds nobody', () => {
    for (const id of blades) expect(roleWords(CONTENT, {}, id)).toEqual(rolesOf(CONTENT, id).map((r) => UI.roles[r]));
    const bow = Object.keys(CONTENT.units).find((id) => CONTENT.units[id].side !== 'enemy' && CONTENT.units[id].attack?.projectileSpeed !== undefined && (CONTENT.units[id].pins ?? 0) === 0)!;
    expect(roleWords(CONTENT, HOLDS, bow)).toEqual(rolesOf(CONTENT, bow).map((r) => UI.roles[r]));
  });

  it('the line of a house on offer keeps what the house is and says what a man holds', () => {
    const id = blades[0];
    const line = holdingNote(CONTENT, HOLDS, id, 'Трое в броне. Прикрывают здания: враги бьют их.');
    // What the house is, what a man holds, and whom his kind alone holds or does not: all from the game's data.
    expect(line.startsWith(`Трое в броне. ${UI.holdingOffer(CONTENT.units[id].pins!)}`)).toBe(true);
    expect(line).not.toContain('Прикрывают');
    expect(holdingNote(CONTENT, {}, id, 'Трое в броне. Прикрывают здания.')).toBe('Трое в броне. Прикрывают здания.');
    expect(holdingNote(CONTENT, HOLDS, undefined, 'Мельница.')).toBe('Мельница.');
  });
});

describe('the holding told with the game\'s own limits', () => {
  it('names the enemies only some soldiers hold, from the data', async () => {
    const { holdLimits, holdLeash } = await import('../../src/ui/roles');
    const { CONTENT } = await import('../../src/content');
    const { UI } = await import('../../src/ui/strings');
    const exclusive = Object.entries(CONTENT.units).filter(([, u]) => u.pinOnlyBy !== undefined);
    expect(exclusive.length).toBeGreaterThan(0);
    for (const [enemy, def] of exclusive) {
      for (const holder of def.pinOnlyBy!) expect(holdLimits(CONTENT, holder).only).toContain(enemy);
      const other = Object.keys(CONTENT.units).find((id) => (CONTENT.units[id].pins ?? 0) > 0 && !def.pinOnlyBy!.includes(id))!;
      expect(holdLimits(CONTENT, other).never).toContain(enemy);
      expect(holdLimits(CONTENT, other).only).not.toContain(enemy);
    }
    // The leash is the land's: said only where infantry holds, and with the game's number.
    expect(holdLeash(CONTENT, {})).toBeUndefined();
    const leash = holdLeash(CONTENT, { pinning: true });
    expect(leash).toBe(CONTENT.combat.holdLeash);
    const rule = UI.holdingRule(2, leash, ['Гончая'], []);
    expect(rule).toContain(String(leash).replace('.', ','));
    expect(rule.toLowerCase()).toContain('гончая');
    expect(UI.holdingRule(2)).not.toMatch(/клет|гонч/);
    const help = UI.helpMarchHolding('Земля', [{ name: 'Копейщик', hands: 1 }], [], [{ enemy: 'Гончая', by: ['Копейщики'] }], leash).join(' ');
    expect(help).toContain('гончая — только копейщики');
    expect(help).toContain(String(leash).replace('.', ','));
  });
});
