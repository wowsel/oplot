/**
 * The night task of version 2. A lane is walked by a pack that is wider than one enemy: each keeps its
 * place across the lane. On «Каменный перевал» the east road runs along the edge of its pass, and with
 * the pass's wall not built — or fallen — every enemy whose place lay to the left of the road by more
 * than half a cell walked into the rock under the pass and stood there for the rest of the night: the
 * night did not end until somebody went and killed it. Found by the careless hand (RUN=fuzz), which
 * does not build the walls the bots always build.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { allowedVariants, applyCommand, createGame, createWorld, distToRect, footprintOf, isBlocked, laneFor, leftAt, pointAt, spawnEnemy, step } from '../../src/sim';

const ENEMIES = Object.values(CONTENT.units).filter((u) => u.side === 'enemy').map((u) => u.id);
const SCATTER = CONTENT.combat.laneScatter;
const PLACES = [-1, -0.8, -0.6, -0.3, 0, 0.3, 0.6, 0.8, 1].map((k) => k * SCATTER);
/**
 * Seconds an enemy is given to walk a lane: no less than `least` — what the first two lands were
 * written with — and for a road longer than theirs, the time its speed takes and a third more.
 */
const budget = (length: number, kind: string, least: number): number => Math.max(least, (length / CONTENT.units[kind].speed) * 1.3 + (least - 45));
/** One that no tower brings down on the way: eight towers along a road kill a hound between two steps. */
const hardy = (u: { hp: number; maxHp: number }): void => { u.maxHp = 1e9; u.hp = 1e9; };

describe('a lane of a land with nothing built on it', () => {
  it('has the enemies to walk it and the places across it to stand on', () => {
    expect(ENEMIES.length).toBeGreaterThanOrEqual(5);
    expect(SCATTER).toBeGreaterThan(0.5);
  });

  for (const land of Object.keys(CONTENT.lands)) {
    const world = createWorld(CONTENT, land);
    for (const lane of world.land.lanes) {
      it(`${land}, ${lane.gateId}: an enemy alone gets to the castle from every place across the lane`, () => {
        const castle = footprintOf(world, 'castle')!;
        const stuck: string[] = [];
        for (const kind of ENEMIES) {
          for (const offset of PLACES) {
            const state = createGame(world, { seed: 1 });
            expect(applyCommand(state, world, { type: 'startNight' }).ok).toBe(true);
            state.spawns.length = 0;
            const u = spawnEnemy(state, world, kind, lane.gateId, offset);
            hardy(u);
            // One that flies has a way of its own where the lane names one.
            const length = laneFor(world, lane.gateId, kind)!.track.length;
            let there = false;
            // A minute on the first two lands: the slowest of them walks the longest lane in half of that. The king must not kill it on the way.
            for (let t = 0; t < budget(length, kind, 60) * 30 && !there && state.phase === 'night'; t += 1) {
              step(state, world);
              u.hp = u.maxHp;
              // A road that doubles back passes the castle before it comes to it.
              there = distToRect(u, castle) < 2.5 && (!world.land.march || u.enemy!.progress >= length - 4);
            }
            if (!there) stuck.push(`${kind} at ${offset.toFixed(2)}: stands at ${u.x.toFixed(1)}, ${u.y.toFixed(1)}`);
          }
        }
        expect(stuck).toEqual([]);
      }, 120_000);
    }
  }

  // The same hand found the second way to stand for ever: a tower beside the road (T4 of the stone pass,
  // right under the east road) stands in the place of every third enemy of a pack. Raiders and rams break
  // it; a hound has no wish to bite a tower, and with the wall of the pass down it walked into the tower
  // and stood there. Now an enemy stuck on its lane after nothing gives its place up and goes by the middle.
  for (const land of Object.keys(CONTENT.lands)) {
    const world = createWorld(CONTENT, land);
    it(`${land}: with every tower built and no wall, a hound alone gets to the castle from every place across every lane`, () => {
      const castle = footprintOf(world, 'castle')!;
      const stuck: string[] = [];
      for (const variant of allowedVariants(createGame(world, { seed: 1 }), world, 'tower')) {
        for (const lane of world.land.lanes) {
          for (const offset of PLACES) {
            const state = createGame(world, { seed: 1 });
            state.gold = 10_000;
            for (const spot of world.land.spots) if (spot.kind === 'tower') expect(applyCommand(state, world, { type: 'build', spotId: spot.id, variantId: variant.id }).ok).toBe(true);
            expect(applyCommand(state, world, { type: 'startNight' }).ok).toBe(true);
            state.spawns.length = 0;
            const u = spawnEnemy(state, world, 'hound', lane.gateId, offset);
            hardy(u);
            const length = world.lanes.get(lane.gateId)!.track.length;
            let there = false;
            // A minute and a half: the walk, and the five seconds it stands before it gives its place up.
            for (let t = 0; t < budget(length, 'hound', 90) * 30 && !there && state.phase === 'night'; t += 1) {
              step(state, world);
              u.hp = u.maxHp;
              there = distToRect(u, castle) < 2.5 && (!world.land.march || u.enemy!.progress >= length - 4);
            }
            if (!there) stuck.push(`${variant.id}, ${lane.gateId} at ${offset.toFixed(2)}: stands at ${u.x.toFixed(1)}, ${u.y.toFixed(1)}`);
          }
        }
      }
      expect(stuck).toEqual([]);
    }, 240_000);
  }

  it('on the stone pass does have places that lie in the rock: the east road runs by the edge of its pass', () => {
    // What the test above is about; if the land is redrawn so that there are none, this one says so.
    const world = createWorld(CONTENT, 'stonepass');
    const east = world.lanes.get('east')!;
    const inRock = (offset: number): boolean => {
      for (let d = 0; d <= east.track.length; d += 0.25) {
        const mid = pointAt(east.track, d), left = leftAt(east.track, d);
        if (isBlocked(world.grid, Math.floor(mid.x + left.x * offset), Math.floor(mid.y + left.y * offset))) return true;
      }
      return false;
    };
    expect(inRock(0)).toBe(false);
    expect(inRock(-SCATTER)).toBe(false);
    expect(inRock(SCATTER)).toBe(true);
  });
});
