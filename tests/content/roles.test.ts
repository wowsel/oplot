/** Plan 14b: the roles of the squads, on the game's own content. */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME, STR } from '../../src/content';
import { CONTENT as FROZEN } from '../fixture';
import { postSquads } from '../../src/balance';
import { KING_ID, step, type GameEvent, type GameState, type UnitState } from '../../src/sim';
import { WORLD, enemies, pack, play, scene, soldiers } from './roles-field';

describe('a weapon that holds', () => {
  it('is a blade, and its numbers are shares and seconds', () => {
    for (const content of [GAME, FROZEN]) {
      for (const unit of Object.values(content.units)) {
        const hold = unit.attack.hold;
        if (!hold) continue;
        expect(unit.attack.projectileSpeed, unit.id).toBeUndefined();
        expect(hold.slowMul > 0 && hold.slowMul <= 1, unit.id).toBe(true);
        expect(hold.sec, unit.id).toBeGreaterThan(0);
        if (hold.against) expect(hold.against.slowMul > 0 && hold.against.slowMul <= 1, unit.id).toBe(true);
      }
    }
  });

  it('a dash is a blade\'s, faster than the unit walks, and its numbers are cells and seconds', () => {
    for (const content of [GAME, FROZEN]) {
      for (const unit of Object.values(content.units)) {
        const charge = unit.attack.charge;
        if (!charge) continue;
        expect(unit.attack.projectileSpeed, unit.id).toBeUndefined();
        expect(charge.speed, unit.id).toBeGreaterThan(unit.speed);
        expect(charge.range, unit.id).toBeGreaterThan(unit.attack.range);
        expect(charge.stunSec >= 0 && charge.cooldownSec > 0, unit.id).toBe(true);
      }
    }
  });
});

/** Where every bot posts the infantry of BI1 with the west mine built: between the gate and the mine, two cells and a half from the mine. */
const FRONT = { x: 3, y: 9 };
/** Two cells behind the mine, on the castle's side: the hounds do not pass through it. */
const BEHIND = { x: 7.5, y: 8.5 };
const MINE = GAME.buildings.mine.hp[0];
/** Marauders, and eight seconds later more of them with three hounds among them: the second surge of the second night. */
const MIXED = [...pack('west', 'marauder', 5), ...pack('west', 'marauder', 6, 8), ...pack('west', 'hound', 3, 8.7)];

describe('spearmen and the hounds, on «Зелёный брод»', () => {
  it('the post the tests name is the one the bots take', () => {
    const day = scene(['R1:goldmine', 'BI1:spearmen'], {}, []);
    expect(postSquads(day, WORLD)).toEqual([{ type: 'squadHold', squads: ['BI1'], x: FRONT.x, y: FRONT.y }]);
  });

  it('spearmen between the gate and the west mine stop a pack of five: the mine stands, hardly bitten, and no hound is left to bite it', () => {
    const s = scene(['R1:goldmine', 'BI1:spearmen'], { BI1: FRONT }, pack('west', 'hound', 5));
    const seen = play(s, 30, 'R1');
    // 2.5 of 200 on the starting numbers.
    expect(seen.lost).toBeLessThan(MINE / 4);
    expect(seen.lost).toBeLessThanOrEqual(10);
    expect(enemies(s, 'hound').filter((h) => h.enemy!.targetUnit === null)).toEqual([]);
    expect(soldiers(s, 'BI1')).toHaveLength(4);
  });

  it('shieldbearers at the same post do not: the hounds run past them and the mine is bitten many times over', () => {
    const spears = play(scene(['R1:goldmine', 'BI1:spearmen'], { BI1: FRONT }, pack('west', 'hound', 5)), 30, 'R1');
    const shields = play(scene(['R1:goldmine', 'BI1:shieldbearers'], { BI1: FRONT }, pack('west', 'hound', 5)), 30, 'R1');
    // 80 of 200 on the starting numbers, against 2.5.
    expect(shields.lost).toBeGreaterThanOrEqual(MINE / 4);
    expect(shields.lost).toBeGreaterThanOrEqual(spears.lost * 2);
    // And nobody of them was touched: a hound minds only the one who drew it.
    expect(shields.soldiersHurt).toBe(0);
  });

  it('a spearman holds the hound he struck: in the second and a half after the blow it gets no further than a cell and a half', () => {
    const s = scene(['R1:goldmine', 'BI1:spearmen'], { BI1: FRONT }, pack('west', 'hound', 1));
    let hound = enemies(s, 'hound')[0];
    let from: { x: number; y: number } | null = null;
    for (let i = 0; i < 300 && !from; i += 1) {
      step(s, WORLD);
      hound ??= enemies(s, 'hound')[0];
      if (hound) { hound.maxHp = 1e6; hound.hp = Math.max(hound.hp, 1e5); }
      if (hound?.effects.some((e) => e.kind === 'slow')) from = { x: hound.x, y: hound.y };
    }
    expect(from).not.toBeNull();
    expect(hound.effects).toContainEqual({ kind: 'slow', ticksLeft: 45, mul: 0.4 });
    // Nobody strikes it again: what is measured is one blow.
    for (const u of soldiers(s, 'BI1')) u.cooldown = 1_000_000;
    for (let i = 0; i < 45; i += 1) step(s, WORLD);
    expect(Math.hypot(hound.x - from!.x, hound.y - from!.y)).toBeLessThanOrEqual(2.5 * 0.4 * 1.5 + 1e-9);
  });

  it('spearmen posted behind the mine, where no hound passes, still reach them: the mine is bitten and stands', () => {
    const s = scene(['R1:goldmine', 'BI1:spearmen'], { BI1: BEHIND }, pack('west', 'hound', 5));
    const seen = play(s, 30, 'R1');
    // 15 of 200 on the starting numbers; shieldbearers there lose 177.5.
    expect(seen.lost).toBeGreaterThan(0);
    expect(seen.lost).toBeLessThan(MINE / 4);
    expect(enemies(s, 'hound')).toEqual([]);
    const shields = play(scene(['R1:goldmine', 'BI1:shieldbearers'], { BI1: BEHIND }, pack('west', 'hound', 5)), 30, 'R1');
    expect(shields.lost).toBeGreaterThanOrEqual(seen.lost * 2);
  });

  it('busy with marauders, the spearmen let them go for the hounds that come after: the mine is whole', () => {
    for (const post of [FRONT, BEHIND]) {
      const s = scene(['R1:goldmine', 'BI1:spearmen'], { BI1: post }, MIXED);
      const seen = play(s, 30, 'R1');
      // 0 at the front post and 12.5 behind the mine, on the starting numbers.
      expect(seen.lost, JSON.stringify(post)).toBeLessThan(MINE / 4);
      expect(enemies(s, 'hound'), JSON.stringify(post)).toEqual([]);
      expect(s.buildings.R1.hp).toBeGreaterThan(0);
    }
    const shields = play(scene(['R1:goldmine', 'BI1:shieldbearers'], { BI1: FRONT }, MIXED), 30, 'R1');
    // A fifth of the mine, was a quarter: since a blade goes for the one nearest to the castle of those it sees, the shieldbearers lose 47 of 200 here (the spearmen none).
    expect(shields.lost).toBeGreaterThanOrEqual(MINE / 5);
  });
});

const hitsOnSpot = (events: GameEvent[], spotId: string, by?: (unitId: number) => boolean): number =>
  events.filter((e) => e.type === 'unitAttacked' && e.spotId === spotId && (by === undefined || by(e.unitId))).length;
/** A far corner of the west field: nobody there is in anyone's way. */
const AWAY = { x: 3.5, y: 14.5 };

/** Enemies of a kind striking the west mine, which does not fall; the squad of BI1 stands far off, still and not striking. */
function atMine(variant: string, kind: string, count = 1): { s: GameState; foes: UnitState[]; men: UnitState[] } {
  const s = scene(['R1:goldmine', `BI1:${variant}`], { BI1: AWAY }, pack('west', kind, count));
  s.buildings.R1.hp = 1e9;
  const men = soldiers(s, 'BI1');
  for (const u of men) { u.speed = 0; u.cooldown = 1_000_000; }
  let events: GameEvent[] = [];
  for (let i = 0; i < 40 && hitsOnSpot(events, 'R1') < count; i += 1) events = play(s, 1, 'R1').events;
  const foes = enemies(s, kind);
  for (const m of foes) { m.maxHp = 1e6; m.hp = 1e6; }
  expect(foes.map((m) => m.enemy!.targetSpot)).toEqual(Array(count).fill('R1'));
  return { s, foes, men };
}
/** Puts a man so many cells south of an enemy, middle to middle. */
const bring = (man: UnitState, m: UnitState, cells: number): void => { man.x = m.x; man.y = m.y + cells; };

describe('shieldbearers are a shield, on «Зелёный брод»', () => {
  it('a marauder, an armoured one and a chief that strike the mine turn on a shieldbearer three cells and a half off, and not on one a tenth further', () => {
    expect(GAME.units.shieldbearer.taunt).toBe(3.5);
    for (const kind of ['marauder', 'armored', 'chief']) {
      for (const [cells, drawn] of [[3.5, true], [3.6, false]] as const) {
        const { s, foes: [m], men } = atMine('shieldbearers', kind);
        bring(men[0], m, cells);
        step(s, WORLD);
        expect(m.enemy!.targetUnit, `${kind} at ${cells}`).toBe(drawn ? men[0].id : null);
        expect(m.enemy!.targetSpot, `${kind} at ${cells}`).toBe(drawn ? null : 'R1');
      }
    }
  });

  it('while one of them lives within the radius no raider strikes the building; when the last has fallen they go back to it', () => {
    const { s, foes, men } = atMine('shieldbearers', 'marauder', 3);
    for (const m of foes) { m.maxHp = 54; m.hp = 54; }
    for (const [i, u] of men.entries()) { bring(u, foes[0], 2 + i * 0.4); u.maxHp = 1e6; u.hp = 1e6; }
    step(s, WORLD);
    const raiders = new Set(foes.map((m) => m.id));
    const held = play(s, 10, 'R1').events;
    expect(hitsOnSpot(held, 'R1', (id) => raiders.has(id))).toBe(0);
    expect(held.filter((e) => e.type === 'unitStruck' && raiders.has(e.unitId)).length).toBeGreaterThan(10);
    // Two fall: the one left still holds all three.
    s.units = s.units.filter((u) => u !== men[1] && u !== men[2]);
    expect(hitsOnSpot(play(s, 5, 'R1').events, 'R1', (id) => raiders.has(id))).toBe(0);
    s.units = s.units.filter((u) => u !== men[0]);
    expect(hitsOnSpot(play(s, 8, 'R1').events, 'R1', (id) => raiders.has(id))).toBeGreaterThan(3);
  });

  it('spearmen beside the mine the marauders already strike do not take them off it; the king does', () => {
    const { s, foes: [m], men } = atMine('spearmen', 'marauder');
    bring(men[0], m, 1.5);
    const events = play(s, 4, 'R1').events;
    expect(m.enemy).toMatchObject({ targetSpot: 'R1', targetUnit: null });
    expect(hitsOnSpot(events, 'R1')).toBeGreaterThanOrEqual(3);
    const king = s.units.find((u) => u.id === KING_ID)!;
    bring(king, m, 2.9);
    step(s, WORLD);
    expect(m.enemy).toMatchObject({ targetSpot: null, targetUnit: KING_ID });
  });

  it('a ram and a hound within the radius go on striking the building', () => {
    for (const kind of ['ram', 'hound']) {
      const { s, foes: [m], men } = atMine('shieldbearers', kind);
      bring(men[0], m, 1.5);
      const events = play(s, 4, 'R1').events;
      expect(m.enemy, kind).toMatchObject({ targetSpot: 'R1', targetUnit: null });
      expect(hitsOnSpot(events, 'R1'), kind).toBeGreaterThan(0);
    }
  });

  it('before the wall of a pass they shield it; behind the standing wall they shield nothing; when it falls the raiders go for them', () => {
    // The west pass: the wall W1 in column 10, the road along row 9.
    const wallHits = (post: { x: number; y: number }): { s: GameState; hits: number; men: UnitState[] } => {
      const s = scene(['W1:wall', 'BI1:shieldbearers'], { BI1: post }, pack('west', 'marauder', 4));
      s.buildings.W1.hp = 1e9;
      const men = soldiers(s, 'BI1');
      // They hold their ground and do not strike: what is looked at is whom the raiders go for.
      for (const u of men) { u.maxHp = 1e6; u.hp = 1e6; u.cooldown = 1_000_000; u.speed = 0; }
      return { s, hits: hitsOnSpot(play(s, 25, 'W1').events, 'W1'), men };
    };
    const before = wallHits({ x: 8.5, y: 9.5 });
    expect(before.hits).toBe(0);
    expect(enemies(before.s).every((m) => m.enemy!.targetUnit !== null && m.enemy!.targetUnit < 0)).toBe(true);
    const behind = wallHits({ x: 12.5, y: 9.5 });
    expect(behind.hits).toBeGreaterThan(10);
    expect(enemies(behind.s).every((m) => m.enemy!.targetSpot === 'W1')).toBe(true);
    expect(behind.men.every((u) => u.hp === u.maxHp)).toBe(true);
    behind.s.buildings.W1.hp = 0;
    play(behind.s, 3, 'W1');
    expect(enemies(behind.s).every((m) => m.enemy!.targetUnit !== null && m.enemy!.targetUnit < 0)).toBe(true);
  });

  it('their taunt reaches no further than a raider follows a man', () => {
    for (const unit of Object.values(GAME.units)) if (unit.taunt !== undefined) expect(unit.taunt).toBeLessThanOrEqual(GAME.combat.peopleLeash);
  });
});

describe('the nights of «Зелёный брод» and the hounds', () => {
  const nights = GAME.lands.greenford.nights;
  const count = (night: number, of: (enemy: string, gateId: string) => boolean): number =>
    nights[night - 1].reduce((sum, w) => sum + w.units.reduce((n, u) => n + (of(u.enemy, w.gateId) ? u.count : 0), 0), 0);
  const gates = GAME.lands.greenford.gates.map((g) => g.id);

  it('from the second night on, hounds come mostly by one gate: six or more there, and no more than half as many by any other', () => {
    const by: string[] = [];
    for (let night = 2; night <= 10; night += 1) {
      const hounds = gates.map((g) => ({ g, n: count(night, (enemy, gateId) => enemy === 'hound' && gateId === g) })).sort((a, b) => b.n - a.n);
      expect(hounds[0].n, `night ${night}`).toBeGreaterThanOrEqual(6);
      expect(hounds[1].n * 2, `night ${night}`).toBeLessThanOrEqual(hounds[0].n);
      by.push(hounds[0].g);
    }
    expect(by).toEqual(['east', 'east', 'west', 'east', 'north', 'west', 'east', 'north', 'north']);
  });

  it('are made of the same enemies as before the hounds were moved between the gates', () => {
    const kinds = ['marauder', 'hound', 'armored', 'ram', 'chief'];
    const totals = Array.from({ length: 10 }, (_, i) => kinds.map((kind) => count(i + 1, (enemy) => enemy === kind)));
    expect(totals).toEqual([
      [10, 0, 0, 0, 0],
      [16, 7, 0, 0, 0],
      [23, 8, 0, 0, 0],
      [27, 8, 4, 0, 0],
      [45, 9, 3, 0, 0],
      [33, 10, 8, 0, 0],
      [34, 10, 8, 2, 0],
      [26, 10, 13, 2, 0],
      [41, 12, 15, 1, 0],
      [37, 10, 17, 2, 2],
    ]);
    // And night by night as many through each gate in each surge: nights 5 and 7 by their surges.
    const surge = (night: number, atSec: number): Record<string, number> => Object.fromEntries(gates.map((g) =>
      [g, nights[night - 1].filter((w) => w.atSec === atSec && w.gateId === g).reduce((n, w) => n + w.units.reduce((a, u) => a + u.count, 0), 0)]));
    // (The north of the fifth night's third surge has one more since the owner's fifth game: the brute.)
    expect(surge(5, 18)).toEqual({ west: 6, east: 5, north: 5 });
    expect(surge(7, 0)).toEqual({ west: 4, east: 4, north: 4 });
    expect(surge(7, 24)).toEqual({ west: 7, east: 4, north: 5 });
  });
});

describe('the cards of the two squads of infantry', () => {
  it('say their roles in no more than fifty characters each', () => {
    expect(STR['variant.spearmen.desc']).toBe('Четыре бойца. Только они останавливают гончих.');
    expect(STR['variant.shieldbearers.desc']).toBe('Трое в броне. Прикрывают здания: враги бьют их.');
    for (const key of ['variant.spearmen.desc', 'variant.shieldbearers.desc']) expect(STR[key].length, key).toBeLessThanOrEqual(50);
  });
});
