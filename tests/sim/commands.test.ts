import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, nightSeed } from '../../src/sim';
import { accept, newGame, refuse } from '../helpers';

describe('build', () => {
  it('builds the chosen variant at level 1 with full health and takes the price', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    expect(s.gold).toBe(12 - 6);
    expect(s.buildings.M1).toEqual({
      spotId: 'M1', kind: 'mill', variantId: 'granary', level: 1, hp: 150, ruined: false, destroyedTonight: false, growth: 0,
    });
    expect(s.events).toEqual([{ type: 'built', spotId: 'M1' }]);
  });

  it('allows any spot on day 1, however far from the castle', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    expect(s.buildings.R1.kind).toBe('mine');
  });

  it('accepts gold exactly equal to the price and refuses one coin less', () => {
    const exact = newGame(6);
    accept(exact, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(exact.gold).toBe(0);
    refuse(newGame(5), { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'no-gold');
  });

  it('refuses an unknown spot, the castle spot, an occupied spot and a variant of another building', () => {
    const s = newGame(50);
    refuse(s, { type: 'build', spotId: 'nope', variantId: 'windmill' }, 'unknown-spot');
    refuse(s, { type: 'build', spotId: CASTLE_SPOT, variantId: 'citadel' }, 'unknown-spot');
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'goldmine' }, 'unknown-variant');
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'granary' }, 'occupied');
  });
});

describe('upgrade', () => {
  it('requires a castle of the target level for every other building', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    refuse(s, { type: 'upgrade', spotId: 'T1' }, 'castle-level');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'T1' });
    expect(s.buildings.T1).toMatchObject({ level: 2, hp: 375 });
    refuse(s, { type: 'upgrade', spotId: 'T1' }, 'castle-level');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    accept(s, { type: 'upgrade', spotId: 'T1' });
    expect(s.buildings.T1).toMatchObject({ level: 3, hp: 550 });
    expect(s.gold).toBe(100 - 4 - 10 - 5 - 16 - 8);
  });

  it('makes the castle pick its variant on the way to level 2 and never again', () => {
    const s = newGame(100);
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT }, 'needs-variant');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'windmill' }, 'unknown-variant');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 2, variantId: 'citadel', hp: 1690 });
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'variant-fixed');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 3, variantId: 'citadel', hp: 2470 });
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT }, 'max-level');
  });

  it('gives the court its extra income and leaves its health alone', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 2, variantId: 'court', hp: 1300 });
  });

  it('refuses a variant for a building that already has one', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    refuse(s, { type: 'upgrade', spotId: 'M1', variantId: 'granary' }, 'variant-fixed');
  });

  it('refuses an empty spot, a name every object has, and a lack of gold', () => {
    const s = newGame(9);
    refuse(s, { type: 'upgrade', spotId: 'M1' }, 'not-built');
    refuse(s, { type: 'upgrade', spotId: 'constructor' }, 'not-built');
    refuse(s, { type: 'repair', spotId: 'toString' }, 'not-built');
    refuse(s, { type: 'build', spotId: 'hasOwnProperty', variantId: 'windmill' }, 'unknown-spot');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'no-gold');
  });
});

describe('repair', () => {
  it('restores a ruined mine for half of what was put into it, rounded up', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    const before = s.gold;
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(s.gold).toBe(before - 5);
    expect(s.buildings.R1).toMatchObject({ ruined: false, hp: 200 });
  });

  it('refuses a building that is not ruined, an empty spot and a lack of gold', () => {
    const s = newGame(9);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    refuse(s, { type: 'repair', spotId: 'R1' }, 'not-ruined');
    refuse(s, { type: 'repair', spotId: 'R2' }, 'not-built');
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    refuse(s, { type: 'repair', spotId: 'R1' }, 'no-gold');
  });

  it('blocks upgrading a ruin', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    refuse(s, { type: 'upgrade', spotId: 'R1' }, 'ruined');
  });
});

describe('phases', () => {
  it('starts the night once and refuses every command until the day returns', () => {
    const s = newGame(100);
    accept(s, { type: 'startNight' });
    expect(s.phase).toBe('night');
    refuse(s, { type: 'startNight' }, 'wrong-phase');
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'wrong-phase');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'wrong-phase');
    refuse(s, { type: 'repair', spotId: 'R1' }, 'wrong-phase');
  });

  it('refuses commands after the battle has ended', () => {
    for (const phase of ['won', 'lost'] as const) {
      const s = newGame(100);
      s.phase = phase;
      refuse(s, { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'wrong-phase');
      refuse(s, { type: 'startNight' }, 'wrong-phase');
    }
  });

  it('reseeds the generator from the battle seed and the day when the night starts', () => {
    const a = newGame();
    const b = newGame();
    b.rng = 999;
    accept(a, { type: 'startNight' });
    accept(b, { type: 'startNight' });
    expect(a.rng).toBe(nightSeed(42, 1));
    expect(b.rng).toBe(a.rng);
  });
});
