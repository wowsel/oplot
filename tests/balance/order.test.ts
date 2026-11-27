/** Plan 27: the bots under the perk «Орден» — the probes that put houses on the tower spots, the posts of their squads, the reading of their battles. */
import { describe, expect, it } from 'vitest';
import {
  LIMITS, SENSIBLE, VARIANT_PROBES, contentPrint, loadoutFor, newHand, postSquads, probing, readBattle, recordGame, strategyOf, battleMarkdown,
  playGame, type RecordOptions, type ReplayEnvelope,
} from '../../src/balance';
import { CONTENT, STR } from '../../src/content';
import { applyCommand, centreOf, createGame, createWorld, defaultPost, dist, type Command, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const ORDER = { perks: ['banner', 'unbreakable', 'loan', 'order'], mutations: [] };
const probe = (id: string) => VARIANT_PROBES.find((p) => p.id === id)!;
const game = (): GameState => {
  const s = createGame(WORLD, { seed: 1, loadout: ORDER });
  s.gold = 9999;
  return s;
};
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

describe('the probes of the order', () => {
  it('put clerics on the tower spot nearest to each mine and mages on the others, the strategy\'s tower as the fallback', () => {
    const s = game();
    const towers = new Map(probing(SENSIBLE, probe('order')).wishes(s, WORLD).filter((w) => WORLD.spots.get(w.spotId)?.kind === 'tower').map((w) => [w.spotId, w]));
    // On the ford the forward towers stand by the mines, where the infantry holds; the yard's two cover the north pass.
    expect(Object.fromEntries([...towers].map(([id, w]) => [id, w.variantId]))).toEqual({ T1: 'mages', T2: 'mages', T3: 'clerics', T4: 'clerics' });
    for (const w of towers.values()) expect(['arrowtower', 'catapult']).toContain(w.fallback);
    const only = (id: string): string[] => [...new Set(probing(SENSIBLE, probe(id)).wishes(s, WORLD).filter((w) => WORLD.spots.get(w.spotId)?.kind === 'tower').map((w) => w.variantId))];
    expect(only('order-mages')).toEqual(['mages']);
    expect(only('order-clerics')).toEqual(['clerics']);
  });

  it('need the flags the perk turns on', () => {
    for (const id of ['order', 'order-mages', 'order-clerics']) expect(loadoutFor(CONTENT, probe(id).needs)).toEqual({ perks: ['order'], mutations: [] });
    expect(strategyOf('sensible+order').id).toBe('sensible+order');
    expect(strategyOf('reckless+order-mages').king).toBe('reckless');
  });
});

describe('the bots\' posts under the order', () => {
  it('leave the mages at their house and stand the clerics two cells and a half behind the nearest infantry\'s post, on the castle\'s side', () => {
    const s = game();
    for (const [spotId, variantId] of [['BI1', 'shieldbearers'], ['R1', 'goldmine'], ['T2', 'clerics'], ['T3', 'mages'], ['BA2', 'bowmen']]) tell(s, { type: 'build', spotId, variantId });
    const cmds = postSquads(s, WORLD);
    const of = (spotId: string) => cmds.find((c) => 'squads' in c && c.squads.includes(spotId))!;
    expect(of('T3')).toEqual({ type: 'squadHome', squads: ['T3'] });
    expect(of('BA2')).toEqual({ type: 'squadHome', squads: ['BA2'] });
    // The infantry goes out to the mine of its side; the clerics after it.
    const blades = of('BI1'), menders = of('T2');
    expect(blades.type).toBe('squadHold');
    expect(menders.type).toBe('squadHold');
    if (blades.type !== 'squadHold' || menders.type !== 'squadHold') return;
    const castle = centreOf(WORLD.land.castle);
    expect(dist(menders, blades)).toBeGreaterThan(1.5);
    expect(dist(menders, blades)).toBeLessThanOrEqual(CONTENT.units.cleric.attack.heal!.range);
    expect(dist(menders, castle)).toBeLessThan(dist(blades, castle));
    // Those who mend are told last: after everybody whose post theirs depends on.
    expect(cmds.at(-1)).toBe(menders);
    for (const c of cmds) tell(s, c);
  });

  it('stand the clerics behind the infantry that stays at home, and leave them at their house when there is no infantry', () => {
    const s = game();
    for (const [spotId, variantId] of [['BI1', 'shieldbearers'], ['T2', 'clerics']]) tell(s, { type: 'build', spotId, variantId });
    // No farm to guard: the infantry stays behind its wall.
    const cmds = postSquads(s, WORLD);
    expect(cmds[0]).toEqual({ type: 'squadHome', squads: ['BI1'] });
    expect(cmds[1].type).toBe('squadHold');
    if (cmds[1].type === 'squadHold') expect(dist(cmds[1], defaultPost(s, WORLD, 'BI1'))).toBeLessThanOrEqual(4);
    const alone = game();
    tell(alone, { type: 'build', spotId: 'T2', variantId: 'clerics' });
    expect(postSquads(alone, WORLD)).toEqual([{ type: 'squadHome', squads: ['T2'] }]);
  });

  it('are as they were for a hand of a family: the same draws, the houses apart', () => {
    const cmdsOf = (withHouse: boolean): Command[] => {
      const s = game();
      for (const [spotId, variantId] of [['BI1', 'spearmen'], ['BI2', 'spearmen'], ['R1', 'goldmine'], ['R2', 'goldmine'], ['BA1', 'bowmen']]) tell(s, { type: 'build', spotId, variantId });
      if (withHouse) tell(s, { type: 'build', spotId: 'T3', variantId: 'mages' });
      const hand = newHand('reckless', 5, true);
      return [0, 1, 2].flatMap(() => postSquads(s, WORLD, hand));
    };
    const house = (c: Command): boolean => 'squads' in c && c.squads.includes('T3');
    expect(cmdsOf(true).filter((c) => !house(c))).toEqual(cmdsOf(false));
  });
});

describe('a battle of a bot under the order', () => {
  it('is played on both lands without a refused command or a hung night: houses and no towers, chains and fireballs, sheep, mending', () => {
    for (const land of ['greenford', 'stonepass']) {
      const world = createWorld(CONTENT, land);
      const built = new Set<string>();
      const seen = { healed: 0, sheeped: 0, restored: 0, chained: 0, fireballs: 0 };
      const game = playGame(world, strategyOf('sensible+order'), 2, {
        ...LIMITS, loadout: ORDER,
        watch: (s) => {
          for (const b of Object.values(s.buildings)) if (b.variantId) built.add(b.variantId);
          // Read, not drained: the play's own watcher drains them after us.
          for (const e of s.events) {
            if (e.type === 'unitHealed') seen.healed += e.amount;
            else if (e.type === 'unitSheeped') seen.sheeped += 1;
            else if (e.type === 'unitRestored') seen.restored += 1;
            else if (e.type === 'unitChained' && e.hitIds.length > 1) seen.chained += 1;
            else if (e.type === 'unitShot' && e.look === 'fireball') seen.fireballs += 1;
          }
        },
      });
      expect([land, game.refused]).toEqual([land, []]);
      expect(game.nights.filter((n) => n.result === 'hung'), land).toEqual([]);
      expect(game.nights.length, land).toBeGreaterThan(3);
      expect(built.has('mages') && built.has('clerics'), `${land}: ${[...built].join()}`).toBe(true);
      for (const tower of ['arrowtower', 'catapult', 'tartower']) expect(built.has(tower), `${land}: ${tower}`).toBe(false);
      expect(seen.healed, land).toBeGreaterThan(0);
      expect(seen.sheeped, land).toBeGreaterThan(0);
      expect(seen.restored, land).toBeLessThanOrEqual(seen.sheeped);
      expect(seen.chained, land).toBeGreaterThan(0);
      expect(seen.fireballs, land).toBeGreaterThan(0);
    }
  }, 240_000);

  it('is read back with the mages\' damage and kills and the clerics\' mending under their squads, and the sheep counted', () => {
    const META: RecordOptions['meta'] = {
      battleId: '0123456789abcdef0123456789abcdef', clientId: 'fedcba9876543210fedcba9876543210', nick: 'бот', commit: 'test000', content: contentPrint(CONTENT),
      difficulty: 'normal', startedAt: '2026-10-06T10:00:00.000Z', device: { w: 1280, h: 720, touch: false },
    };
    // The fifth seed: with the mages in the yard, facing the armoured of the north pass, sheep are few
    // (one to three a battle), and on five seeds of the first eight the only one of the battle falls in
    // the step it is turned in. On the fifth there are three, a second of sheep between them.
    const recorded = recordGame(WORLD, strategyOf('sensible+order'), 5, { meta: META, loadout: ORDER, limits: LIMITS });
    const r = readBattle(JSON.parse(JSON.stringify(recorded.envelopes)) as ReplayEnvelope[], CONTENT, contentPrint);
    expect(r.segments.every((s) => s.ok)).toBe(true);
    const houses = (variantId: string): string[] => [...new Set(r.days.flatMap((d) => d.squads.filter((q) => q.variantId === variantId).map((q) => `squad:${q.spotId}`)))];
    const mages = houses('mages'), clerics = houses('clerics');
    expect(mages.length).toBeGreaterThan(0);
    expect(clerics.length).toBeGreaterThan(0);
    const sum = (pick: (n: (typeof r.nights)[number]) => Record<string, number>, who: string[]): number =>
      r.nights.reduce((a, n) => a + who.reduce((b, k) => b + (pick(n)[k] ?? 0), 0), 0);
    expect(sum((n) => n.damage, mages)).toBeGreaterThan(0);
    expect(sum((n) => n.kills, mages)).toBeGreaterThan(0);
    expect(sum((n) => n.healed, clerics)).toBeGreaterThan(0);
    // Nobody but those who mend gives health back, and they hurt nobody.
    expect(r.nights.flatMap((n) => Object.keys(n.healed)).every((k) => clerics.includes(k))).toBe(true);
    expect(sum((n) => n.damage, clerics)).toBe(0);
    const sheeped = r.nights.reduce((a, n) => a + n.sheeped, 0), sheepSec = r.nights.reduce((a, n) => a + n.sheepSec, 0);
    expect(sheeped).toBeGreaterThan(0);
    expect(sheepSec).toBeGreaterThan(0);
    expect(sheepSec).toBeLessThanOrEqual(sheeped * CONTENT.units.mage.attack.sheep!.sec + 1e-9);
    const text = battleMarkdown(r, null, STR);
    expect(text).toMatch(/Вылечено: Клирики \[T\d\]/);
    expect(text).toMatch(/Враги в овцах: \d+ раз/);
    expect(text).toMatch(/Маги \[T\d\]/);
  }, 240_000);
});
