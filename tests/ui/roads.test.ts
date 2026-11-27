import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, type GameState } from '../../src/sim';
import { newRoads } from '../../src/ui/hud/roads';

/** The first night (as a day, from 2) on which a gate comes that came on no night before; null where every night uses the first night's gates. */
const opening = (landId: string): { day: number; gates: string[] } | null => {
  const nights = CONTENT.lands[landId].nights;
  const seen = new Set(nights[0].map((w) => w.gateId));
  for (let d = 2; d <= nights.length; d += 1) {
    const fresh = [...new Set(nights[d - 1].map((w) => w.gateId))].filter((id) => !seen.has(id));
    if (fresh.length > 0) return { day: d, gates: fresh };
    for (const w of nights[d - 1]) seen.add(w.gateId);
  }
  return null;
};

describe('a road that opens tonight', () => {
  const lands = Object.keys(CONTENT.lands).filter((id) => opening(id) !== null);

  it('the game has a land that opens a road after its first night', () => {
    expect(lands.length).toBeGreaterThan(0);
  });

  for (const landId of lands) {
    const world = createWorld(CONTENT, landId);
    const at = (day: number): GameState => { const s = createGame(world, { seed: 3 }); s.day = day; s.gold = 5000; return s; };
    const open = opening(landId)!;

    it(`${landId}: is told on the day of that night, and on no day before or after`, () => {
      expect(newRoads(at(1), world)).toEqual([]);
      for (let d = 2; d < open.day; d += 1) expect(newRoads(at(d), world)).toEqual([]);
      expect(newRoads(at(open.day), world).map((r) => r.gateId).sort()).toEqual([...open.gates].sort());
      // The day after, the road is known — unless that night opens yet another.
      const after = newRoads(at(open.day + 1), world).map((r) => r.gateId);
      for (const id of open.gates) expect(after).not.toContain(id);
    });

    it(`${landId}: with nothing built nothing reaches it; a tower by it does, and one far from it does not`, () => {
      const bare = at(open.day);
      expect(newRoads(bare, world).every((r) => r.reached === false)).toBe(true);
      const variant = CONTENT.buildings.tower.variants.find((v) => !v.locked && v.attack)!.id;
      const reach = world.land.spots.filter((sp) => sp.kind === 'tower').map((sp) => {
        const s = at(open.day);
        expect(applyCommand(s, world, { type: 'build', spotId: sp.id, variantId: variant })).toEqual({ ok: true });
        return newRoads(s, world).find((r) => r.gateId === open.gates[0])!.reached;
      });
      expect(reach).toContain(true);
      expect(reach).toContain(false);
    });
  }
});
