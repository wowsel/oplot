/** What the scene reads of the perks to show them at work: by the perks' own numbers. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { MASONS } from '../../src/content/perks/masons';
import { RESERVE_SEC } from '../../src/content/perks/reserve';
import { TROPHIES } from '../../src/content/perks/trophies';
import { TICKS_PER_SECOND, createGame, createWorld, type GameState } from '../../src/sim';
import { bannerReach, mending, returning, trophiesEarned } from '../../src/view/perkSigns';
import { UI } from '../../src/ui/strings';

const WORLD = createWorld(CONTENT, 'greenford');
const game = (perks: string[]): GameState => createGame(WORLD, { seed: 3, loadout: { perks, mutations: [] } });

describe('the signs of the perks on the field', () => {
  it('knows nothing of a perk that is not taken', () => {
    const s = game([]);
    expect(bannerReach(s)).toBeNull();
    expect(trophiesEarned(s)).toBeNull();
    expect(mending(s, 'any', 1, 2)).toBe(false);
    expect(returning(s, 'any')).toEqual([]);
  });

  it('«Каменщики»: a wall mends once it has been left alone long enough, and only while it is not whole', () => {
    const s = game(['masons']);
    const quiet = MASONS.quietSec * TICKS_PER_SECOND;
    (s.modState.masons as { struck: Record<string, number> }).struck.w1 = 10;
    s.tick = 10 + quiet - 1;
    expect(mending(s, 'w1', 50, 100)).toBe(false);
    s.tick = 10 + quiet;
    expect(mending(s, 'w1', 50, 100)).toBe(true);
    expect(mending(s, 'w1', 100, 100)).toBe(false);
    expect(mending(s, 'w2', 50, 100)).toBe(false);
  });

  it('«Резерв»: each soldier on his way back is a share of the wait', () => {
    const s = game(['reserve']);
    const whole = RESERVE_SEC * TICKS_PER_SECOND;
    s.timers.push({ modId: 'reserve', ticksLeft: whole / 2, data: { spotId: 'b1', slot: 0 } }, { modId: 'reserve', ticksLeft: whole, data: { spotId: 'b2', slot: 1 } });
    expect(returning(s, 'b1')).toEqual([0.5]);
    expect(returning(s, 'b2')).toEqual([0]);
  });

  it('«Трофеи»: a coin for every dozen of the king, up to the most a morning pays', () => {
    const s = game(['trophies']);
    const cell = s.modState.trophies as { kills: number };
    cell.kills = TROPHIES.killsPerGold - 1;
    expect(trophiesEarned(s)).toBe(0);
    cell.kills = TROPHIES.killsPerGold;
    expect(trophiesEarned(s)).toBe(1);
    cell.kills = TROPHIES.killsPerGold * 50;
    expect(trophiesEarned(s)).toBe(TROPHIES.maxPerMorning);
  });

  it('the debt is counted in mornings, in Russian', () => {
    expect(UI.debtLeft(4)).toBe('ещё 4 утра');
    expect(UI.debtLeft(1)).toBe('ещё 1 утро');
    expect(UI.debtLeft(0)).toMatch(/[а-я]/);
  });
});

describe('the hint of the keys at night', () => {
  it('names the ability the king has: the volley with the bow, the rush without', async () => {
    const { abilityName } = await import('../../src/ui/cards/info');
    const { STR } = await import('../../src/content/strings.ru');
    expect(abilityName(WORLD, game([]))).toBe(UI.ability);
    expect(abilityName(WORLD, game(['royalBow']))).toBe(STR['ability.volley']);
    expect(UI.hintNight(STR['ability.volley'])).toContain(`«${STR['ability.volley']}»`);
    expect(UI.hintNight(STR['ability.volley'])).not.toContain(UI.ability);
  });
});

describe('what a perk opens', () => {
  it('is read from the flags of the perk and the locked variants of the buildings', async () => {
    const { locks, opens, openerOf, firstSentence, whatFor } = await import('../../src/ui/loadout/groups');
    const { STR } = await import('../../src/content/strings.ru');
    expect(opens(CONTENT, 'army').map((o) => o.variantId).sort()).toEqual(['infiltrators', 'knights']);
    expect(opens(CONTENT, 'army').every((o) => o.kind === 'archers' || o.kind === 'infantry')).toBe(true);
    expect(opens(CONTENT, 'banner')).toEqual([]);
    // «Орден» takes the towers away and gives the houses: both are read from its flags.
    expect(locks(CONTENT, 'order').map((o) => o.variantId).sort()).toEqual(['arrowtower', 'catapult', 'tartower']);
    expect(locks(CONTENT, 'order').every((o) => o.kind === 'tower')).toBe(true);
    expect(opens(CONTENT, 'order').map((o) => o.variantId).sort()).toEqual(['berserkers', 'clerics', 'mages']);
    expect(locks(CONTENT, 'banner')).toEqual([]);
    expect(openerOf(CONTENT, ['loan', 'army'], 'knights')).toBe('army');
    expect(openerOf(CONTENT, ['loan'], 'knights')).toBeNull();
    // Every opened variant says what it is for in its first sentence: a line of its own on the perk's card.
    for (const perk of Object.keys(CONTENT.mods).filter((id) => CONTENT.mods[id].kind === 'perk')) {
      for (const o of opens(CONTENT, perk)) {
        const line = whatFor(STR[`variant.${o.variantId}.desc`]);
        expect(line.length, o.variantId).toBeGreaterThan(20);
        expect(line.length, o.variantId).toBeLessThan(90);
      }
    }
    expect(firstSentence('Раз. Два.')).toBe('Раз.');
    expect(firstSentence('Без точки')).toBe('Без точки');
    // A first sentence that only counts heads says nothing of what the squad is for: the next one does.
    expect(whatFor('Двое магов. Заряд бьёт по площади; каждый третий превращает врага в овцу.')).toBe('Заряд бьёт по площади; каждый третий превращает врага в овцу.');
    expect(whatFor('Коротко.')).toBe('Коротко.');
  });
});

describe('the glow of a frenzy', () => {
  it('has none at rest and three pictures over the eight stages: 1–3, 4–6, 7 and up', async () => {
    const { frenzyLook } = await import('../../src/view/perkSigns');
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(frenzyLook)).toEqual([0, 1, 1, 1, 2, 2, 2, 3, 3]);
    // The top stage of the game's own berserker wears the last picture.
    expect(frenzyLook(CONTENT.units.berserker.attack.frenzy!.max)).toBe(3);
  });
});
