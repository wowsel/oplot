/** Plan 14, part C: «Последний рубеж». */
import { describe, expect, it } from 'vitest';
import { PERKS } from '../../src/content/perks';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, KING_ID, applyCommand, blowDamage, centreOf, createGame, createWorld, damageBuilding, digestOf, drainEvents, endNight, fromSave, kingOf,
  maxHp, spawnEnemy, step, toSave,
  type Content, type GameEvent, type GameState, type ModDef,
} from '../../src/sim';
import { PERK_CONTENT, WORLD, battle, foe, night, quiet, tell } from './fixtures';

const HIT = { via: 'effect' } as const;
const CENTRE = centreOf(WORLD.land.castle);
const castleOf = (s: GameState) => s.buildings[CASTLE_SPOT];
const kingAway = (s: GameState): void => { s.units = s.units.filter((u) => u.id !== KING_ID); s.king.onField = false; s.king.respawnTicks = null; };

describe('«Последний рубеж»: the rescue', () => {
  it('keeps the castle standing for three seconds under ten marauders, and not a blow longer', () => {
    const s = night(['lastStand']);
    kingAway(s);
    for (let i = 0; i < 10; i += 1) foe(s, 'marauder', 10.6 + (i % 5) * 0.2, 7.2 + Math.floor(i / 5) * 0.8 + (i % 5) * 0.2, 100000);
    const blows = (events: GameEvent[]): number => events.filter((e) => e.type === 'unitAttacked' && e.spotId === CASTLE_SPOT).length;
    // They come to the castle and strike it; then it is left with one point of health.
    for (let i = 0; i < 600 && blows(drainEvents(s)) === 0; i += 1) step(s, WORLD);
    castleOf(s).hp = 1;
    let saved = -1, struck = 0;
    for (let i = 0; i < 600 && s.phase === 'night'; i += 1) {
      step(s, WORLD);
      const events = drainEvents(s);
      if (saved < 0) {
        if (events.some((e) => e.type === 'modTriggered')) saved = s.tick;
        continue;
      }
      if (s.phase !== 'night') break;
      // Ninety steps from the rescue on nothing hurts it, though the blows keep falling.
      expect(s.tick).toBeLessThan(saved + 90 + 31);
      if (s.tick < saved + 90) { struck += blows(events); expect(castleOf(s).hp).toBe(1); }
    }
    expect(saved).toBeGreaterThan(0);
    expect(struck).toBeGreaterThanOrEqual(5);
    expect(s.phase).toBe('lost');
  });

  it('holds against the deadly blow and three more on the same step', () => {
    const s = night(['lastStand']);
    for (let i = 0; i < 4; i += 1) damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    expect(castleOf(s).hp).toBe(1);
    expect(s.modState.lastStand).toEqual({ usedDay: 1, usedTick: 0 });
  });

  it('says so once, with the place of the castle and its own name', () => {
    const s = night(['lastStand']);
    drainEvents(s);
    for (let i = 0; i < 4; i += 1) damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    expect(drainEvents(s)).toEqual([{ type: 'modTriggered', modId: 'lastStand', x: CENTRE.x, y: CENTRE.y }]);
  });

  it('comes once a battle: not on a later night, nor after a save and a load', () => {
    const s = night(['lastStand']);
    damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    endNight(s, WORLD);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.modState.lastStand).toEqual({ usedDay: 1, usedTick: 0 });
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), PERK_CONTENT)!;
    expect(loaded.modState.lastStand).toEqual({ usedDay: 1, usedTick: 0 });
    for (const state of [s, loaded]) {
      quiet(state);
      damageBuilding(state, WORLD, CASTLE_SPOT, 1e9, HIT);
      expect(castleOf(state).hp).toBe(0);
    }
  });

  it('leaves no shield for the next night when the night ended under it, nor after a save and a load', () => {
    const s = night(['lastStand']);
    for (let i = 0; i < 10; i += 1) step(s, WORLD);
    damageBuilding(s, WORLD, CASTLE_SPOT, 1e9, HIT);
    damageBuilding(s, WORLD, CASTLE_SPOT, 50, HIT);
    expect(castleOf(s).hp).toBe(1);
    endNight(s, WORLD);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), PERK_CONTENT)!;
    for (const state of [s, loaded]) {
      quiet(state);
      // The same steps of the next night: the shield was that night's.
      for (let i = 0; i < 10; i += 1) step(state, WORLD);
      const full = castleOf(state).hp;
      damageBuilding(state, WORLD, CASTLE_SPOT, 50, HIT);
      expect(castleOf(state).hp).toBe(full - 50);
    }
  });

  it('is not spent on a blow that another modifier weakens to less than deadly', () => {
    const moat: ModDef = { id: 'moat', kind: 'perk', beforeBuildingDamage: (_ctx, hit) => (hit.building.spotId === CASTLE_SPOT ? hit.amount / 10 : hit.amount) };
    const content: Content = { ...CONTENT, mods: { ...PERKS, moat } };
    const world = createWorld(content, 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['lastStand', 'moat'], mutations: [] } });
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    const full = castleOf(s).hp;
    damageBuilding(s, world, CASTLE_SPOT, full * 5, HIT);
    expect(castleOf(s).hp).toBe(full / 2);
    expect(s.modState.lastStand).toEqual({ usedDay: 0, usedTick: 0 });
  });

  it('refuses a cell of the wrong shape in a save', () => {
    const save = JSON.parse(JSON.stringify(toSave(battle(['lastStand']), WORLD))) as Record<string, any>;
    expect(fromSave(save, PERK_CONTENT)).not.toBeNull();
    for (const cell of [{ used: true }, { usedDay: -1, usedTick: 0 }, { usedDay: 1.5, usedTick: 0 }, { usedDay: 1 }, { usedDay: 1, usedTick: 0, more: 1 }, null]) {
      expect(fromSave({ ...save, modState: { lastStand: cell } }, PERK_CONTENT), JSON.stringify(cell)).toBeNull();
    }
  });
});

describe('«Последний рубеж»: the blows by the castle', () => {
  const scene = (perks = ['lastStand']) => {
    const s = night(perks, [['BI1', 'spearmen'], ['T1', 'arrowtower']]);
    const soldier = s.units.find((u) => u.soldier)!, king = kingOf(s)!;
    const target = foe(s, 'marauder', 13, 11, 100000);
    const attack = CONTENT.units.spearman.attack;
    const by = (d: number): number => { soldier.x = CENTRE.x - d; soldier.y = CENTRE.y; return blowDamage(s, WORLD, soldier, attack, target) / soldier.damage; };
    return { s, soldier, king, target, by };
  };

  it('are half as hard again only while the castle has less than half its health', () => {
    const { s, by } = scene();
    const castle = castleOf(s), full = maxHp(s, WORLD, castle);
    expect(by(3)).toBe(1);
    castle.hp = full / 2;
    expect(by(3)).toBe(1);
    castle.hp = full / 2 - 1;
    expect(by(3)).toBe(1.5);
    castle.hp = 0;
    expect(by(3)).toBe(1);
  });

  it('are those of a soldier within six cells of the castle\'s middle, and of the king, and of nobody else', () => {
    const { s, king, target, by } = scene();
    castleOf(s).hp = 10;
    expect(by(6.0)).toBe(1.5);
    expect(by(6.1)).toBe(1);
    expect(blowDamage(s, WORLD, king, CONTENT.units.king.attack, target)).toBe(king.damage * 1.5);
    king.x = CENTRE.x + 6.1; king.y = CENTRE.y;
    expect(blowDamage(s, WORLD, king, CONTENT.units.king.attack, target)).toBe(king.damage);
    // A soldier of no barracks, put on the field by hand.
    const stray = { ...s.units.find((u) => u.soldier)!, id: -999, x: CENTRE.x, y: CENTRE.y + 2, soldier: { squad: 'militia', slot: 0, targetUnit: null } };
    expect(blowDamage(s, WORLD, stray, CONTENT.units.spearman.attack, target)).toBe(stray.damage);
    // An enemy's blow is not asked at all, and would not be raised.
    const enemy = spawnEnemy(s, WORLD, 'marauder', 'west');
    enemy.x = CENTRE.x; enemy.y = CENTRE.y + 2;
    expect(blowDamage(s, WORLD, enemy, CONTENT.units.marauder.attack, king)).toBe(enemy.damage);
  });

  it('are the hits of the king\'s rush too, and never the shots of a tower', () => {
    type Hit = Extract<GameEvent, { type: 'unitHit' }>;
    const first = (perks: string[], wanted: (h: Hit) => boolean, rush: boolean): number => {
      const s = night(perks, [['T1', 'arrowtower']]);
      castleOf(s).hp = 10;
      const king = kingOf(s)!;
      if (rush) {
        s.king.faceX = 1; s.king.faceY = 0;
        foe(s, 'marauder', king.x + 3.5, king.y, 100000);
        tell(s, { type: 'ability' });
      } else {
        kingAway(s);
        foe(s, 'marauder', 15.5, 8.5, 100000);
      }
      drainEvents(s);
      for (let i = 0; i < 150; i += 1) {
        step(s, WORLD);
        const hit = drainEvents(s).find((e): e is Hit => e.type === 'unitHit' && wanted(e));
        if (hit) return hit.amount;
      }
      throw new Error('no such hit');
    };
    expect(first(['lastStand'], (h) => h.source.via === 'ability', true) / first([], (h) => h.source.via === 'ability', true)).toBe(1.5);
    expect(first(['lastStand'], (h) => h.source.spotId === 'T1', false) / first([], (h) => h.source.spotId === 'T1', false)).toBe(1);
  });
});

describe('«Последний рубеж»: one seed, one night', () => {
  it('plays the same night twice, step for step', () => {
    const play = (): string[] => {
      const s = battle(['lastStand'], [['BI1', 'spearmen'], ['T2', 'arrowtower']], 11);
      tell(s, { type: 'startNight' });
      castleOf(s).hp = 300;
      const digests: string[] = [];
      for (let i = 0; i < 2000 && s.phase === 'night'; i += 1) { step(s, WORLD); digests.push(digestOf(s) + JSON.stringify(s.events.splice(0))); }
      return digests;
    };
    const a = play();
    expect(a.length).toBeGreaterThan(100);
    expect(play()).toEqual(a);
  });
});
