import { describe, expect, it } from 'vitest';
import { artOrder, artTier, BATTLE_TIER, type SpriteEntry } from '../../src/view/art';

const entry = (key: string, strip = false): SpriteEntry => ({
  key, file: `sprites/${key}.png`, w: 10, h: 10, anchorX: 0.5, anchorY: 1,
  strip: strip ? { frames: 4, frameW: 10, fps: 8 } : null, hitFrame: null, releaseFrame: null,
} as SpriteEntry);

describe('the order the pictures are sent for', () => {
  const early = new Set(['king', 'marauder']);

  it('the castle of the title first; then what a battle cannot begin without; the sheets of the first nights; the signs; the other sheets', () => {
    expect(artTier(entry('building.castle.3'), early)).toBe(0);
    expect(artTier(entry('building.castle'), early)).toBe(0);
    expect(artTier(entry('building.mill.1'), early)).toBe(1);
    expect(artTier(entry('unit.chief'), early)).toBe(1);
    expect(artTier(entry('mark.poison'), early)).toBe(1);
    expect(artTier(entry('fx.lightning', true), early)).toBe(1);
    expect(artTier(entry('unit.king.walk', true), early)).toBe(2);
    expect(artTier(entry('unit.marauder.strike', true), early)).toBe(2);
    expect(artTier(entry('perk.banner'), early)).toBe(3);
    expect(artTier(entry('mutation.horde'), early)).toBe(3);
    expect(artTier(entry('group.army'), early)).toBe(3);
    expect(artTier(entry('unit.chief.walk', true), early)).toBe(4);
    expect(BATTLE_TIER).toBe(1);
  });

  it('within a tier the list keeps its own order, and nothing is lost', () => {
    const list = [entry('unit.chief.walk', true), entry('perk.banner'), entry('building.mill.1'), entry('unit.king.walk', true), entry('building.castle.1'), entry('unit.king')];
    const order = artOrder(list, early);
    expect(order.map((o) => o.entry.key)).toEqual(['building.castle.1', 'building.mill.1', 'unit.king', 'unit.king.walk', 'perk.banner', 'unit.chief.walk']);
    expect(order.map((o) => o.tier)).toEqual([0, 1, 1, 2, 3, 4]);
  });
});
