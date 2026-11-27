/**
 * The rows of the holding (plan 32): infantry posted in the road under the towers of a land of the
 * march. `holdPosts` says where; the rows are what the land is measured with.
 */
import { describe, expect, it } from 'vitest';
import { HOLD_ROWS, LIMITS, SHIELDWALL, TOWERS_MIX_HOLD, TOWERS_TAR_HOLD, holdPosts, playGame, strategyOf } from '../../src/balance';
import { CONTENT } from '../../src/content';
import { createWorld, distToRect, footprintOf, type GameState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'serpentine');
/** The distance from a point to the nearest road of the land. */
function offRoad(p: { x: number; y: number }): number {
  let best = Infinity;
  for (const lane of WORLD.land.lanes) {
    for (let i = 0; i + 1 < lane.points.length; i += 1) {
      const a = lane.points[i], b = lane.points[i + 1];
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
      best = Math.min(best, Math.hypot(p.x - (a.x + (b.x - a.x) * k), p.y - (a.y + (b.y - a.y) * k)));
    }
  }
  return best;
}
/** Plays the row and gives the state as it was at each nightfall. */
function nightfalls(id: string, nights: number, perks: string[] = []): { states: GameState[]; refused: string[]; held: number } {
  const states: GameState[] = [];
  let day = 0, held = 0;
  const seen = new Set<number>();
  const g = playGame(WORLD, strategyOf(id), 1, {
    ...LIMITS, nights, loadout: { perks, mutations: [] },
    watch: (state) => {
      if (state.phase !== 'night') return;
      if (state.day !== day) { day = state.day; states.push(structuredClone(state)); seen.clear(); }
      for (const u of state.units) if (u.enemy?.pinnedBy !== undefined && !seen.has(u.id)) { seen.add(u.id); held += 1; }
    },
  });
  return { states, refused: g.refused, held };
}

describe('the rows of the holding', () => {
  it('are rows by their names', () => {
    expect(HOLD_ROWS.map((s) => s.id)).toEqual(['towers-mix-hold', 'towers-tar-hold', 'shieldwall']);
    for (const row of HOLD_ROWS) expect(strategyOf(row.id)).toBe(row);
    expect([TOWERS_MIX_HOLD, TOWERS_TAR_HOLD, SHIELDWALL].every((s) => s.postsAt !== undefined)).toBe(true);
  });

  it('towers by their places with infantry: a barracks on each spot that takes one, every squad in the road under a standing tower, and enemies held', () => {
    // The squads come after the nine towers and their second level: with the loadout the rows are measured with, both stand by the last nightfall.
    const { states, refused, held } = nightfalls('towers-mix-hold', 10, ['banner', 'unbreakable', 'loan', 'masons']);
    expect(refused).toEqual([]);
    const last = states.at(-1)!;
    expect([last.buildings.BI1?.variantId, last.buildings.BA1?.variantId]).toEqual(['shieldbearers', 'spearmen']);
    expect(last.buildings.BA1.kind).toBe('infantry');
    for (const state of states) {
      const posts = holdPosts(state, WORLD);
      expect(Object.keys(posts).sort()).toEqual(Object.keys(state.squads).sort());
      const towers = Object.values(state.buildings).filter((b) => b.kind === 'tower');
      for (const [spotId, at] of Object.entries(posts)) {
        expect(state.squads[spotId]).toMatchObject({ mode: 'hold' });
        expect(Math.hypot(state.squads[spotId].post.x - at.x, state.squads[spotId].post.y - at.y), `day ${state.day} ${spotId}`).toBeLessThan(0.01);
        expect(offRoad(at), `day ${state.day} ${spotId}`).toBeLessThan(0.01);
        // Within the longest reach a tower has here (a catapult's), of one that stands.
        expect(Math.min(...towers.map((b) => distToRect(at, footprintOf(WORLD, b.spotId)!))), `day ${state.day} ${spotId}`).toBeLessThanOrEqual(7);
      }
    }
    const posts = Object.values(holdPosts(last, WORLD));
    expect(Math.hypot(posts[0].x - posts[1].x, posts[0].y - posts[1].y)).toBeGreaterThanOrEqual(2);
    expect(held).toBeGreaterThan(0);
  }, 240_000);

  it('the wall of shields: one tar tower, shieldbearers on both spots, nothing else that fights', () => {
    const { states, refused } = nightfalls('shieldwall', 4);
    expect(refused).toEqual([]);
    const b = Object.values(states.at(-1)!.buildings);
    expect(b.filter((x) => x.kind === 'tower').map((x) => x.variantId)).toEqual(['tartower']);
    expect(b.filter((x) => x.kind === 'infantry').map((x) => x.variantId)).toEqual(['shieldbearers', 'shieldbearers']);
    expect(b.filter((x) => x.kind === 'archers')).toEqual([]);
  }, 240_000);
});
