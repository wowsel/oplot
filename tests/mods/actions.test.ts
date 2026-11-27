/** Plan 14, part A: what a modifier's handler may do — give gold, shorten the king's wait, bring a soldier back, tell the view. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, activeMods, applyCommand, createGame, createWorld, damageBuilding, defaultPost, digestOf, drainEvents, fromSave, giveGold, issue, replay,
  reviveSoldier, sealLog, shortenAbility, slotPoint, soldierId, squadOf, startLog, step, toSave, triggered,
  type Command, type Content, type GameState, type ModCtx, type ModDef,
} from '../../src/sim';

const TEST: Content = { ...CONTENT, mods: { helper: { id: 'helper', kind: 'perk' } satisfies ModDef } };
const WORLD = createWorld(TEST, 'greenford');
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

function night(build: [string, string][] = []): { s: GameState; ctx: ModCtx } {
  const s = createGame(WORLD, { seed: 5, loadout: { perks: ['helper'], mutations: [] } });
  s.gold = 999;
  for (const [spotId, variantId] of build) tell(s, { type: 'build', spotId, variantId });
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  drainEvents(s);
  return { s, ctx: activeMods(s, WORLD)[0].ctx! };
}

describe('giveGold', () => {
  it('adds the gold and says so with an income event that names the modifier, at the castle unless told otherwise', () => {
    const { s, ctx } = night([['M1', 'windmill']]);
    giveGold(ctx, 3);
    giveGold(ctx, 2, 'M1');
    expect(s.gold).toBe(999 - CONTENT.buildings.mill.costs[0] + 5);
    expect(drainEvents(s)).toEqual([
      { type: 'income', spotId: CASTLE_SPOT, amount: 3, modId: 'helper' },
      { type: 'income', spotId: 'M1', amount: 2, modId: 'helper' },
    ]);
  });

  it('does nothing for nought, a part of a coin, a debt or what is not a number', () => {
    const { s, ctx } = night();
    for (const amount of [0, 0.5, 2.5, -1, NaN, Infinity]) giveGold(ctx, amount);
    expect(s.gold).toBe(999);
    expect(drainEvents(s)).toEqual([]);
  });
});

describe('shortenAbility', () => {
  it('takes seconds off the wait, never to below nought, and leaves a ready ability alone', () => {
    const { s, ctx } = night();
    s.king.abilityCooldown = 100;
    shortenAbility(ctx, 1);
    expect(s.king.abilityCooldown).toBe(70);
    shortenAbility(ctx, 10);
    expect(s.king.abilityCooldown).toBe(0);
    shortenAbility(ctx, 1);
    expect(s.king.abilityCooldown).toBe(0);
    s.king.abilityCooldown = 50;
    for (const bad of [0, -1, NaN]) shortenAbility(ctx, bad);
    expect(s.king.abilityCooldown).toBe(50);
  });

  it('stops at its floor: with one second it leaves thirty steps, and a wait already shorter than that is not made longer', () => {
    const { s, ctx } = night();
    s.king.abilityCooldown = 100;
    shortenAbility(ctx, 1, 1);
    expect(s.king.abilityCooldown).toBe(70);
    shortenAbility(ctx, 5, 1);
    expect(s.king.abilityCooldown).toBe(30);
    shortenAbility(ctx, 5, 1);
    expect(s.king.abilityCooldown).toBe(30);
    s.king.abilityCooldown = 12;
    shortenAbility(ctx, 5, 1);
    expect(s.king.abilityCooldown).toBe(12);
  });
});

describe('reviveSoldier', () => {
  const fell = (s: GameState, slot: number): void => { s.units = s.units.filter((u) => u.id !== soldierId(WORLD, 'BI1', slot)); };

  it('brings the soldier back with the id it had, beside its barracks, in full health, and says so', () => {
    const { s, ctx } = night([['BI1', 'spearmen']]);
    // The squad follows the king: its post is where he is, far from the barracks.
    s.squads.BI1.post = { x: 13, y: 9.5 };
    fell(s, 1);
    const u = reviveSoldier(ctx, 'BI1', 1)!;
    const squad = squadOf(s, WORLD, s.buildings.BI1)!;
    const at = slotPoint(WORLD, defaultPost(s, WORLD, 'BI1'), 1);
    expect(u).toMatchObject({ id: soldierId(WORLD, 'BI1', 1), kind: 'spearman', side: 'ally', x: at.x, y: at.y, hp: squad.maxHp, maxHp: squad.maxHp, damage: squad.damage, speed: squad.speed, soldier: { squad: 'BI1', slot: 1 } });
    expect(s.units.at(-1)).toBe(u);
    expect(drainEvents(s)).toEqual([{ type: 'soldierReturned', unitId: u.id, spotId: 'BI1', slot: 1, x: at.x, y: at.y }]);
  });

  it('gives the numbers of the barracks\' level as it is now', () => {
    const s = createGame(WORLD, { seed: 5, loadout: { perks: ['helper'], mutations: [] } });
    s.gold = 999;
    tell(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    tell(s, { type: 'upgrade', spotId: 'BI1' });
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    fell(s, 0);
    const u = reviveSoldier(activeMods(s, WORLD)[0].ctx!, 'BI1', 0)!;
    expect(u.maxHp).toBe(Math.round(CONTENT.units.spearman.hp * CONTENT.combat.squadLevelMul[1]));
    expect(u.hp).toBe(u.maxHp);
  });

  it('gives null when the barracks has fallen, the slot is taken by a living soldier or by a body, or there is no such slot or squad', () => {
    const { s, ctx } = night([['BI1', 'spearmen']]);
    const size = s.units.filter((u) => u.soldier).length;
    expect(reviveSoldier(ctx, 'BI1', 0)).toBeNull();                    // alive and on the field
    s.units.find((u) => u.soldier?.slot === 0)!.hp = 0;
    expect(reviveSoldier(ctx, 'BI1', 0)).toBeNull();                    // its body is still there
    expect(reviveSoldier(ctx, 'BI1', size)).toBeNull();                 // the squad has no such slot at this level
    expect(reviveSoldier(ctx, 'BI1', -1)).toBeNull();
    expect(reviveSoldier(ctx, 'BI1', 0.5)).toBeNull();
    expect(reviveSoldier(ctx, 'BI2', 0)).toBeNull();                    // nothing is built there
    expect(reviveSoldier(ctx, 'T1', 0)).toBeNull();
    fell(s, 0);
    damageBuilding(s, WORLD, 'BI1', 1e9, { via: 'effect' });
    expect(reviveSoldier(ctx, 'BI1', 0)).toBeNull();                    // the barracks has fallen
    expect(drainEvents(s).some((e) => e.type === 'soldierReturned')).toBe(false);
    expect(s.units.filter((u) => u.soldier).length).toBe(size - 1);
  });

  it('is for the night only', () => {
    const s = createGame(WORLD, { seed: 5, loadout: { perks: ['helper'], mutations: [] } });
    expect(() => reviveSoldier(activeMods(s, WORLD)[0].ctx!, 'BI1', 0)).toThrow(/during day/);
  });
});

describe('triggered', () => {
  it('tells the view which modifier did its thing, and where when it has a place', () => {
    const { s, ctx } = night();
    triggered(ctx, { x: 13, y: 8 });
    triggered(ctx);
    expect(drainEvents(s)).toEqual([{ type: 'modTriggered', modId: 'helper', x: 13, y: 8 }, { type: 'modTriggered', modId: 'helper' }]);
  });
});

describe('the state of a battle with the empty loadout', () => {
  it('has no new keys: a save reads back to the same state, and a journal plays back to the same digest', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = createGame(world, { seed: 9 });
    s.gold = 999;
    const log = startLog(s);
    for (const cmd of [{ type: 'build', spotId: 'BI1', variantId: 'spearmen' }, { type: 'build', spotId: 'T2', variantId: 'arrowtower' }, { type: 'startNight' }] as const) {
      expect(issue(s, world, log, cmd)).toEqual({ ok: true });
    }
    for (let i = 0; i < 400 && s.phase === 'night'; i += 1) {
      step(s, world);
      expect(s.units.every((u) => !('felledBy' in u))).toBe(true);
      expect('volley' in s.king).toBe(false);
    }
    sealLog(s, log);
    expect(digestOf(replay(CONTENT, JSON.parse(JSON.stringify(log)) as typeof log).state)).toBe(log.outcome!.digest);
    while (s.phase === 'night') step(s, world);
    expect(s.phase).toBe('day');
    const save = toSave(s, world);
    expect(save.version).toBe(2);
    // A save keeps the day, not where everyone stands: what it reads back to saves to the same again.
    const loaded = fromSave(JSON.parse(JSON.stringify(save)), CONTENT)!;
    expect(toSave(loaded, world)).toEqual(save);
    expect(Object.keys(loaded).sort()).toEqual(Object.keys(s).sort());
  });
});
