import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { decide, dist, frameOf, pointAt, separate, spawnEnemy, type UnitState } from '../../src/sim';
import { WORLD, battle, build, nightWith, order, run } from './helpers';

/** An enemy standing on the west lane, `progress` cells from the gate and `off` cells south of its middle. */
function foe(s: ReturnType<typeof battle>, kind: string, progress: number, off = 0): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  const at = pointAt(WORLD.lanes.get('west')!.track, progress);
  u.x = at.x;
  u.y = at.y + off;
  u.enemy!.progress = progress;
  return u;
}

function night(): ReturnType<typeof battle> {
  const s = battle();
  order(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}

describe('holding the ground', () => {
  it('pushes two who walk apart by half of the overlap each', () => {
    const s = night();
    const a = foe(s, 'marauder', 3), b = foe(s, 'marauder', 3.4);
    separate(s, WORLD, frameOf(s, WORLD));
    // Two circles of radius 0.3, 0.4 apart (the lane begins at x = 0.5): 0.2 of overlap.
    expect(a.x).toBeCloseTo(3.4, 6);
    expect(b.x).toBeCloseTo(4.0, 6);
  });

  it('leaves the one who strikes where he stands: the one who walks gives way the whole overlap', () => {
    const s = night();
    const a = foe(s, 'marauder', 3), b = foe(s, 'marauder', 3.4);
    b.attacking = true;
    separate(s, WORLD, frameOf(s, WORLD));
    expect(b.x).toBeCloseTo(3.9, 6);
    expect(a.x).toBeCloseTo(3.3, 6);
    // And the other way round.
    const c = foe(s, 'marauder', 8), d = foe(s, 'marauder', 8.4);
    c.attacking = true;
    separate(s, WORLD, frameOf(s, WORLD));
    expect(c.x).toBeCloseTo(8.5, 6);
    expect(d.x).toBeCloseTo(9.1, 6);
  });

  it('pushes two who both strike apart as before: nobody stands inside another', () => {
    const s = night();
    const a = foe(s, 'marauder', 3), b = foe(s, 'marauder', 3.4);
    a.attacking = true;
    b.attacking = true;
    separate(s, WORLD, frameOf(s, WORLD));
    expect(a.x).toBeCloseTo(3.4, 6);
    expect(b.x).toBeCloseTo(4.0, 6);
  });

  it('keeps the rear ranks of a pack behind those who break the wall: nobody is rescued as stuck', () => {
    const s = battle();
    build(s, 'W1:wall');
    nightWith(s, [['west', 'armored', 9]]);
    // Long enough for the rear to have stood behind the front for much more than `stuckSec`.
    const events = run(s, 40);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
    expect(s.units.filter((u) => u.attacking).length).toBeGreaterThan(0);
  });

  it('does not count as stuck one who waits behind comrades fighting a person, whatever his own goal', () => {
    const s = night();
    // Two in front strike (at whatever); one behind them walks its lane and cannot get by.
    const front = [foe(s, 'armored', 5, -0.35), foe(s, 'armored', 5, 0.35)];
    const rear = foe(s, 'marauder', 4.3);
    const m = rear.enemy!;
    const frame = frameOf(s, WORLD);
    /** He decides and does not get on: held in place, as by a fight ahead. */
    const stand = (u: UnitState, striking: boolean, seconds: number): void => {
      for (const f of front) f.attacking = striking;
      for (let i = 0; i < seconds * 30; i += 1) decide(s, WORLD, frame, [], u);
    };
    stand(rear, true, 8);
    expect(m.stuckTicks).toBe(0);
    expect(m.stuckRetried).toBe(false);
    // Nobody strikes any more, and he still does not get on: now he is stuck, and is sent back to choose again.
    stand(rear, false, 6);
    expect(m.stuckRetried).toBe(true);
    // Comrades who strike further away than the depth of a crowd do not excuse one either.
    const far = foe(s, 'marauder', 0);
    expect(dist(far, front[0])).toBeGreaterThan(CONTENT.combat.crowdDepth);
    stand(far, true, 6);
    expect(far.enemy!.stuckRetried).toBe(true);
  });
});
