/** Plan 15: «Вихрь» — the ability comes back sooner, and sooner still for what it kills. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { WHIRLWIND } from '../../src/content/perks/whirlwind';
import { CONTENT } from '../fixture';
import { KING_ID, damageUnit, drainEvents, kingOf, step, type DamageSource, type GameState } from '../../src/sim';
import { WORLD, foe, night, tell } from './fixtures';

const ABILITY: DamageSource = { unitId: KING_ID, via: 'ability' };
const full = CONTENT.king!.ability.cooldownSec * 30;
/** A night with the king far from everything and the ability's wait set by hand. */
function waiting(perks: string[], wait: number): GameState {
  const s = night(perks);
  const k = kingOf(s)!;
  k.x = 13; k.y = 13;
  s.king.abilityCooldown = wait;
  return s;
}
/** Fells so many enemies by the hand named, far from the king, and plays the step that tells of them. */
function fell(s: GameState, count: number, source: DamageSource): void {
  for (let i = 0; i < count; i += 1) {
    const m = foe(s, 'marauder', 2, 12, 5);
    m.speed = 0;
    damageUnit(s, WORLD, m.id, 1e9, 'normal', source);
  }
  step(s, WORLD);
}

describe('«Вихрь»', () => {
  it('makes the wait for the ability two fifths shorter', () => {
    const plain = night([]), s = night(['whirlwind']);
    for (const state of [plain, s]) tell(state, { type: 'ability' });
    expect(plain.king.abilityCooldown).toBe(full);
    expect(s.king.abilityCooldown).toBe(Math.round(full * 0.6));
  });

  it('takes a second off the wait for an enemy the ability killed, four for four', () => {
    for (const kills of [1, 4]) {
      const control = waiting(['whirlwind'], 200), s = waiting(['whirlwind'], 200);
      fell(control, kills, { via: 'effect' });
      fell(s, kills, ABILITY);
      expect(control.king.abilityCooldown - s.king.abilityCooldown, `${kills}`).toBe(30 * kills);
    }
  });

  it('never brings the wait below one second, and leaves a shorter wait alone', () => {
    const s = waiting(['whirlwind'], 100);
    fell(s, 6, ABILITY);
    expect(s.king.abilityCooldown).toBe(30);
    const short = waiting(['whirlwind'], 20), control = waiting(['whirlwind'], 20);
    fell(short, 2, ABILITY);
    fell(control, 2, { via: 'effect' });
    expect(short.king.abilityCooldown).toBe(control.king.abilityCooldown);
  });

  it('counts neither his blade, nor a soldier, nor a tower, nor a fall of his own people', () => {
    const control = waiting(['whirlwind'], 200), s = waiting(['whirlwind'], 200);
    fell(control, 3, { via: 'effect' });
    fell(s, 1, { unitId: KING_ID, via: 'attack' });
    s.king.abilityCooldown += 1;
    fell(s, 1, { unitId: -5, via: 'ability' });
    s.king.abilityCooldown += 1;
    fell(s, 1, { spotId: 'T1', via: 'attack' });
    s.king.abilityCooldown += 1;
    // Three steps against one, and a step given back after each: the two waits are one step apart.
    expect(s.king.abilityCooldown - 1).toBe(control.king.abilityCooldown);
  });

  it('says where it did its thing', () => {
    const s = waiting(['whirlwind'], 200);
    drainEvents(s);
    fell(s, 1, ABILITY);
    expect(drainEvents(s).filter((e) => e.type === 'modTriggered')).toEqual([{ type: 'modTriggered', modId: 'whirlwind', x: 2, y: 12 }]);
  });

  it('does nothing without the perk', () => {
    const control = waiting([], 200), s = waiting([], 200);
    fell(control, 2, { via: 'effect' });
    fell(s, 2, ABILITY);
    expect(s.king.abilityCooldown).toBe(control.king.abilityCooldown);
  });

  it('counts what a real rush kills', () => {
    const s = night(['whirlwind']);
    const k = kingOf(s)!;
    k.x = 13; k.y = 13;
    const m = foe(s, 'marauder', 14.5, 13, 1);
    m.speed = 0;
    tell(s, { type: 'move', x: 1, y: 0 });
    tell(s, { type: 'ability' });
    const started = s.king.abilityCooldown;
    let triggered = 0, steps = 0;
    for (; steps < 20 && triggered === 0; steps += 1) {
      step(s, WORLD);
      triggered += drainEvents(s).filter((e) => e.type === 'modTriggered' && e.modId === 'whirlwind').length;
    }
    expect(m.hp).toBe(0);
    expect(triggered).toBe(1);
    expect(s.king.abilityCooldown).toBe(started - steps - 30);
  });

  it('says its numbers to the player', () => {
    expect(STR['perk.whirlwind.desc']).toContain(`на ${Math.round((1 - WHIRLWIND.cooldownMul) * 100)}% короче`);
    expect(STR['perk.whirlwind.desc']).toContain('ещё на секунду');
    expect(WHIRLWIND.perKillSec).toBe(1);
  });
});
