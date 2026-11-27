/**
 * The lessons of the first battle, to its third morning: short lines, each closed by the player
 * doing what it says, by its time running out, or passed over when what it asks cannot be done.
 * A pure machine over one table: what happened and how the battle stands go in, the next step
 * comes out. The battle feeds it with the events of the steps it plays, with every frame it is not
 * paused in (the time of the frame and a snapshot of the facts), and with the player's taps; it is
 * never fed by a fast-forward. A lesson never locks the game.
 */
import type { BuildingKind, GameEvent, GameState, Vec, World } from '../sim';

export type TutorStep =
  /** Day 1: the enemies come from there; build the tower on the marked spot. */
  | 'build'
  /** Walk the king to the pass. */
  | 'king'
  /** Hold the button to start the night. */
  | 'night'
  /** Night 1: the king strikes by himself; the ability. Shown once the night's banner has gone. */
  | 'ability'
  /** A night, or a day whose lessons are over: nothing to say until the next morning. */
  | 'wait'
  /** Morning 2: a line about income, in the morning's plaque. */
  | 'morning'
  /** Day 2: the scouts' list, unfolded and marked. */
  | 'scouts'
  /** Day 2: build a barracks on the marked spot. */
  | 'barracks'
  /** Day 2: choose the squad. */
  | 'order'
  /** Morning 3: the fallen are back, in the morning's plaque. Only where there is a squad. */
  | 'losses'
  /** Day 3: the castle and the buildings are raised. */
  | 'upgrade'
  /** Day 3: the last word. */
  | 'end'
  | 'done';

export interface Tutor {
  step: TutorStep;
  /** Milliseconds of unpaused frames spent on this step. */
  ms: number;
  /** For 'wait': the day whose lessons are over. Left out: the first. */
  day?: number;
}

/** How the battle stands, as the lessons need to know it: read anew every frame. */
export interface TutorFacts {
  day: number;
  phase: GameState['phase'];
  gold: number;
  /** The king stands at the pass he is led to. */
  kingNear: boolean;
  /** A barracks stands, of either kind. */
  hasBarracks: boolean;
  /** A squad is on the field. */
  hasSquad: boolean;
  /** A barracks can be paid for and the marked spot is free. */
  canBuildBarracks: boolean;
  /** Something standing can be raised with the gold there is. */
  canUpgrade: boolean;
  /** The morning's plaque is on the screen. */
  morningShown: boolean;
}

export type TutorInput =
  | { kind: 'event'; event: GameEvent }
  /** A frame the battle was not paused in: how long it was, and how the battle stands. */
  | { kind: 'frame'; dtMs: number; facts: TutorFacts }
  /** The player tapped the morning's plaque. */
  | { kind: 'tap' }
  | { kind: 'skip' };

/** The king's step closes by itself after this long, if he has not been walked to the pass. */
export const KING_MS = 15_000;
/** The night's banner is on the screen this long; the night's line comes after it. */
export const BANNER_MS = 2_500;
/** The night's line closes by itself this long after it was shown. */
export const ABILITY_MS = 20_000;
/** A line in the morning's plaque stays this long. */
export const MORNING_MS = 8_000;
export const SCOUTS_MS = 10_000;
export const BARRACKS_MS = 30_000;
export const ORDER_MS = 25_000;
export const UPGRADE_MS = 20_000;
export const END_MS = 6_000;
/** The king is at the pass when he stands this close to its middle, in cells. */
export const NEAR_CELLS = 1.6;
/** The last day that has lessons. */
export const LAST_DAY = 3;

interface Lesson {
  /** The day the lesson belongs to. */
  day: number;
  /** By night, not by day. */
  night?: true;
  /** It closes by itself after this long. */
  ms?: number;
  /** Shown inside the morning's plaque: a tap on the plaque closes it, and it goes with the plaque. */
  inPlaque?: true;
  /** What was asked has been done: seen in an event, or in how the battle stands. */
  done?(facts: TutorFacts | null, event: GameEvent | null): boolean;
  /** What is asked cannot be done: the lesson is passed over. Asked every frame. */
  skip?(facts: TutorFacts): boolean;
  /** The lesson after this one. */
  then: TutorStep;
}

/** The lessons, in their order. 'wait' and 'done' are not lessons: they are where the machine rests. */
export const LESSONS: Readonly<Record<Exclude<TutorStep, 'wait' | 'done'>, Lesson>> = {
  build: { day: 1, done: (_f, e) => e?.type === 'built', then: 'king' },
  king: { day: 1, ms: KING_MS, done: (f) => f?.kingNear === true, then: 'night' },
  night: { day: 1, then: 'ability' },
  ability: { day: 1, night: true, ms: BANNER_MS + ABILITY_MS, done: (_f, e) => e?.type === 'abilityUsed', then: 'wait' },
  morning: { day: 2, ms: MORNING_MS, inPlaque: true, then: 'scouts' },
  scouts: { day: 2, ms: SCOUTS_MS, then: 'barracks' },
  barracks: {
    day: 2, ms: BARRACKS_MS,
    done: (f) => f?.hasBarracks === true,
    skip: (f) => !f.hasBarracks && !f.canBuildBarracks,
    then: 'order',
  },
  order: {
    day: 2, ms: ORDER_MS,
    done: (_f, e) => e?.type === 'squadOrdered' && e.mode === 'hold',
    skip: (f) => !f.hasSquad,
    then: 'wait',
  },
  losses: { day: 3, ms: MORNING_MS, inPlaque: true, skip: (f) => !f.hasSquad, then: 'upgrade' },
  upgrade: { day: 3, ms: UPGRADE_MS, done: (_f, e) => e?.type === 'upgraded', skip: (f) => !f.canUpgrade, then: 'end' },
  end: { day: 3, ms: END_MS, then: 'done' },
};

const lessonOf = (step: TutorStep): Lesson | null => (step === 'wait' || step === 'done' ? null : LESSONS[step]);
const at = (step: TutorStep): Tutor => ({ step, ms: 0 });
/** Nothing to say for the rest of day `day` and its night. */
const rest = (day: number): Tutor => ({ step: 'wait', ms: 0, day });
/** The lesson after `lesson`. */
const after = (lesson: Lesson): Tutor => (lesson.then === 'wait' ? rest(lesson.day) : at(lesson.then));

/** The first lesson of a day's morning. */
const morningOf = (day: number): TutorStep => (day === 2 ? 'morning' : day === 3 ? 'losses' : 'done');
/** The first lesson of a day taken up after its morning: by a reload, or when its morning was not seen. */
const firstOf = (day: number): TutorStep => (day === 2 ? 'scouts' : day === 3 ? 'upgrade' : 'done');
/** A line in the morning's plaque is not judged by the plaque's absence before this long: the plaque comes a frame late. */
const PLAQUE_GRACE_MS = 400;

/** The next state of the lessons. */
export function next(t: Tutor, input: TutorInput): Tutor {
  if (t.step === 'done') return t;
  if (input.kind === 'skip') return at('done');
  const lesson = lessonOf(t.step);
  if (input.kind === 'tap') return lesson?.inPlaque ? after(lesson) : t;

  if (input.kind === 'event') {
    const e = input.event;
    if (e.type === 'battleEnded') return at('done');
    // A morning begins the lessons of its day, whatever was left unsaid the day before.
    if (e.type === 'dayStarted') return at(e.day <= LAST_DAY ? morningOf(e.day) : 'done');
    if (e.type === 'nightStarted') {
      // The first night has a line of its own; any other night passes over what the day still had to say.
      if (e.day === 1) return t.step === 'build' || t.step === 'king' || t.step === 'night' ? at('ability') : t;
      return e.day >= LAST_DAY ? at('done') : rest(e.day);
    }
    return lesson?.done?.(null, e) ? after(lesson) : t;
  }

  // A frame: the lesson is checked against the day and the hour, against what it asks and against its time.
  const { facts } = input;
  if (facts.phase !== 'day' && facts.phase !== 'night') return t;
  if (facts.day > LAST_DAY || (facts.day === LAST_DAY && facts.phase === 'night')) return at('done');
  const ms = t.ms + Math.max(0, input.dtMs);
  const day = lesson ? lesson.day : t.day ?? 1;
  const night = lesson ? lesson.night === true : facts.phase === 'night';
  if (day !== facts.day || night !== (facts.phase === 'night')) {
    // The battle has gone on without the lessons being told (a morning not watched): they go on from where it stands.
    if (facts.phase === 'night') return facts.day === 1 ? (t.step === 'ability' || lesson === null ? t : at('ability')) : rest(facts.day);
    return day < facts.day ? at(firstOf(facts.day)) : { ...t, ms };
  }
  if (!lesson) return { ...t, ms };
  // A lesson of the day waits until the morning's plaque has gone: its time does not run behind it.
  if (!lesson.inPlaque && lesson.day > 1 && facts.morningShown) return t;
  if (lesson.skip?.(facts)) return after(lesson);
  if (lesson.done?.(facts, null)) return after(lesson);
  // A line in the morning's plaque goes when the plaque has gone.
  if (lesson.inPlaque && !facts.morningShown && ms >= PLAQUE_GRACE_MS) return after(lesson);
  if (lesson.ms !== undefined && ms >= lesson.ms) return after(lesson);
  return { step: t.step, ms };
}

/** Whether the lessons of the first day are over: from the morning after the first night on. The next new battle then has none. */
export const finished = (t: Tutor): boolean => t.step === 'done' || (lessonOf(t.step)?.day ?? 1) > 1 || (t.step === 'wait' && (t.day ?? 1) > 1);

/** The step to show now, if any: the night's line waits for the banner. */
export function lineOf(t: Tutor): Exclude<TutorStep, 'wait' | 'done'> | null {
  if (t.step === 'done' || t.step === 'wait') return null;
  if (t.step === 'ability' && t.ms < BANNER_MS) return null;
  return t.step;
}

/** Whether the step's line stands inside the morning's plaque. */
export const inPlaque = (step: TutorStep): boolean => lessonOf(step)?.inPlaque === true;

/**
 * Where the lessons of a battle start, read from the battle itself. Day 1 with nothing but the
 * castle is the beginning; day 1 with something built goes on with the king; a battle taken up on
 * day 2 or 3 goes on with the lessons of that day; a battle past them has none.
 */
export function startOf(state: GameState): Tutor | null {
  if (state.phase !== 'day' || state.day > LAST_DAY) return null;
  if (state.day >= 2) return at(firstOf(state.day));
  const built = Object.keys(state.buildings).some((id) => id !== 'castle');
  return at(built ? 'king' : 'build');
}

/** The gates the enemies of night `night` (1 is the first) come through, in the order of the land. */
export function gatesOfNight(world: World, night: number): string[] {
  const used = new Set((world.land.nights[night - 1] ?? []).map((w) => w.gateId));
  return world.land.gates.filter((g) => used.has(g.id)).map((g) => g.id);
}

/** The gates of the first night. */
export const firstGates = (world: World): string[] => gatesOfNight(world, 1);

const middle = (s: { x: number; y: number; w?: number; h?: number }): Vec => ({ x: s.x + (s.w ?? 1) / 2, y: s.y + (s.h ?? 1) / 2 });

/** The spot of one of `kinds` nearest to a point; null when the land has none. */
function nearestSpot(world: World, kinds: readonly BuildingKind[], to: Vec, free?: (spotId: string) => boolean): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const s of world.land.spots) {
    if (!kinds.includes(s.kind) || (free && !free(s.id))) continue;
    const m = middle(s);
    const d = Math.hypot(m.x - to.x, m.y - to.y);
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

/** The tower spot nearest to a gate of the first night: the one the lessons ask to be built. */
export function guideTower(world: World): string | null {
  const gate = world.land.gates.find((g) => g.id === firstGates(world)[0]);
  return gate ? nearestSpot(world, ['tower'], { x: gate.x + 0.5, y: gate.y + 0.5 }) : null;
}

/** The wall spot that closes the lane of night `night`: the pass the lessons lead to. The first night's, when not said. */
export function guidePass(world: World, night = 1): { spotId: string; gateId: string; point: Vec } | null {
  const gateId = gatesOfNight(world, night)[0];
  const lane = world.land.lanes.find((l) => l.gateId === gateId);
  const spot = lane ? world.land.spots.find((s) => s.id === lane.wallSpotId) : undefined;
  return spot && lane ? { spotId: spot.id, gateId: lane.gateId, point: middle(spot) } : null;
}

/** The spot of a barracks of infantry nearest to the pass of night `night`, among those `free`: where the lessons ask for a barracks. */
export function guideBarracks(world: World, night: number, free: (spotId: string) => boolean): string | null {
  const pass = guidePass(world, night);
  return pass ? nearestSpot(world, ['infantry'], pass.point, free) ?? nearestSpot(world, ['archers'], pass.point, free) : null;
}
