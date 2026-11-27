/** Plan 29: bowmen and arrow towers shoot the fast before the rest — the hounds, which go for the farms — and crossbowmen do not. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, drainEvents, soldiersOf, startNight, step, type Command, type Content, type GameEvent, type GameState } from '../../src/sim';

/** The game as it was: nobody who shoots prefers anybody. */
const PLAIN: Content = {
  ...CONTENT,
  units: { ...CONTENT.units, bowman: { ...CONTENT.units.bowman, attack: { ...CONTENT.units.bowman.attack, prefer: undefined } } },
  buildings: { ...CONTENT.buildings, tower: { ...CONTENT.buildings.tower, variants: CONTENT.buildings.tower.variants.map((v) => (v.attack ? { ...v, attack: { ...v.attack, prefer: undefined } } : v)) } },
};

/** A mixed pack by the west road — armour and marauders ahead, three hounds behind them — past the mine R1 and what guards it. */
function pass(content: Content, guard: 'bowmen' | 'crossbowmen' | 'arrowtower'): { order: string[]; bites: number; firstTargets: string[] } {
  const world = createWorld(content, 'greenford');
  const s: GameState = createGame(world, { seed: 4 });
  s.gold = 9999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
  tell({ type: 'build', spotId: 'R1', variantId: 'goldmine' });
  if (guard === 'arrowtower') tell({ type: 'build', spotId: 'T3', variantId: 'arrowtower' });
  else {
    tell({ type: 'build', spotId: 'BA2', variantId: guard });
    tell({ type: 'squadHold', squads: ['BA2'], x: 6.5, y: 11.5 });
  }
  startNight(s, world);
  if (guard !== 'arrowtower') for (const [i, u] of soldiersOf(s, 'BA2').entries()) { u.x = 6.15 + (i % 2) * 0.7; u.y = 11.15 + Math.floor(i / 2) * 0.7; }
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 16; king.y = 14.5;
  s.spawns = [
    ...[0, 0.6, -0.6].map((offset) => ({ atTick: 1, gateId: 'west', enemy: 'armored', offset })),
    ...[0, 0.6, -0.6, 0.3].map((offset) => ({ atTick: 20, gateId: 'west', enemy: 'marauder', offset })),
    ...[0, 0.6, -0.6].map((offset) => ({ atTick: 75, gateId: 'west', enemy: 'hound', offset })),
  ];
  const kinds = new Map<number, string>();
  const order: string[] = [], firstTargets: string[] = [];
  let bites = 0;
  for (let i = 0; i < 40 * 30 && s.phase === 'night'; i += 1) {
    step(s, world);
    for (const u of s.units) kinds.set(u.id, u.kind);
    for (const e of drainEvents(s) as GameEvent[]) {
      if (e.type === 'unitDied' && e.unitId > 0) order.push(e.kind);
      if (e.type === 'unitAttacked' && e.spotId === 'R1' && kinds.get(e.unitId) === 'hound') bites += 1;
      if ((e.type === 'unitShot' || e.type === 'buildingShot') && s.tick > 75 + 60 && firstTargets.length < 12) firstTargets.push(kinds.get(e.targetId) ?? '?');
    }
  }
  return { order, bites, firstTargets };
}

describe('the fast first', () => {
  for (const guard of ['bowmen', 'arrowtower'] as const) {
    it(`${guard}: the hounds of a mixed pack fall before anybody else, and get fewer bites at the mine than they did`, () => {
      const now = pass(CONTENT, guard), was = pass(PLAIN, guard);
      expect(now.order.slice(0, 3), JSON.stringify(now)).toEqual(['hound', 'hound', 'hound']);
      expect(was.order.slice(0, 3)).not.toEqual(['hound', 'hound', 'hound']);
      expect(now.bites).toBeLessThan(was.bites);
    });
  }

  it('crossbowmen keep to their armour: the hounds running past do not draw them', () => {
    const now = pass(CONTENT, 'crossbowmen');
    expect(CONTENT.units.crossbowman.attack.prefer).toBeUndefined();
    expect(now.firstTargets.slice(0, 3).every((k) => k === 'armored'), JSON.stringify(now.firstTargets)).toBe(true);
  });

  it('is in the data of the bowmen, the arrow tower, the Citadel and the king\'s bow, and of nobody else who shoots', () => {
    const fast = [{ trait: 'fast' }];
    expect(CONTENT.units.bowman.attack.prefer).toEqual(fast);
    expect(CONTENT.buildings.tower.variants.find((v) => v.id === 'arrowtower')!.attack!.prefer).toEqual(fast);
    expect(CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!.attack!.prefer).toBeUndefined();
    expect(CONTENT.units.mage.attack.prefer).toBeUndefined();
    const bow = CONTENT.mods.royalBow.records!.find((r) => r.slot === 'king.weapon')!.value as { prefer?: unknown };
    expect(bow.prefer).toEqual(fast);
  });
});
