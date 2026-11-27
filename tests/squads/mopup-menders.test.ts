/**
 * From the fuzz (Stonepass, seed 129, the order with the reserve, the fragile king; the seventh night
 * lasted 603 s): the night's last marauder struck a cleric whom the other cleric mended faster than it
 * hurt; the clerics fight nobody, the king was down till morning, the bowmen held a post a step out of
 * range, and the mop-up watched only those who strike a building. It watches whoever strikes.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step, type Command, type Content, type GameState } from '../../src/sim';

const NO_KING: Content = { ...CONTENT, king: null };
const WORLD = createWorld(NO_KING, 'greenford');

function night(): GameState {
  const s = createGame(WORLD, { seed: 5, loadout: { perks: ['order'], mutations: [] } });
  s.gold = 999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
  tell({ type: 'build', spotId: 'T3', variantId: 'clerics' });
  tell({ type: 'build', spotId: 'BA1', variantId: 'bowmen' });
  // The clerics out on the west road, by themselves; the bowmen at home in the yard, out of sight of them.
  tell({ type: 'squadHold', squads: ['T3'], x: 6.5, y: 9.5 });
  tell({ type: 'startNight' });
  s.spawns = [];
  s.events = [];
  for (const [i, u] of soldiersOf(s, 'T3').entries()) { u.x = 6.2 + i * 0.6; u.y = 9.5; }
  return s;
}
const out = (s: GameState): string[] => Object.entries(s.squads).filter(([, q]) => q.sortie !== undefined).map(([id]) => id);

describe('the mop-up and those who mend', () => {
  it('sends a squad after the night\'s last enemy when it strikes people who do not strike back', () => {
    const s = night();
    const e = spawnEnemy(s, WORLD, 'marauder', 'west');
    let struck = 0, sentAt = -1;
    for (let i = 0; i < 90 * 30 && s.phase === 'night'; i += 1) {
      step(s, WORLD);
      for (const x of drainEvents(s)) if (x.type === 'unitStruck' && x.unitId === e.id) struck += 1;
      if (sentAt < 0 && out(s).length > 0) { sentAt = i / 30; expect(out(s)).toEqual(['BA1']); expect(s.squads.BA1.sortie!.unit).toBe(e.id); }
    }
    // It did strike the clerics, the bowmen were sent, and the night is over.
    expect(struck).toBeGreaterThan(3);
    expect(sentAt).toBeGreaterThan(6);
    expect(s.phase).not.toBe('night');
  });
});
