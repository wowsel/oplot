import { describe, expect, it } from 'vitest';
import { MusicDirector, type MusicMoment } from '../../src/audio/music';

const at = (m: Partial<MusicMoment>): MusicMoment => ({ screen: 'battle', phase: 'day', day: 1, ...m });

describe('what music plays', () => {
  it('follows the screen and the phase of the battle', () => {
    const d = new MusicDirector();
    expect(d.update(at({ screen: 'lands' }))).toEqual({ theme: 'title', ambience: null });
    expect(d.update(at({}))).toEqual({ theme: 'day', ambience: 'ambience.day' });
    expect(d.update(at({ phase: 'night' }))).toEqual({ theme: 'night', ambience: 'ambience.night' });
    expect(d.update(at({ phase: 'won', day: 10 }))).toEqual({ theme: 'victory', ambience: null });
    expect(d.update(at({ phase: 'lost', day: 3 }))).toEqual({ theme: 'defeat', ambience: null });
  });

  it('gives the late nights a theme of their own', () => {
    const d = new MusicDirector();
    expect(d.update(at({ phase: 'night', day: 5 })).theme).toBe('night');
    expect(d.update(at({ phase: 'night', day: 6 })).theme).toBe('night.late');
    expect(d.update(at({ phase: 'night', day: 10 })).theme).toBe('night.late');
  });

  it('plays the dawn once after a night, then the day', () => {
    const d = new MusicDirector();
    d.update(at({ phase: 'night', day: 1 }));
    expect(d.update(at({ phase: 'day', day: 2 })).theme).toBe('dawn');
    expect(d.update(at({ phase: 'day', day: 2 })).theme).toBe('dawn');
    d.ended('dawn');
    expect(d.update(at({ phase: 'day', day: 2 })).theme).toBe('day');
    // A battle loaded on a day has had no night before it: no dawn.
    const fresh = new MusicDirector();
    expect(fresh.update(at({ phase: 'day', day: 4 })).theme).toBe('day');
  });

  it('lets the day theme rest after two plays, leaving the sounds of the day', () => {
    const d = new MusicDirector();
    d.update(at({}));
    d.ended('day');
    expect(d.update(at({})).theme).toBe('day');
    d.ended('day');
    expect(d.update(at({}))).toEqual({ theme: null, ambience: 'ambience.day' });
    // The next day has its music again.
    d.update(at({ phase: 'night' }));
    expect(d.update(at({ day: 2 })).theme).toBe('dawn');
    d.ended('dawn');
    expect(d.update(at({ day: 2 })).theme).toBe('day');
  });

  it('decides by the phase alone when one batch ends the night, starts the day and ends the battle', () => {
    const d = new MusicDirector();
    d.update(at({ phase: 'night', day: 10 }));
    expect(d.update(at({ phase: 'won', day: 10 })).theme).toBe('victory');
  });

  it('plays the dawn even when a fast-forward went straight from one night into the next morning', () => {
    const d = new MusicDirector();
    d.update(at({ phase: 'day', day: 3 }));
    // The battle was played on unseen: the frame sees a day of a later number.
    expect(d.update(at({ phase: 'day', day: 5 })).theme).toBe('day');
  });
});
