import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { applyCommand, createGame, createWorld, drainEvents, frameOf, kingOf, spawnEnemy, step, wallBetween, type GameEvent, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

function night(spots: string[]): GameState {
  const s = createGame(WORLD, { seed: 1 });
  s.gold = 999;
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    expect(applyCommand(s, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: true });
  }
  expect(applyCommand(s, WORLD, { type: 'startNight' })).toEqual({ ok: true });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}
function run(s: GameState, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < seconds * 30; i += 1) { step(s, WORLD); events.push(...drainEvents(s)); }
  return events;
}
function ram(s: GameState, x: number, y: number) {
  const u = spawnEnemy(s, WORLD, 'ram', 'west');
  u.x = x; u.y = y; u.speed = 0; u.cooldown = 100000;
  return u;
}

describe('a standing wall', () => {
  // The wall W1 stands on the cells (7, 6..8); the king's sword reaches 1.5 cells.
  it('lies between those on its two sides, and not between those who stand in it or on one side of it', () => {
    const s = night(['W1:wall']);
    const frame = frameOf(s, WORLD);
    expect(wallBetween(WORLD, frame, { x: 8.3, y: 7.5 }, { x: 6.7, y: 7.5 })).toBe(true);
    expect(wallBetween(WORLD, frame, { x: 8.3, y: 7.5 }, { x: 9.5, y: 7.5 })).toBe(false);
    expect(wallBetween(WORLD, frame, { x: 7.5, y: 7.5 }, { x: 6.7, y: 7.5 })).toBe(false);   // in the gateway
    expect(wallBetween(WORLD, frame, { x: 8.3, y: 7.5 }, { x: 6.7, y: 7.5 })).toBe(true);
    s.buildings.W1.hp = 0;
    expect(wallBetween(WORLD, frameOf(s, WORLD), { x: 8.3, y: 7.5 }, { x: 6.7, y: 7.5 })).toBe(false);
  });

  it('stops the king\'s sword: he does not strike an enemy across it, and strikes it from the gateway', () => {
    const s = night(['W1:wall']);
    const king = kingOf(s)!;
    king.x = 8.2; king.y = 7.5;
    const m = ram(s, 6.7, 7.5);                           // its edge is 1.05 cells from him, across the wall
    expect(run(s, 2).filter((e) => e.type === 'unitStruck' && e.unitId === king.id)).toEqual([]);
    expect(m.hp).toBe(m.maxHp);
    king.x = 7.5;                                         // in the gateway
    expect(run(s, 2).filter((e) => e.type === 'unitStruck' && e.unitId === king.id).length).toBeGreaterThan(0);
    expect(m.hp).toBeLessThan(m.maxHp);
  });

  it('stops a spear and not an arrow: spearmen walk into the gateway to strike, bowmen shoot over the wall', () => {
    const s = night(['W1:wall', 'BI1:spearmen', 'BA2:bowmen']);
    s.squads.BI1.post = { x: 8.5, y: 7.5 };
    s.squads.BA2.post = { x: 9.5, y: 6.5 };
    for (const u of s.units) {
      if (u.soldier?.squad === 'BI1') { u.x = 8.3; u.y = 7.5; }
      if (u.soldier?.squad === 'BA2') { u.x = 9.5; u.y = 6.5; }
    }
    const m = ram(s, 6.6, 7.5);
    m.maxHp = m.hp = 1e6;
    const first = run(s, 1 / 30);
    expect(first.filter((e) => e.type === 'unitStruck' && e.unitId < 0)).toEqual([]);          // no spear through the wall
    expect(first.some((e) => e.type === 'unitShot')).toBe(true);                               // arrows fly over it
    const later = run(s, 3);
    expect(later.some((e) => e.type === 'unitStruck' && e.unitId < 0)).toBe(true);
    const spearmen = s.units.filter((u) => u.soldier?.squad === 'BI1' && u.attacking);
    expect(spearmen.length).toBeGreaterThan(0);
    for (const u of spearmen) expect(u.x).toBeLessThan(8);                                      // they stand in the gateway
  });
});
