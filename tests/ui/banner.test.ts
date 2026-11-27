import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld } from '../../src/sim';
import { STR } from '../../src/content/strings.ru';
import { BANNER_FITS, bannerText, enemyName, listOf } from '../../src/ui/hud/banner';
import { gateFaces } from '../../src/ui/hud/gates';
import { scoutByGate } from '../../src/ui/hud/squads';

/** The game had levels once; these tests walked them. It has one now: the game's data as it is written. */
const DIFFICULTIES = ['the game'] as const;
const contentFor = (_level: string): typeof CONTENT => CONTENT;

describe('the banner of a night', () => {
  it('lists the enemies by side, in plural, and in singular for one', () => {
    const text = bannerText([
      { gateId: 'west', total: 5, enemies: [{ enemy: 'hound', count: 5 }] },
      { gateId: 'east', total: 9, enemies: [{ enemy: 'marauder', count: 6 }, { enemy: 'armored', count: 3 }] },
      { gateId: 'north', total: 4, enemies: [{ enemy: 'marauder', count: 2 }, { enemy: 'ram', count: 1 }, { enemy: 'chief', count: 1 }] },
    ], 3, 10, gateFaces(CONTENT.lands.greenford));
    expect(text.title).toBe('Ночь 3');
    expect(text.line).toBe('С запада — гончие, с востока — мародёры и латники, с севера — мародёры, таран и вожак');
  });

  it('names one or two gates as the land names them, and goes by side when there are more or the names are long', () => {
    const faces = gateFaces(CONTENT.lands.stonepass);
    const name = (id: string) => STR[`gate.stonepass.${id}`];
    const one = bannerText([{ gateId: 'east', total: 2, enemies: [{ enemy: 'hound', count: 2 }] }], 1, 10, faces).line;
    expect(one).toBe(`${name('east')}: гончие`);
    const two = bannerText([
      { gateId: 'east', total: 2, enemies: [{ enemy: 'hound', count: 2 }] },
      { gateId: 'west', total: 1, enemies: [{ enemy: 'ram', count: 1 }] },
    ], 1, 10, faces).line;
    expect(two).toBe(`${name('east')}: гончие; ${name('west')}: таран`);
    // The two ways out of the gorge are one side: their kinds are told together.
    const many = bannerText(CONTENT.lands.stonepass.gates.map((g) => ({ gateId: g.id, total: 3, enemies: [{ enemy: 'marauder', count: 3 }] })), 1, 10, faces).line;
    expect(many.match(/мародёры/g)?.length).toBe(new Set(faces.map((f) => f.side)).size);
    expect(many.length).toBeLessThanOrEqual(BANNER_FITS + 16);
    for (const f of faces) expect(many).not.toContain(f.name);
  });

  it('calls the last night by its name', () => {
    expect(bannerText([], 10, 10).title).toBe('Последняя ночь');
    expect(bannerText([], 10, 10).line).toBe('Никто не идёт');
  });

  it('knows the plain words', () => {
    expect(listOf(['a'])).toBe('a');
    expect(listOf(['a', 'b'])).toBe('a и b');
    expect(enemyName('chief', 1)).toBe('вожак');
    expect(enemyName('chief', 2)).toBe('вожаки');
    expect(enemyName('nobody', 2)).toBe('nobody');
  });

  it('says on each night of each level what the scouts said at the end of that day, and has a word for every enemy', () => {
    for (const level of DIFFICULTIES) {
      const world = createWorld(contentFor(level), 'greenford');
      const nights = CONTENT.economy.nights;
      for (let night = 1; night <= nights; night += 1) {
        const state = createGame(world, { seed: 3 });
        state.day = night;
        const dusk = scoutByGate(state, world);
        state.phase = 'night';
        expect(scoutByGate(state, world)).toEqual(dusk);
        const { line } = bannerText(dusk, night, nights);
        for (const g of dusk) for (const e of g.enemies) expect(line).toContain(enemyName(e.enemy, e.count));
        for (const g of dusk) for (const e of g.enemies) expect(enemyName(e.enemy, e.count)).not.toBe(e.enemy);
      }
    }
  });
});
