/** What a victory opens: the other lands, the mutations; and how a victory is written down and read. */
import { describe, expect, it } from 'vitest';
import { idleOn } from '../../src/app/loadout';
import { BEFORE_LADDER, GameStorage, META_KEY, RECORD_PROVES_WIN, parseMeta, recordKey, wonLandsOf, type StorageLike } from '../../src/app/storage';
import { firstLand, ladder, landOpen, lockedBy, lostAtMost, mutationsOpen, nextLand } from '../../src/app/unlocks';
import { CONTENT } from '../../src/content';

function memory(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}
const meta = (o: object): Record<string, string> => ({ [META_KEY]: JSON.stringify({ version: 2, records: {}, settings: {}, ...o }) });

describe('the lands a victory opens', () => {
  it('the lands are a ladder in the order of the game\'s data: the first is open, each next one waits for a victory on the one before it, and says so', () => {
    expect(firstLand(CONTENT)).toBe('greenford');
    // The order of the ladder is the order of the data: a land moved in it moves in the ladder.
    expect(ladder(CONTENT)).toEqual(['greenford', 'stonepass', 'serpentine']);
    expect(ladder(CONTENT).map((land) => lockedBy(CONTENT, [], land))).toEqual([null, 'greenford', 'stonepass']);
    expect(ladder(CONTENT).map((land) => landOpen(CONTENT, [], land))).toEqual([true, false, false]);
    expect(ladder(CONTENT).map((land) => landOpen(CONTENT, ['greenford'], land))).toEqual([true, true, false]);
    expect(lockedBy(CONTENT, ['greenford'], 'serpentine')).toBe('stonepass');
    expect(ladder(CONTENT).map((land) => landOpen(CONTENT, ['greenford', 'stonepass'], land))).toEqual([true, true, true]);
    // A step is not jumped by a victory lower down, and a victory on a land opens the one after it whatever lies before.
    expect(landOpen(CONTENT, ['stonepass'], 'serpentine')).toBe(true);
    expect(landOpen(CONTENT, ['serpentine'], 'stonepass')).toBe(false);
    expect(landOpen(CONTENT, ['greenford'], 'nowhere')).toBe(false);
    expect(ladder(CONTENT).map((land) => nextLand(CONTENT, land))).toEqual(['stonepass', 'serpentine', null]);
    expect(nextLand(CONTENT, 'nowhere')).toBeNull();
  });

  it('a land that was open before the ladder stays open whatever the ladder says', () => {
    expect(landOpen(CONTENT, [], 'serpentine', ['serpentine'])).toBe(true);
    expect(lockedBy(CONTENT, [], 'serpentine', ['serpentine'])).toBeNull();
    expect(landOpen(CONTENT, [], 'stonepass', ['serpentine'])).toBe(false);
    expect(landOpen(CONTENT, [], 'nowhere', ['nowhere'])).toBe(false);
  });

  it('the mutations open with a victory on any land of the game', () => {
    expect(mutationsOpen(CONTENT, [])).toBe(false);
    expect(mutationsOpen(CONTENT, ['serpentine'])).toBe(true);
    expect(mutationsOpen(CONTENT, ['greenford'])).toBe(true);
    expect(mutationsOpen(CONTENT, ['a land that is no more'])).toBe(false);
  });
});

describe('a victory in the storage', () => {
  it('is written down once and read back', () => {
    const backend = memory();
    const s = new GameStorage(backend);
    expect(s.wonLands()).toEqual([]);
    expect(s.markWon('greenford')).toBe(true);
    expect(s.markWon('greenford')).toBe(true);
    expect(s.wonLands()).toEqual(['greenford']);
    expect(JSON.parse(backend.data[META_KEY]).won).toEqual({ greenford: true });
    // It lives through whatever else is written.
    s.offerRecord('greenford', 4000);
    s.setSetting('muted', true);
    expect(new GameStorage(backend).wonLands()).toEqual(['greenford']);
  });

  it('a record only a victory could set counts as one: the victories of before they were written down', () => {
    // A lost battle holds nine nights at the most, a thousand each.
    expect(lostAtMost(CONTENT)).toBe(RECORD_PROVES_WIN);
    expect(new GameStorage(memory(meta({ records: { greenford: 9000 } }))).wonLands()).toEqual([]);
    expect(new GameStorage(memory(meta({ records: { greenford: 9001 } }))).wonLands()).toEqual(['greenford']);
    expect(new GameStorage(memory(meta({ records: { 'greenford:hard': 9640, stonepass: 300 } }))).wonLands()).toEqual(['greenford']);
    // A player who only ever lost stays where he was.
    expect(landOpen(CONTENT, new GameStorage(memory(meta({ records: { greenford: 8990 } }))).wonLands(), 'stonepass')).toBe(false);
    expect(landOpen(CONTENT, new GameStorage(memory(meta({ records: { greenford: 9450 } }))).wonLands(), 'stonepass')).toBe(true);
  });

  it('nonsense under `won` is dropped, and no storage means no victories', () => {
    expect(wonLandsOf(parseMeta(JSON.stringify({ version: 2, records: {}, settings: {}, won: { greenford: 'yes', stonepass: true, [`x${'y'.repeat(60)}`]: true } })))).toEqual(['stonepass']);
    expect(wonLandsOf(parseMeta(JSON.stringify({ version: 2, records: {}, settings: {}, won: ['greenford'] })))).toEqual([]);
    const none = new GameStorage(null);
    expect(none.wonLands()).toEqual([]);
    expect(none.markWon('greenford')).toBe(false);
  });
});

describe('the perks that change nothing on a land', () => {
  it('are those the land names as idle and those it switches off, in the order of the game\'s data', () => {
    expect(idleOn(CONTENT, 'greenford')).toEqual([]);
    expect(idleOn(CONTENT, 'stonepass')).toEqual([]);
    const idle = idleOn(CONTENT, 'serpentine');
    // The land's own lists, whatever they hold today.
    const land = CONTENT.lands.serpentine;
    expect(idle.length).toBeGreaterThan(0);
    expect([...idle].sort()).toEqual([...new Set([...(land.idle ?? []), ...(land.perksOff ?? [])])].sort());
    const order = Object.keys(CONTENT.mods);
    expect(idle).toEqual([...idle].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    expect(idleOn(CONTENT, 'nowhere')).toEqual([]);
  });
});

describe('the player of the game before the ladder', () => {
  const read = (o: object) => new GameStorage(memory(meta(o)));
  const open = (s: GameStorage): boolean[] => ladder(CONTENT).map((land) => landOpen(CONTENT, s.wonLands(), land, s.openedLands()));

  it('keeps open what a victory on the first land had opened: the lands of that game, by name', () => {
    expect(BEFORE_LADDER).toEqual({ first: 'greenford', rest: ['stonepass', 'serpentine'] });
    const s = read({ won: { greenford: true } });
    expect(s.openedLands().sort()).toEqual(['serpentine', 'stonepass']);
    expect(open(s)).toEqual([true, true, true]);
    // A victory on a level above the first, or a record only a victory could set, was a victory on the first land too.
    expect(open(read({ won: { 'greenford:hard': true } }))).toEqual([true, true, true]);
    expect(open(read({ records: { greenford: RECORD_PROVES_WIN + 1 } }))).toEqual([true, true, true]);
  });

  it('one who never won the first land has nothing opened, and neither has a new player', () => {
    expect(read({}).openedLands()).toEqual([]);
    expect(open(read({}))).toEqual([true, false, false]);
    expect(new GameStorage(memory()).openedLands()).toEqual([]);
    expect(new GameStorage(null).openedLands()).toEqual([]);
    // A victory elsewhere (the developer's pages had every land open) opened nothing then, and opens the next land now.
    expect(read({ won: { stonepass: true } }).openedLands()).toEqual([]);
    expect(open(read({ won: { stonepass: true } }))).toEqual([true, false, true]);
  });

  it('is worked out once: what is written down is kept as it is, and a new player\'s first victory opens the next land only', () => {
    const backend = memory();
    const s = new GameStorage(backend);
    s.markWon('greenford');
    // The marker was written with the victory, empty: the victory is the new game's, and the ladder decides.
    expect(JSON.parse(backend.data[META_KEY]).opened).toEqual({});
    expect(open(new GameStorage(backend))).toEqual([true, true, false]);
    // The old player's marker is written with whatever is written next, and read back as it was written.
    const old = memory(meta({ won: { greenford: true } }));
    new GameStorage(old).setSetting('muted', true);
    expect(JSON.parse(old.data[META_KEY]).opened).toEqual({ stonepass: true, serpentine: true });
    expect(parseMeta(JSON.stringify({ version: 2, records: {}, settings: {}, won: { greenford: true }, opened: {} })).opened).toEqual({});
    // Nonsense under the marker is dropped.
    expect(parseMeta(JSON.stringify({ version: 2, records: {}, settings: {}, opened: { stonepass: 'yes', serpentine: true } })).opened).toEqual({ serpentine: true });
  });

  it('keeps the records and the victories of the levels that are no more, shown nowhere and lost nowhere', () => {
    const backend = memory(meta({ records: { greenford: 700, 'greenford:hard': 9640, 'stonepass:nightmare': 300 }, recordPerks: { 'greenford:hard': ['training'] }, won: { greenford: true, 'greenford:hard': true }, settings: { 'difficulty:greenford': 'hard' } }));
    const s = new GameStorage(backend);
    // The land's record is the one of the first level, as it was.
    expect(recordKey('greenford')).toBe('greenford');
    expect(s.record(recordKey('greenford'))).toBe(700);
    expect(s.record(recordKey('stonepass'))).toBeNull();
    // Whatever is written, the rest is written back whole.
    expect(s.offerRecord(recordKey('greenford'), 800)).toBe(true);
    s.markWon('stonepass');
    const kept = JSON.parse(backend.data[META_KEY]);
    expect(kept.version).toBe(2);
    expect(kept.records).toEqual({ greenford: 800, 'greenford:hard': 9640, 'stonepass:nightmare': 300 });
    expect(kept.recordPerks['greenford:hard']).toEqual(['training']);
    expect(kept.won).toEqual({ greenford: true, 'greenford:hard': true, stonepass: true });
    expect(kept.settings['difficulty:greenford']).toBe('hard');
    expect(new GameStorage(backend).wonLands().sort()).toEqual(['greenford', 'stonepass']);
  });
});
