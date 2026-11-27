/** Plan 14b: a raider that has taken a building leaves it only for the king or for one who taunts. */
import { describe, expect, it } from 'vitest';
import { KING_ID, step, type GameEvent, type GameState, type UnitState } from '../../src/sim';
import { WORLD, foe, nightWith, put, run, squad } from './helpers';

const attacks = (events: GameEvent[], unitId: number, spotId: string): number =>
  events.filter((e) => e.type === 'unitAttacked' && e.unitId === unitId && e.spotId === spotId).length;

/** A raider of the kind striking the mine R1 at (2, 6), with health to spare; the squad of BI1 kept far away and still. */
function atMine(variant: string, kind = 'marauder'): { s: GameState; m: UnitState; men: UnitState[] } {
  const s = nightWith(['R1:goldmine', `BI1:${variant}`]);
  s.buildings.R1.hp = 1e9;
  const men = squad(s, 'BI1');
  for (const u of men) { u.x = 4.5; u.y = 12.5; u.speed = 0; u.cooldown = 100000; }
  s.squads.BI1.post = { x: 4.5, y: 12.5 };
  const m = foe(s, kind, 'west', 2.5);
  m.maxHp = m.hp = 1e6;
  const events = run(s, 3);
  expect(m.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
  expect(attacks(events, m.id, 'R1')).toBeGreaterThan(0);
  return { s, m, men };
}
/** Puts a man so many cells south of the raider. */
const bring = (man: UnitState, m: UnitState, cells: number): void => { man.x = m.x; man.y = m.y + cells; };

describe('a raider that strikes a building', () => {
  it('does not leave it for a spearman who comes right up to it', () => {
    const { s, m, men } = atMine('spearmen');
    bring(men[0], m, 1.2);
    const events = run(s, 4);
    expect(m.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
    expect(attacks(events, m.id, 'R1')).toBeGreaterThanOrEqual(3);
    expect(men[0].hp).toBe(men[0].maxHp);
  });

  it('leaves it for a shieldbearer within his taunt, and strikes him and not the building', () => {
    const { s, m, men } = atMine('shieldbearers');
    bring(men[0], m, 2.4);
    step(s, WORLD);
    expect(m.enemy).toMatchObject({ targetSpot: null, targetUnit: men[0].id });
    const events = run(s, 6);
    expect(attacks(events, m.id, 'R1')).toBe(0);
    expect(men[0].hp).toBeLessThan(men[0].maxHp);
  });

  it('does not leave it for a shieldbearer further off than his taunt, though nearer than a raider senses people', () => {
    const { s, m, men } = atMine('shieldbearers');
    bring(men[0], m, 2.7);
    const events = run(s, 3);
    expect(m.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
    expect(attacks(events, m.id, 'R1')).toBeGreaterThanOrEqual(2);
  });

  it('leaves it for the king who comes within its sense, as it always did', () => {
    const { s, m } = atMine('spearmen');
    const k = put(s, m.x, m.y + 2.5);
    k.cooldown = 100000;
    step(s, WORLD);
    expect(m.enemy).toMatchObject({ targetSpot: null, targetUnit: KING_ID });
  });

  it('goes back to the building when the last shieldbearer who drew it has fallen', () => {
    const { s, m, men } = atMine('shieldbearers');
    bring(men[0], m, 2);
    run(s, 1);
    expect(m.enemy!.targetUnit).toBe(men[0].id);
    s.units = s.units.filter((u) => !men.includes(u));
    const events = run(s, 6);
    expect(m.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
    expect(attacks(events, m.id, 'R1')).toBeGreaterThan(0);
  });

  it('is so for the armoured and for the chief as for the marauder', () => {
    for (const kind of ['armored', 'chief']) {
      const spears = atMine('spearmen', kind);
      bring(spears.men[0], spears.m, 1.5);
      run(spears.s, 2);
      expect(spears.m.enemy, kind).toMatchObject({ targetSpot: 'R1', targetUnit: null });
      const shields = atMine('shieldbearers', kind);
      bring(shields.men[0], shields.m, 2);
      run(shields.s, 1);
      expect(shields.m.enemy!.targetUnit, kind).toBe(shields.men[0].id);
    }
  });
});

describe('a raider still on its road', () => {
  it('turns on a spearman who is within its sense, as it always did', () => {
    const s = nightWith(['BI1:spearmen']);
    const men = squad(s, 'BI1');
    for (const u of men) u.cooldown = 100000;
    const m = foe(s, 'marauder', 'west', 3);              // on the road at (3.5, 7.5), the spearmen a cell south of it
    m.maxHp = m.hp = 1e6;
    run(s, 0.5);
    expect(m.enemy!.targetSpot).toBeNull();
    expect(men.map((u) => u.id)).toContain(m.enemy!.targetUnit);
  });
});

describe('a ram and a hound at a building', () => {
  it('mind no shieldbearer, however near', () => {
    for (const kind of ['ram', 'hound']) {
      const { s, m, men } = atMine('shieldbearers', kind);
      bring(men[0], m, 1.5);
      const events = run(s, 4);
      expect(m.enemy, kind).toMatchObject({ targetSpot: 'R1', targetUnit: null });
      expect(attacks(events, m.id, 'R1'), kind).toBeGreaterThan(0);
    }
  });
});
