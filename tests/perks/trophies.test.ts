/** Plan 15: «Трофеи» — the king's kills are paid for in the morning. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { TROPHIES } from '../../src/content/perks/trophies';
import {
  CASTLE_SPOT, KING_ID, damageUnit, drainEvents, endNight, fromSave, kingOf, soldierId, step, toSave,
  type DamageSource, type GameState,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, foe, quiet, tell } from './fixtures';

const KING: DamageSource = { unitId: KING_ID, via: 'attack' };
/** Fells so many enemies by the hand named and plays the step that tells of them. */
function fell(s: GameState, count: number, source: DamageSource = KING): void {
  for (let i = 0; i < count; i += 1) {
    const m = foe(s, 'marauder', 2, 12, 5);
    m.speed = 0;
    damageUnit(s, WORLD, m.id, 1e9, 'normal', source);
  }
  step(s, WORLD);
}
/** The morning of the night; the gold the perk gave. */
function morning(s: GameState): number {
  drainEvents(s);
  endNight(s, WORLD);
  const given = drainEvents(s).filter((e) => e.type === 'income' && e.modId === 'trophies');
  expect(given.length).toBeLessThanOrEqual(1);
  return given.reduce((sum, e) => sum + (e.type === 'income' ? e.amount : 0), 0);
}
const start = (build: [string, string][] = []): GameState => {
  const s = quiet(battle(['trophies'], build));
  // The king stands away from the test's enemies and strikes nobody by himself.
  const k = kingOf(s)!;
  k.x = 13; k.y = 13;
  return s;
};
const kills = (s: GameState): unknown => s.modState.trophies;

describe('«Трофеи»', () => {
  it('pay nothing for eleven kills and keep them; the twelfth, a night later, brings one gold', () => {
    const s = start();
    fell(s, 11);
    expect(morning(s)).toBe(0);
    expect(kills(s)).toEqual({ kills: 11 });
    quiet(s);
    fell(s, 1);
    const before = s.gold;
    expect(morning(s)).toBe(1);
    expect(kills(s)).toEqual({ kills: 0 });
    expect(s.gold).toBe(before + PERK_CONTENT.economy.castleIncome[0] + 1);
  });

  it('pay one for twenty and keep eight', () => {
    const s = start();
    fell(s, 20);
    expect(morning(s)).toBe(1);
    expect(kills(s)).toEqual({ kills: 8 });
  });

  it('pay two for twenty-four and keep none', () => {
    const s = start();
    fell(s, 24);
    expect(morning(s)).toBe(2);
    expect(kills(s)).toEqual({ kills: 0 });
  });

  it('pay two for thirty-five, and keep the eleven short of a third coin', () => {
    const s = start();
    fell(s, 35);
    expect(morning(s)).toBe(2);
    expect(kills(s)).toEqual({ kills: 11 });
  });

  it('pay two for forty, the most of a morning, and keep none of the rest', () => {
    const s = start();
    fell(s, 40);
    expect(morning(s)).toBe(2);
    expect(kills(s)).toEqual({ kills: 0 });
  });

  it('name themselves in the morning\'s event, at the castle', () => {
    const s = start();
    fell(s, 12);
    drainEvents(s);
    endNight(s, WORLD);
    expect(drainEvents(s).filter((e) => e.type === 'income')).toEqual([
      { type: 'income', spotId: CASTLE_SPOT, amount: PERK_CONTENT.economy.castleIncome[0] },
      { type: 'income', spotId: CASTLE_SPOT, amount: 1, modId: 'trophies' },
    ]);
  });

  it('count the king\'s ability as his own kill', () => {
    const s = start();
    fell(s, 12, { unitId: KING_ID, via: 'ability' });
    expect(kills(s)).toEqual({ kills: 12 });
  });

  it('count no kill of a soldier, a tower, or a modifier', () => {
    const s = start([['BI1', 'spearmen'], ['T1', 'arrowtower']]);
    fell(s, 12, { unitId: soldierId(WORLD, 'BI1', 0), via: 'attack' });
    fell(s, 12, { spotId: 'T1', via: 'attack' });
    fell(s, 12, { modId: 'stakes', via: 'effect' });
    expect(kills(s)).toEqual({ kills: 0 });
    expect(morning(s)).toBe(0);
  });

  it('count no fall of the player\'s own', () => {
    const s = start([['BI1', 'spearmen']]);
    damageUnit(s, WORLD, soldierId(WORLD, 'BI1', 0), 1e9, 'normal', KING);
    step(s, WORLD);
    expect(kills(s)).toEqual({ kills: 0 });
  });

  it('count an enemy the king really strikes down', () => {
    const s = start();
    const k = kingOf(s)!;
    const m = foe(s, 'marauder', k.x + 0.8, k.y, 1);
    m.speed = 0;
    for (let i = 0; i < 60 && m.hp > 0; i += 1) { tell(s, { type: 'move', x: 1, y: 0 }); tell(s, { type: 'move', x: 0, y: 0 }); step(s, WORLD); }
    expect(m.hp).toBe(0);
    expect(kills(s)).toEqual({ kills: 1 });
  });

  it('keep the kills through a save and a load; a spoilt cell is refused', () => {
    const s = start();
    fell(s, 7);
    endNight(s, WORLD);
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(fromSave(save, PERK_CONTENT)!.modState.trophies).toEqual({ kills: 7 });
    expect(fromSave({ ...save, modState: { trophies: { kills: -1 } } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: { trophies: { kills: 1.5 } } }, PERK_CONTENT)).toBeNull();
    expect(fromSave({ ...save, modState: { trophies: { kills: 1, more: 2 } } }, PERK_CONTENT)).toBeNull();
  });

  it('say their numbers to the player', () => {
    expect(STR['perk.trophies.desc']).toContain(`каждых ${TROPHIES.killsPerGold} врагов`);
    expect(STR['perk.trophies.desc']).toContain(`не больше +${TROPHIES.maxPerMorning}`);
  });
});
