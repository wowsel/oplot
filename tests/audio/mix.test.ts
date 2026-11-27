import { describe, expect, it } from 'vitest';
import { MIX, mixOf } from '../../src/audio/mix';

const FREQUENT = ['arrow.loose', 'arrow.hit', 'bolt.loose', 'blade.swing', 'blade.hit', 'bite', 'club.hit', 'building.hit', 'wall.hit', 'enemy.die'];
const RARE = ['night.horn', 'dawn.bell', 'building.fall', 'king.fall'];
const UI_KEYS = ['ui.click', 'ui.deny', 'ui.open', 'squad.order'];

describe('the mix', () => {
  it('keeps what is heard many times a second well under what tells the player something happened', () => {
    const loudestFrequent = Math.max(...FREQUENT.map(mixOf));
    for (const k of RARE) expect(mixOf(k) / loudestFrequent, k).toBeGreaterThanOrEqual(2.5);
  });

  it('never lets the interface be louder than a blow', () => {
    const blows = Math.min(mixOf('blade.hit'), mixOf('club.hit'), mixOf('bite'));
    for (const k of UI_KEYS) expect(mixOf(k), k).toBeLessThanOrEqual(blows);
  });

  it('plays a sound it has no word on as levelled, and none louder than a little over it', () => {
    expect(mixOf('something.new')).toBe(1);
    for (const v of Object.values(MIX)) expect(v).toBeLessThanOrEqual(1.25);
  });
});
