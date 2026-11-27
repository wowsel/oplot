import { describe, expect, it } from 'vitest';
import {
  ABILITY_MS, BANNER_MS, BARRACKS_MS, END_MS, KING_MS, LESSONS, MORNING_MS, ORDER_MS, SCOUTS_MS, UPGRADE_MS,
  finished, firstGates, gatesOfNight, guideBarracks, guidePass, guideTower, inPlaque, lineOf, next, startOf,
  type Tutor, type TutorFacts, type TutorInput, type TutorStep,
} from '../../src/app/tutorial';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, type GameEvent } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');
const at = (step: TutorStep, ms = 0, day?: number): Tutor => ({ step, ms, ...(day !== undefined ? { day } : {}) });
/** How the battle stands on a day with gold, a barracks, a squad and something to raise; the test says what differs. */
const facts = (over: Partial<TutorFacts> = {}): TutorFacts => ({
  day: 2, phase: 'day', gold: 20, kingNear: false, hasBarracks: true, hasSquad: true, canBuildBarracks: true, canUpgrade: true, morningShown: false, ...over,
});
const frame = (dtMs: number, over: Partial<TutorFacts> = {}): TutorInput => ({ kind: 'frame', dtMs, facts: facts(over) });
const event = (e: GameEvent): TutorInput => ({ kind: 'event', event: e });
const built: GameEvent = { type: 'built', spotId: 'T1' };
const night = (day: number): GameEvent => ({ type: 'nightStarted', day });
const morning = (day: number): GameEvent => ({ type: 'dayStarted', day });
const ordered = (mode: 'hold' | 'follow'): GameEvent => ({ type: 'squadOrdered', spotId: 'BI2', mode, x: 1, y: 1 });
const used: GameEvent = { type: 'abilityUsed', unitId: 0, ability: 'dash', dirX: 1, dirY: 0 };
const day1 = (over: Partial<TutorFacts> = {}): TutorInput => frame(16, { day: 1, hasBarracks: false, hasSquad: false, ...over });

describe('the lessons: the first day and night, as before', () => {
  it('build, then the king, then the night, each closed by the player doing it', () => {
    let t = at('build');
    expect(next(t, day1()).step).toBe('build');
    t = next(t, event(built));
    expect(t.step).toBe('king');
    expect(next(t, day1()).step).toBe('king');
    expect(next(t, day1({ kingNear: true })).step).toBe('night');
    expect(next(at('night'), day1()).step).toBe('night');
    expect(next(at('night'), event(night(1))).step).toBe('ability');
  });

  it('the king\'s line closes by itself; the tower\'s and the night\'s wait for the player', () => {
    expect(next(at('king', KING_MS - 10), day1()).step).toBe('night');
    expect(next(at('build', 10 * 60_000), day1()).step).toBe('build');
    expect(next(at('night', 10 * 60_000), day1()).step).toBe('night');
  });

  it('a night begun early passes over what the day still had to say', () => {
    for (const step of ['build', 'king', 'night'] as const) expect(next(at(step), event(night(1))).step).toBe('ability');
  });

  it('the night\'s line waits for the banner, and closes by the ability or by itself', () => {
    const n1 = { day: 1, phase: 'night' as const };
    expect(lineOf(at('ability', BANNER_MS - 1))).toBeNull();
    expect(lineOf(at('ability', BANNER_MS))).toBe('ability');
    expect(next(at('ability', 5000), event(used)).step).toBe('wait');
    expect(next(at('ability', BANNER_MS + ABILITY_MS - 10), frame(16, n1)).step).toBe('wait');
    expect(next(at('ability', 5000), frame(16, n1)).step).toBe('ability');
    expect(lineOf(at('wait'))).toBeNull();
    // The rest of the night nothing is said, however long it lasts.
    expect(next(at('wait', 0, 1), frame(60_000, n1)).step).toBe('wait');
  });
});

describe('the lessons: the second day', () => {
  it('opens with a line in the morning\'s plaque; a tap, the plaque going, or its time brings the scouts', () => {
    const t = next(at('wait', 0, 1), event(morning(2)));
    expect(t.step).toBe('morning');
    expect(inPlaque('morning')).toBe(true);
    expect(next(t, { kind: 'tap' }).step).toBe('scouts');
    expect(next(at('morning', 1000), frame(16, { morningShown: true })).step).toBe('morning');
    expect(next(at('morning', 1000), frame(16, { morningShown: false })).step).toBe('scouts');
    // The plaque comes a frame after the morning: its absence at the very start closes nothing.
    expect(next(at('morning', 0), frame(16, { morningShown: false })).step).toBe('morning');
    expect(next(at('morning', MORNING_MS - 10), frame(16, { morningShown: true })).step).toBe('scouts');
  });

  it('the scouts: no tap closes them, only their time; then the barracks', () => {
    expect(next(at('scouts', 3000), { kind: 'tap' }).step).toBe('scouts');
    expect(next(at('scouts', 3000), frame(16, { hasBarracks: false })).step).toBe('scouts');
    expect(next(at('scouts', SCOUTS_MS - 10), frame(16, { hasBarracks: false })).step).toBe('barracks');
  });

  it('the barracks: closed when any barracks stands, by its time, or passed over when it cannot be built', () => {
    const none = { hasBarracks: false, hasSquad: false };
    expect(next(at('barracks', 100), frame(16, none)).step).toBe('barracks');
    expect(next(at('barracks', 100), frame(16, { hasBarracks: true })).step).toBe('order');
    expect(next(at('barracks', BARRACKS_MS - 10), frame(16, none)).step).toBe('order');
    // No gold for it, or the marked spot is taken: the lesson is passed over at once.
    expect(next(at('barracks', 100), frame(16, { ...none, canBuildBarracks: false })).step).toBe('order');
    // The condition is asked every frame: gold spent a moment later passes it over then.
    let t = next(at('barracks', 100), frame(16, none));
    t = next(t, frame(16, { ...none, canBuildBarracks: false }));
    expect(t.step).toBe('order');
  });

  it('the order: closed by an order to stand, or by its time; passed over without a squad', () => {
    expect(next(at('order', 100), event(ordered('hold'))).step).toBe('wait');
    expect(next(at('order', 100), event(ordered('follow'))).step).toBe('order');
    expect(next(at('order', 100), frame(16)).step).toBe('order');
    expect(next(at('order', ORDER_MS - 10), frame(16)).step).toBe('wait');
    expect(next(at('order', 100), frame(16, { hasSquad: false })).step).toBe('wait');
    // After the order the day has nothing more to say.
    const rested = next(at('order', 100), event(ordered('hold')));
    expect(next(rested, frame(60_000)).step).toBe('wait');
  });

  it('with no barracks and no gold the day says the scouts and no more', () => {
    const poor = { hasBarracks: false, hasSquad: false, canBuildBarracks: false };
    let t = at('scouts', SCOUTS_MS);
    const seen: TutorStep[] = [];
    for (let i = 0; i < 5; i += 1) { t = next(t, frame(16, poor)); seen.push(t.step); }
    expect(seen).toEqual(['barracks', 'order', 'wait', 'wait', 'wait']);
  });

  it('a night begun early passes over the rest of the day; the third morning begins with its own', () => {
    for (const step of ['morning', 'scouts', 'barracks', 'order'] as const) {
      const rested = next(at(step, 500), event(night(2)));
      expect(rested.step, step).toBe('wait');
      expect(next(rested, frame(16, { phase: 'night' })).step).toBe('wait');
      expect(next(rested, event(morning(3))).step).toBe('losses');
    }
  });
});

describe('the lessons: the third day', () => {
  const d3 = { day: 3 };
  it('the fallen are back: in the plaque, only where there is a squad', () => {
    expect(inPlaque('losses')).toBe(true);
    expect(next(at('losses', 1000), frame(16, { ...d3, morningShown: true })).step).toBe('losses');
    expect(next(at('losses', 1000), { kind: 'tap' }).step).toBe('upgrade');
    expect(next(at('losses', 1000), frame(16, { ...d3, morningShown: false })).step).toBe('upgrade');
    expect(next(at('losses', 0), frame(16, { ...d3, morningShown: true, hasSquad: false })).step).toBe('upgrade');
  });

  it('the upgrade: closed by any upgrade bought or by its time — not by a card closed; passed over when none can be paid for', () => {
    expect(next(at('upgrade', 100), event({ type: 'upgraded', spotId: 'castle', level: 2 })).step).toBe('end');
    expect(next(at('upgrade', 100), event({ type: 'upgraded', spotId: 'T1', level: 2 })).step).toBe('end');
    expect(next(at('upgrade', 100), frame(16, d3)).step).toBe('upgrade');
    expect(next(at('upgrade', UPGRADE_MS - 10), frame(16, d3)).step).toBe('end');
    expect(next(at('upgrade', 100), frame(16, { ...d3, canUpgrade: false })).step).toBe('end');
  });

  it('a lesson of the day waits behind the morning\'s plaque: neither its time nor its passing over runs', () => {
    const held = at('upgrade', 0);
    expect(next(held, frame(5000, { ...d3, morningShown: true }))).toBe(held);
    expect(next(held, frame(16, { ...d3, morningShown: true, canUpgrade: false }))).toBe(held);
    expect(next(held, frame(16, { ...d3, canUpgrade: false })).step).toBe('end');
  });

  it('the last word goes by itself, and no tap hurries it', () => {
    expect(next(at('end', 100), { kind: 'tap' }).step).toBe('end');
    expect(next(at('end', 100), frame(16, d3)).step).toBe('end');
    expect(next(at('end', END_MS - 10), frame(16, d3)).step).toBe('done');
  });

  it('the third night ends the lessons, whatever was left; so does a fourth day', () => {
    for (const step of ['losses', 'upgrade', 'end'] as const) expect(next(at(step, 100), event(night(3))).step, step).toBe('done');
    expect(next(at('wait', 0, 2), event(morning(4))).step).toBe('done');
    expect(next(at('upgrade', 100), frame(16, { day: 4 })).step).toBe('done');
    expect(next(at('upgrade', 100), frame(16, { day: 3, phase: 'night' })).step).toBe('done');
  });
});

describe('the lessons as a whole', () => {
  const steps = Object.keys(LESSONS) as Exclude<TutorStep, 'wait' | 'done'>[];

  it('are eleven', () => {
    expect(steps).toEqual(['build', 'king', 'night', 'ability', 'morning', 'scouts', 'barracks', 'order', 'losses', 'upgrade', 'end']);
  });

  it('«Пропустить» closes them all at once, from any lesson', () => {
    for (const step of [...steps, 'wait' as const]) expect(next(at(step, 100), { kind: 'skip' }).step, step).toBe('done');
  });

  it('the end of the battle closes them; once over they stay over', () => {
    for (const step of steps) expect(next(at(step), event({ type: 'battleEnded', result: 'lost' })).step).toBe('done');
    const done = at('done');
    expect(next(done, event(morning(2)))).toBe(done);
    expect(next(done, frame(16))).toBe(done);
    expect(next(done, { kind: 'tap' })).toBe(done);
  });

  it('never lock the game: left alone on its day, every lesson of days 2 and 3 goes by itself', () => {
    // Nothing is done, nothing is tapped; the plaque of the morning stays for its time and goes.
    for (const [day, first, last] of [[2, 'morning', 'wait'], [3, 'losses', 'done']] as const) {
      let t = at(first);
      let ms = 0;
      const seen = new Set<TutorStep>([first]);
      while (t.step !== last && ms < 200_000) {
        t = next(t, frame(100, { day, hasBarracks: false, hasSquad: day === 3, morningShown: ms < 6000 }));
        seen.add(t.step);
        ms += 100;
      }
      expect(t.step, `day ${day}`).toBe(last);
      expect(ms).toBeLessThan(day === 2 ? SCOUTS_MS + BARRACKS_MS + 10_000 : UPGRADE_MS + END_MS + 10_000);
      expect([...seen]).toEqual(day === 2 ? ['morning', 'scouts', 'barracks', 'order', 'wait'] : ['losses', 'upgrade', 'end', 'done']);
    }
  });

  it('a pause is not a frame: nothing is fed, nothing runs out', () => {
    const t = at('scouts', SCOUTS_MS - 10);
    expect(next(t, frame(0, { hasBarracks: false })).step).toBe('scouts');
  });

  it('a battle that went on unwatched is taken up where it stands', () => {
    // The night was played by a fast-forward: no event came, the frames find another day.
    expect(next(at('wait', 0, 1), frame(16, { day: 2 })).step).toBe('scouts');
    expect(next(at('ability', 5000), frame(16, { day: 2 })).step).toBe('scouts');
    expect(next(at('wait', 0, 2), frame(16, { day: 3 })).step).toBe('upgrade');
    expect(next(at('scouts', 100), frame(16, { day: 2, phase: 'night' })).step).toBe('wait');
    expect(next(at('night', 100), frame(16, { day: 1, phase: 'night' })).step).toBe('ability');
  });

  it('the lessons of the first day are over from the second morning on: the next new battle has none', () => {
    for (const step of ['build', 'king', 'night', 'ability'] as const) expect(finished(at(step)), step).toBe(false);
    expect(finished(at('wait', 0, 1))).toBe(false);
    for (const step of ['morning', 'scouts', 'barracks', 'order', 'losses', 'upgrade', 'end', 'done'] as const) expect(finished(at(step)), step).toBe(true);
    expect(finished(at('wait', 0, 2))).toBe(true);
  });

  it('never changes what it is given', () => {
    const t = Object.freeze(at('barracks', 100));
    expect(() => next(t, frame(16))).not.toThrow();
    expect(() => next(t, event(night(2)))).not.toThrow();
  });
});

describe('where the lessons of a battle start', () => {
  const game = (day: number) => { const s = createGame(world, { seed: 5 }); s.day = day; s.gold = 100; return s; };

  it('day 1: at the tower, or at the king when something is built', () => {
    const s = game(1);
    expect(startOf(s)?.step).toBe('build');
    expect(applyCommand(s, world, { type: 'build', spotId: 'T1', variantId: 'arrowtower' }).ok).toBe(true);
    expect(startOf(s)?.step).toBe('king');
  });

  it('a battle taken up on day 2 or 3 goes on with the lessons of that day; past them there are none', () => {
    expect(startOf(game(2))?.step).toBe('scouts');
    expect(startOf(game(3))?.step).toBe('upgrade');
    expect(startOf(game(4))).toBeNull();
    const s = game(2);
    s.phase = 'night';
    expect(startOf(s)).toBeNull();
  });
});

describe('where the lessons point', () => {
  it('the tower and the pass of the first night are those of its gate', () => {
    expect(firstGates(world)).toEqual(gatesOfNight(world, 1));
    const pass = guidePass(world)!;
    expect(pass.gateId).toBe(firstGates(world)[0]);
    expect(world.land.lanes.find((l) => l.gateId === pass.gateId)!.wallSpotId).toBe(pass.spotId);
    expect(world.land.spots.find((sp) => sp.id === guideTower(world))!.kind).toBe('tower');
  });

  it('on day 2 the pass and the barracks are those of the COMING night, read from the land — not the first night\'s', () => {
    const gates2 = gatesOfNight(world, 2);
    expect(gates2.length).toBeGreaterThan(0);
    const pass2 = guidePass(world, 2)!;
    expect(pass2.gateId).toBe(gates2[0]);
    // On this land the second night does not come the way the first did: the mark must move with it.
    expect(pass2.spotId).not.toBe(guidePass(world, 1)!.spotId);
    const spot = guideBarracks(world, 2, () => true)!;
    const def = world.land.spots.find((sp) => sp.id === spot)!;
    expect(def.kind).toBe('infantry');
    // The nearest of the infantry spots to that pass.
    const d = (id: string): number => { const sp = world.land.spots.find((x) => x.id === id)!; return Math.hypot(sp.x + (sp.w ?? 1) / 2 - pass2.point.x, sp.y + (sp.h ?? 1) / 2 - pass2.point.y); };
    for (const other of world.land.spots.filter((sp) => sp.kind === 'infantry')) expect(d(spot)).toBeLessThanOrEqual(d(other.id));
  });

  it('a spot that is taken is not pointed at: the next free one is, and none when all are taken', () => {
    const first = guideBarracks(world, 2, () => true)!;
    const second = guideBarracks(world, 2, (id) => id !== first);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(guideBarracks(world, 2, () => false)).toBeNull();
  });
});
