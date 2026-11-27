import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import { fromSave, toSave } from '../../src/sim';
import { WORLD, at, battle, build, order, put, run, squad } from '../squads/helpers';

function ordered() {
  const s = battle();
  build(s, ['BI2:shieldbearers', 'BI1:spearmen', 'BA2:bowmen', 'T1:arrowtower'], 2);
  order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
  order(s, { type: 'squadFollow', squads: ['BA2'] });
  run(s, 8);
  return s;
}
const stored = (s = ordered()) => JSON.parse(JSON.stringify(toSave(s, WORLD))) as Record<string, any>;

describe('a save', () => {
  it('is of version 2 and keeps the post and the mode of every squad, in the order of the land', () => {
    const save = stored();
    expect(save.version).toBe(2);
    expect(save.squads).toEqual([
      { spotId: 'BA2', mode: 'follow', x: 13, y: 10.8 },
      { spotId: 'BI1', mode: 'hold', x: 9.5, y: 9.5 },
      { spotId: 'BI2', mode: 'hold', x: 19.5, y: 6.5 },
    ]);
  });

  it('brings every squad back to the post it had, in full number', () => {
    const live = ordered();
    const loaded = fromSave(stored(live), CONTENT)!;
    expect(loaded.squads).toEqual(live.squads);
    expect(squad(loaded, 'BI1').map(at)).toEqual(squad(live, 'BI1').map(at));
    expect(squad(loaded, 'BA2').map(at)).toEqual(squad(live, 'BA2').map(at));
    expect(squad(loaded, 'BI2')).toHaveLength(4);
  });

  it('plays on like the battle it was taken from', () => {
    const live = ordered();
    const loaded = fromSave(stored(live), CONTENT)!;
    for (const s of [live, loaded]) {
      // What a save does not keep: where the king stood, the step counter, the events.
      put(s, 13, 9.5);
      s.tick = 0;
      s.events = [];
      order(s, { type: 'squadHold', squads: ['BA2', 'BI2'], x: 16.5, y: 9.5 });
      order(s, { type: 'startNight' });
      run(s, 40);
      s.events = [];
    }
    expect(loaded).toEqual(live);
  });

  it('puts the post of a squad that follows the king where the king is, whatever the save says of it', () => {
    const save = stored();
    save.squads[0] = { spotId: 'BA2', mode: 'follow', x: 3.5, y: 3.5 };
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BA2).toEqual({ post: { x: 13, y: 10.8 }, mode: 'follow' });
    expect(at(squad(loaded, 'BA2')[0])).toEqual([12.65, 10.45]);
  });

  it('gives a barracks that was saved without a squad its post by the barracks', () => {
    const save = stored();
    save.squads = save.squads.filter((q: any) => q.spotId !== 'BI1');
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
  });

  it('moves a post where nobody can stand to the nearest open cell instead of refusing the save', () => {
    const save = stored();
    save.squads[1] = { spotId: 'BI1', mode: 'hold', x: 15.5, y: 5.5 };   // the tower T1 stands there
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BI1.post).toEqual({ x: 15.5, y: 4.5 });
  });

  const broken: [string, (s: Record<string, any>) => void][] = [
    ['no list of squads', (s) => { delete s.squads; }],
    ['squads that are not a list', (s) => { s.squads = {}; }],
    ['a squad that is not an object', (s) => { s.squads[0] = 'BA2'; }],
    ['a squad of a tower', (s) => { s.squads[0].spotId = 'T1'; }],
    ['a squad of a barracks that is not built', (s) => { s.squads[0].spotId = 'BA1'; }],
    ['a squad of an unknown spot', (s) => { s.squads[0].spotId = 'constructor'; }],
    ['the same squad twice', (s) => { s.squads.push({ ...s.squads[0] }); }],
    ['an unknown mode', (s) => { s.squads[0].mode = 'charge'; }],
    ['a post that is not a number', (s) => { s.squads[0].x = '13'; }],
    ['a post that is not finite', (s) => { s.squads[0].y = null; }],
    ['a post outside the land', (s) => { s.squads[0].x = 26; }],
    ['a post below zero', (s) => { s.squads[0].y = -0.1; }],
    ['the old version', (s) => { s.version = 1; }],
  ];
  for (const [name, spoil] of broken) {
    it(`is refused with ${name}`, () => {
      const save = stored();
      spoil(save);
      expect(fromSave(save, CONTENT)).toBeNull();
    });
  }
});
