/**
 * Plan 24: the battles people play come to us as files, and this reads them. A battle is a row of
 * segments, each an envelope with a journal (`BattleLog`) from one morning to the next, or from a
 * load to the next morning. A segment is played back in the simulation from its own starting state
 * and checked against the digest it was sealed with; what the bots' play writes down of a night is
 * written down of a person's night by the same watcher.
 *
 * Here: the envelope and its packing, the recorder that puts a bot's battle into envelopes (the tests
 * and the fixtures use it, and the game may read it as the reference of the format), the reading of a
 * battle, and its report.
 */
import {
  CASTLE_SPOT, KING_ID, airborne, SQUAD_SLOTS, TICKS_PER_SECOND, cellIndex, centreOf, digestOf, dist, drainEvents, fieldToCellAlly, footprintOf, frameOf, fromSave,
  gapTo, inLeash, issue, kindsOf, project, replay, scout, sealLog, soldierId, standsBehind, startLog, toSave, wallBetween,
  type BattleLog, type Command, type Content, type GameEvent, type GameState, type Loadout, type LogEntry, type LogOutcome, type Phase, type UnitState, type World,
} from '../sim';
import { LIMITS, playGame, watchNight, type GameRecord, type NightRecord, type NightWatcher, type PlayLimits } from './play';
import type { Strategy } from './strategy';

// ---------------------------------------------------------------------------------------------
// The envelope

/** A move of the king, packed: day, phase, step, and the direction. The phase is `d`/`n` as our recorder writes it, or 0 by day and 1 by night as the game does. */
export type PackedMove = [day: number, phase: 'd' | 'n' | 0 | 1, tick: number, x: number, y: number];

/** A journal as it travels: the same as `BattleLog`, but a `move` may be a packed row. */
export interface PackedLog {
  base: GameState;
  entries: (LogEntry | PackedMove)[];
  outcome: LogOutcome | null;
}

export interface RefusedCommand { day: number; phase: Phase; tick: number; cmd: Command; reason: string }

/**
 * Something that happened outside the simulation, by the player's clock: milliseconds since the segment
 * began in the game's records, since the battle began in our recorder's. Only differences within one
 * segment are read, so both do.
 */
export interface ReplayMark {
  atMs: number;
  /**
   * `paused`, `resumed`, `speed` (the pace in `value`, or in `speed`), `hidden`, `shown`, `continued`, `left`;
   * `nightStart` and `nightEnd` where the record has them (ours has, with `day`, and `dayStart`). Others are kept and not read.
   */
  kind: string;
  day?: number;
  speed?: number;
  value?: number;
}

export interface ReplayEnvelope {
  v: 1;
  battleId: string;
  clientId: string;
  nick?: string;
  /** The commit of the build the battle was played on. */
  commit: string;
  /** The fingerprint of the content (`contentPrint`). */
  content: string;
  landId: string;
  seed: number;
  difficulty: string;
  loadout: Loadout;
  dev: boolean;
  startedAt: string;
  device: { w: number; h: number; touch: boolean };
  /** The segment's number in its battle (the game counts from nought, our recorder from one); a number may be missing (a segment that was never sent). */
  segment: number;
  /** Loads of this battle so far. */
  reloads: number;
  /** The journal; null in the small note of a page that went away (`partial`) and when it was too long to send (`truncated`). */
  log: PackedLog | null;
  /** The segment is not whole: the player left in the middle of it. With a journal, the journal is sealed where he left. */
  partial?: boolean;
  truncated?: boolean;
  refused: RefusedCommand[];
  marks: ReplayMark[];
  /** The score night by night as the game showed it, for a check. */
  nights: number[];
  end?: { result: 'won' | 'lost' | 'left' | 'surrendered'; day?: number; total?: number };
}

/** Packs the king's moves; `numeric` writes the phase as the game does, 0 by day and 1 by night. */
export function packLog(log: BattleLog, numeric = false): PackedLog {
  return {
    base: log.base,
    outcome: log.outcome,
    entries: log.entries.map((e) => (e.cmd.type === 'move' && (e.phase === 'day' || e.phase === 'night')
      ? [e.day, numeric ? (e.phase === 'day' ? 0 : 1) : e.phase === 'day' ? 'd' : 'n', e.tick, e.cmd.x, e.cmd.y] as PackedMove
      : e)),
  };
}

export function unpackLog(log: PackedLog): BattleLog {
  return {
    base: log.base,
    outcome: log.outcome,
    entries: log.entries.map((e) => (Array.isArray(e)
      ? { day: e[0], phase: e[1] === 'd' || e[1] === 0 ? 'day' : 'night', tick: e[2], cmd: { type: 'move', x: e[3], y: e[4] } }
      : e)),
  };
}

// ---------------------------------------------------------------------------------------------
// The recorder: a bot's battle into envelopes

export interface RecordOptions {
  loadout?: Loadout;
  /** What the envelopes say of where the battle comes from. */
  meta: Pick<ReplayEnvelope, 'battleId' | 'clientId' | 'commit' | 'content' | 'difficulty' | 'startedAt' | 'device'> & { nick?: string; dev?: boolean };
  /**
   * The battle is saved on the morning of this day, loaded and played on — as a player who closed the
   * page does. The segment open at that moment is never sent: its number stays missing.
   */
  reloadOnDay?: number;
  /** Done by day right before that save, past the journal: what a player bought before he closed the page. */
  beforeReload?: (state: GameState, world: World) => void;
  limits?: PlayLimits;
  /**
   * `app` writes the envelopes as the game writes them (src/app/replays.ts of the game): segments from
   * nought, the phase of a packed move as 0 or 1, no marks of the day's and the night's ends, `continued`
   * at nought of the segment's own clock, `end` with the day and the total.
   */
  shape?: 'ours' | 'app';
}

export interface Recorded {
  envelopes: ReplayEnvelope[];
  /** The nights as `playGame` wrote them down, all stretches of the battle in a row. */
  nights: NightRecord[];
  games: GameRecord[];
  won: boolean;
}

/** Plays a battle with a bot through the journal, as the game does it: a segment every morning and after a load. */
export function recordGame(world: World, strategy: Strategy, seed: number, options: RecordOptions): Recorded {
  const envelopes: ReplayEnvelope[] = [];
  let log: BattleLog | null = null;
  let refused: RefusedCommand[] = [];
  let marks: ReplayMark[] = [];
  const app = options.shape === 'app';
  let segment = app ? 0 : 1, reloads = 0, steps = 0;
  let was: Phase = 'day';
  const ms = (): number => Math.round((steps * 1000) / TICKS_PER_SECOND);
  const close = (state: GameState): void => {
    if (!log) return;
    sealLog(state, log);
    const over = state.phase === 'won' || state.phase === 'lost';
    envelopes.push({
      v: 1, ...options.meta, dev: options.meta.dev ?? false, landId: state.landId, seed, loadout: structuredClone(state.loadout),
      segment, reloads, log: packLog(log, app), refused, marks: app ? marks.filter((m) => m.kind === 'continued').map(() => ({ atMs: 0, kind: 'continued' })) : marks, nights: [...state.nightScores],
      ...(over ? { end: app ? { result: state.phase as 'won' | 'lost', day: state.day, total: state.nightScores.reduce((a, b) => a + b, 0) } : { result: state.phase as 'won' | 'lost' } } : {}),
    });
    segment += 1;
    log = null;
    refused = [];
    marks = [];
  };
  const limits: PlayLimits = {
    ...(options.limits ?? LIMITS),
    ...(options.loadout ? { loadout: options.loadout } : {}),
    issue: (state, w, cmd) => {
      if (!log) { log = startLog(state); marks.push({ atMs: ms(), kind: 'dayStart', day: state.day }); }
      const at = { day: state.day, phase: state.phase, tick: state.tick };
      const r = issue(state, w, log, cmd);
      if (!r.ok) refused.push({ ...at, cmd, reason: r.reason });
      else if (cmd.type === 'startNight') marks.push({ atMs: ms(), kind: 'nightStart', day: at.day });
      return r;
    },
    watch: (state) => {
      steps += 1;
      if (was === 'night' && state.phase !== 'night') {
        marks.push({ atMs: ms(), kind: 'nightEnd', day: state.phase === 'day' ? state.day - 1 : state.day });
        close(state);
        if (state.phase === 'day') { log = startLog(state); marks.push({ atMs: ms(), kind: 'dayStart', day: state.day }); }
      }
      was = state.phase;
      last = state;
    },
  };
  let last: GameState | null = null;
  const games: GameRecord[] = [];
  if (options.reloadOnDay !== undefined && options.reloadOnDay > 1) {
    games.push(playGame(world, strategy, seed, { ...limits, nights: options.reloadOnDay - 1 }));
    const state = last as GameState | null;
    if (state && state.phase === 'day') {
      options.beforeReload?.(state, world);
      // The open segment is lost with the page; the battle goes on from the save.
      log = null;
      refused = [];
      marks = [{ atMs: ms(), kind: 'continued', day: state.day }];
      segment += 1;
      reloads += 1;
      const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state, world))), world.content);
      if (!loaded) throw new Error('the save of the recorded battle is refused');
      log = startLog(loaded);
      was = 'day';
      games.push(playGame(world, strategy, seed, { ...limits, from: loaded }));
    }
  } else {
    games.push(playGame(world, strategy, seed, limits));
  }
  return { envelopes, games, nights: games.flatMap((g) => g.nights), won: games.at(-1)?.won ?? false };
}

// ---------------------------------------------------------------------------------------------
// The reading

export interface Purchase { what: 'built' | 'upgraded' | 'repaired'; spotId: string; kind: string; variantId: string | null; level: number; cost: number }
export interface SquadPost { spotId: string; variantId: string | null; mode: string; x: number; y: number; men: number }
export interface Fall { who: string; kind: string; atSec: number; x: number; y: number; near: string; by: string }
export interface Order { atSec: number; type: string; squads: string[]; x?: number; y?: number }

/**
 * A soldier with a blade who had an enemy within his notice and for a second and a half or more neither
 * struck nor went anywhere. `why` is what held him for most of the stretch:
 * `leash` — every enemy he saw was further from the squad's post than the leash lets him go;
 * `no-way` — the way round to the enemy was longer than a soldier takes;
 * `wall` — the enemy was within his reach across a standing wall;
 * `bodies` — he had a target and stood against bodies (`against` says whose);
 * `nothing` — he had a target, nothing touched him, and still he stood.
 */
export interface Standing {
  squad: string;
  unitId: number;
  kind: string;
  fromSec: number;
  toSec: number;
  x: number;
  y: number;
  post: { x: number; y: number };
  mode: string;
  why: 'leash' | 'no-way' | 'wall' | 'bodies' | 'nothing';
  /** Whose bodies he touched, by how many steps of the stretch: `own squad`, `other squad`, `king`, `enemy`. */
  against: Record<string, number>;
  /** The nearest enemy he saw when the stretch began: its kind, its cell, how far from him and from the post. */
  enemy: { kind: string; x: number; y: number; fromHim: number; fromPost: number };
  /** The spot or the gate nearest to him. */
  near: string;
}

/** Who dealt the damage the enemies took, and who killed them: the shares of a night. */
export interface DamageBy { damage: number; kills: number }

/** How long an enemy of note lived: from the step it came on to the step it fell, or to the night's end. */
export interface Life { kind: string; gateId: string | null; cameSec: number; livedSec: number; fell: boolean; by: Record<string, number>   /** It flew away with its raid done: not felled, and gone before the night's end. */
  left?: true;
}

export interface DayReading {
  day: number;
  purchases: Purchase[];
  /** Bought before a load, by what the next segment starts from: the journal of that stretch never came. */
  beforeReload: Omit<Purchase, 'cost'>[];
  goldSpent: number;
  /** Gold in hand as the night began; null when the day's night never began in what we have. */
  goldAtNightfall: number | null;
  squads: SquadPost[];
  forecast: { gateId: string; enemy: string; count: number }[];
  refused: { type: string; reason: string; n: number }[];
  reloads: number;
  /** Bought by the journal of a stretch and then undone by a load from an earlier save. */
  undone: Purchase[];
  /** The pause and the pace over the day and its night together, where the marks do not tell the night apart; null without such a segment. */
  clock: DayClock | null;
}

export interface DayClock {
  pausedSec: number;
  fastSec: Record<string, number>;
  hiddenSec: number;
  /** What was still on at the segment's last mark — `paused`, `x2`, `hidden`: its seconds after that mark are not in the sums. */
  open: string[];
}

export interface NightReading {
  record: NightRecord;
  /** The night ended in what we have; false for a night cut short by a closed page. */
  finished: boolean;
  score: number | null;
  /** Enemies killed, by who did it: `king`, `king.ability`, `squad:<spot>`, `tower:<spot>`, `perk:<mod>`, `other`. */
  kills: Record<string, number>;
  falls: Fall[];
  orders: Order[];
  /** Where the king was, as shares of the night: `gate:<id>`, `castle`, `yard`, `field`, `down`. */
  king: Record<string, number>;
  /** Damage dealt to the enemies, by who did it — the same names as `kills`. */
  damage: Record<string, number>;
  /** Health given back to the player's people, by who mended — the same names as `kills`. */
  healed: Record<string, number>;
  /** Enemies turned into sheep this night, and the seconds they spent so, all of them together. */
  sheeped: number;
  sheepSec: number;
  /** The chiefs, the brutes and those that fly of the night: when each came, how long it lived, who wore it down. */
  lives: Life[];
  /** Blades that stood with an enemy in sight. */
  standing: Standing[];
  /** Seconds of the player's clock on pause and at each speed above one, by the marks; null where the record does not mark the night's ends (see the day's `clock`). */
  pausedSec: number | null;
  fastSec: Record<string, number> | null;
  refused: { type: string; reason: string; n: number }[];
}

export interface SegmentReading {
  segment: number;
  file?: string;
  ok: boolean;
  /** Why the segment was refused. */
  why?: string;
  commit: string;
  content: string;
  /** The day the segment starts on; null without a journal. */
  fromDay: number | null;
  sealed: boolean;
  /** No journal came: `left` — the note of a page that went away; `truncated` — it was too long to send. Such a segment is not refused, it is absent. */
  absent?: 'left' | 'truncated';
  /** The journal stops where the player left. */
  partial?: boolean;
}

/** `difficulty` is what the envelope says: always 'normal' since plan 34; an older battle may say a level that is gone. */
export interface BattleReading {
  battleId: string; clientId: string; nick?: string; commit: string; content: string; contentNow: string;
  landId: string; seed: number; difficulty: string; loadout: Loadout; dev: boolean; startedAt: string;
  device: { w: number; h: number; touch: boolean };
  reloads: number;
  segments: SegmentReading[];
  days: DayReading[];
  nights: NightReading[];
  result: 'won' | 'lost' | 'surrendered' | 'left' | 'unknown';
  score: number;
  /** The scores of the nights as replayed and as the game showed them; `scoresMatch` says whether they agree. */
  scores: number[];
  shown: number[];
  scoresMatch: boolean;
  kingFalls: number;
  verdict: { free: number[]; firstCostly: number | null };
}

const count = (list: { type: string; reason: string; n: number }[], type: string, reason: string): void => {
  const row = list.find((r) => r.type === type && r.reason === reason);
  if (row) row.n += 1;
  else list.push({ type, reason, n: 1 });
};

/** The nearest spot, gate or the castle to a point, with the distance in cells. */
function nearest(world: World, x: number, y: number): string {
  let best = '', d = Infinity;
  const take = (name: string, px: number, py: number): void => { const q = Math.hypot(px - x, py - y); if (q < d) { d = q; best = name; } };
  for (const spot of world.land.spots) { const c = centreOf(footprintOf(world, spot.id)!); take(spot.id, c.x, c.y); }
  const castle = centreOf(footprintOf(world, CASTLE_SPOT)!);
  take('castle', castle.x, castle.y);
  for (const g of world.land.gates) take(`gate ${g.id}`, g.x + 0.5, g.y + 0.5);
  return `${best} (${d.toFixed(1)})`;
}

/** Where on the land the king stands, for the share of a night he spends there. */
function regionOf(world: World, x: number, y: number): string {
  let gate = '', gateD = Infinity, lane = Infinity, inside = false;
  for (const [id, info] of world.lanes) {
    const p = project(info.track, { x, y });
    if (p.distance <= 3 && Math.abs(p.d - info.wallAt) <= 3.5 && p.distance < gateD) { gate = id; gateD = p.distance; }
    if (p.distance < lane) { lane = p.distance; inside = p.d > info.wallAt; }
  }
  if (gate) return `gate:${gate}`;
  const castle = centreOf(footprintOf(world, CASTLE_SPOT)!);
  if (Math.hypot(castle.x - x, castle.y - y) <= 4) return 'castle';
  return inside ? 'yard' : 'field';
}

/** Seconds on pause, at each speed above one and with the page hidden inside a window of the marks' clock; `open` is what was still on at the window's end. */
function clockOf(marks: readonly ReplayMark[], from: number, to: number): DayClock {
  const sorted = [...marks].sort((a, b) => a.atMs - b.atMs);
  let paused = false, hidden = false, speed = 1, at = from, pausedMs = 0, hiddenMs = 0;
  const fast: Record<string, number> = {};
  const run = (until: number): void => {
    const a = Math.max(at, from), b = Math.min(until, to);
    if (b > a) {
      if (hidden) hiddenMs += b - a;
      else if (paused) pausedMs += b - a;
      else if (speed > 1) fast[`x${speed}`] = (fast[`x${speed}`] ?? 0) + (b - a);
    }
    at = Math.max(at, until);
  };
  for (const m of sorted) {
    if (m.atMs > to) break;
    run(m.atMs);
    const pace = m.speed ?? m.value;
    if (m.kind === 'paused') paused = true;
    else if (m.kind === 'resumed') paused = false;
    else if (m.kind === 'hidden') hidden = true;
    else if (m.kind === 'shown') hidden = false;
    else if (m.kind === 'speed' && typeof pace === 'number') speed = pace;
  }
  run(to);
  return {
    pausedSec: pausedMs / 1000, hiddenSec: hiddenMs / 1000, fastSec: Object.fromEntries(Object.entries(fast).map(([k, v]) => [k, v / 1000])),
    open: [...(paused ? ['paused'] : []), ...(speed > 1 ? [`x${speed}`] : []), ...(hidden ? ['hidden'] : [])],
  };
}

/** The enemies whose lives the report tells one by one: these and every kind made from them. */
const NOTED: ReadonlySet<string> = new Set(['chief', 'brute', 'bat']);

/** A blade stands if for this long it has an enemy in sight, does not strike and has not left a circle of `STANDS_WITHIN` cells. */
const STANDS_STEPS = Math.round(1.5 * TICKS_PER_SECOND);
const STANDS_WITHIN = 0.5;
/** Bodies count as touching within this much beyond their two radii. */
const TOUCH = 0.1;

interface Idle { fromStep: number; x: number; y: number; head: Omit<Standing, 'toSec' | 'why' | 'against'>; why: Partial<Record<Standing['why'], number>>; against: Record<string, number> }

/**
 * One step of the watch for blades that stand: every living soldier of the player's who fights with a
 * blade, has an enemy within the soldiers' notice and is not striking. The rules that might hold him are
 * asked as `soldierWish` asks them.
 */
function watchBlades(state: GameState, world: World, step: number, idle: Map<number, Idle>, close: (id: number) => void): void {
  const { combat, units } = world.content;
  // What flies is in no blade's sight: a blade under it does not stand idle.
  const enemies = state.units.filter((e) => e.side === 'enemy' && e.hp > 0 && !airborne(world, e));
  const seen = new Set<number>();
  if (enemies.length > 0) {
    const frame = frameOf(state, world);
    for (const u of state.units) {
      const m = u.soldier;
      const attack = units[u.kind].attack;
      if (!m || u.hp <= 0 || standsBehind(attack) || attack.leap !== undefined || u.attacking) continue;
      const squad = state.squads[m.squad];
      if (!squad) continue;
      const inSight = enemies.filter((e) => dist(u, e) <= combat.soldierSense).sort((a, b) => dist(u, a) - dist(u, b) || a.id - b.id);
      if (inSight.length === 0) continue;
      let run = idle.get(u.id);
      if (run && Math.hypot(u.x - run.x, u.y - run.y) > STANDS_WITHIN) { close(u.id); run = undefined; }
      if (!run) {
        const e = inSight[0];
        run = {
          fromStep: step - 1, x: u.x, y: u.y, why: {}, against: {},
          head: {
            squad: m.squad, unitId: u.id, kind: u.kind, fromSec: (step - 1) / TICKS_PER_SECOND, x: Math.floor(u.x), y: Math.floor(u.y),
            post: { x: squad.post.x, y: squad.post.y }, mode: squad.mode, near: nearest(world, u.x, u.y),
            enemy: { kind: e.kind, x: Math.floor(e.x), y: Math.floor(e.y), fromHim: dist(u, e), fromPost: dist(squad.post, e) },
          },
        };
        idle.set(u.id, run);
      }
      seen.add(u.id);
      const leashed = (e: UnitState): boolean => inLeash(world, squad, u, e);
      const within = inSight.filter(leashed);
      const target = m.targetUnit === null ? undefined : enemies.find((e) => e.id === m.targetUnit);
      let why: Standing['why'];
      if (within.length === 0) why = 'leash';
      else if (!target) {
        const here = cellIndex(world.grid, Math.floor(u.x), Math.floor(u.y));
        const far = within.every((e) => fieldToCellAlly(world, frame, cellIndex(world.grid, Math.floor(e.x), Math.floor(e.y)))[here] > combat.soldierPathMax);
        why = far ? 'no-way' : 'nothing';
      } else if (gapTo(world, u, target) <= attack.range && wallBetween(world, frame, u, target)) why = 'wall';
      else {
        const touching = state.units.filter((o) => o.id !== u.id && o.hp > 0 && dist(u, o) <= units[u.kind].radius + units[o.kind].radius + TOUCH);
        for (const o of touching) {
          const whose = o.side === 'enemy' ? 'enemy' : o.id === KING_ID ? 'king' : o.soldier?.squad === m.squad ? 'own squad' : 'other squad';
          run.against[whose] = (run.against[whose] ?? 0) + 1;
        }
        why = touching.length > 0 ? 'bodies' : 'nothing';
      }
      run.why[why] = (run.why[why] ?? 0) + 1;
    }
  }
  for (const id of [...idle.keys()]) if (!seen.has(id)) close(id);
}

/** What stands in `now` and did not, or stood lower, in `before`. */
function boughtBetween(before: GameState, now: GameState, world: World): Omit<Purchase, 'cost'>[] {
  const out: Omit<Purchase, 'cost'>[] = [];
  for (const spot of [{ id: CASTLE_SPOT }, ...world.land.spots]) {
    const b = now.buildings[spot.id], was = before.buildings[spot.id];
    if (!b) continue;
    const row = { spotId: b.spotId, kind: b.kind, variantId: b.variantId ?? null, level: b.level };
    if (!was) out.push({ what: 'built', ...row });
    else if (b.level > was.level) out.push({ what: 'upgraded', ...row });
    else if (was.ruined && !b.ruined) out.push({ what: 'repaired', ...row });
  }
  return out;
}

/**
 * Reads a battle from its segments. `content` is the game's data — the land's own strength is laid
 * over it where the land's world is made; `printOf` is the fingerprint of a content. A segment whose
 * journal does not play out to its sealed digest is refused and named with its commit; the others
 * are read. A segment played on a level of difficulty (the game had «Тяжёлая» and «Кошмар» until
 * plan 34) is not played out: its level is gone, and it is named so.
 */
export function readBattle(
  envelopes: readonly (ReplayEnvelope & { file?: string })[], content: Content, printOf: (content: Content) => string,
): BattleReading {
  // A segment may come twice: the note of a page that went away, and then the journal itself if the player came back. The fuller one is read.
  const rank = (e: ReplayEnvelope): number => (e.log ? 2 : 0) + (e.partial ? 0 : 1);
  const bySegment = new Map<number, ReplayEnvelope & { file?: string }>();
  for (const e of envelopes) {
    const had = bySegment.get(e.segment);
    if (!had || rank(e) > rank(had)) bySegment.set(e.segment, e);
  }
  const sorted = [...bySegment.values()].sort((a, b) => a.segment - b.segment);
  const head = sorted[0];
  const days = new Map<number, DayReading>();
  const dayOf = (day: number): DayReading => {
    let d = days.get(day);
    if (!d) { d = { day, purchases: [], beforeReload: [], goldSpent: 0, goldAtNightfall: null, squads: [], forecast: [], refused: [], reloads: 0, undone: [], clock: null }; days.set(day, d); }
    return d;
  };
  const nights = new Map<number, NightReading>();
  const segments: SegmentReading[] = [];
  let end: GameState | null = null;
  let endWorld: World | null = null;
  let lastGood: GameState | null = null;
  let first = true;

  for (const env of sorted) {
    if (!env.log) {
      const absent = env.truncated ? 'truncated' : 'left';
      segments.push({
        segment: env.segment, file: env.file, ok: false, commit: env.commit, content: env.content, fromDay: null, sealed: false, absent,
        why: absent === 'truncated' ? 'the journal was too long to send and was left out' : 'no journal: the page went away in the middle of the segment',
      });
      continue;
    }
    const log = unpackLog(env.log);
    if (env.difficulty !== 'normal') {
      segments.push({
        segment: env.segment, file: env.file, ok: false, commit: env.commit, content: env.content, fromDay: log.base.day, sealed: log.outcome !== null,
        why: `level removed: the segment was played on «${env.difficulty}», and the game has one level a land now`,
      });
      continue;
    }
    const reading: SegmentReading = {
      segment: env.segment, file: env.file, ok: false, commit: env.commit, content: env.content, fromDay: log.base.day, sealed: log.outcome !== null,
      ...(env.partial ? { partial: true } : {}),
    };
    segments.push(reading);
    // What this segment gathers; it goes into the battle only if the segment plays out.
    const dayRows = new Map<number, Pick<DayReading, 'purchases' | 'goldSpent' | 'goldAtNightfall' | 'squads' | 'forecast'>>();
    const row = (day: number) => {
      let d = dayRows.get(day);
      if (!d) { d = { purchases: [], goldSpent: 0, goldAtNightfall: null, squads: [], forecast: [] }; dayRows.set(day, d); }
      return d;
    };
    const nightRows: NightReading[] = [];
    let watcher: NightWatcher | null = null;
    let night: NightReading | null = null;
    let goldBefore = 0, nightSteps = 0;
    let kingAt = { x: 0, y: 0 };
    const kingSteps: Record<string, number> = {};
    // The kinds of the units as they were a step ago: one that falls on a step is gone from the state by the step's end.
    const hitKinds = new Map<number, string>();
    const soldiers = new Map<number, string>();
    const sourceOf = (s: { unitId?: number; spotId?: string; modId?: string; via?: string }): string =>
      (s.modId !== undefined ? `perk:${s.modId}` : s.spotId !== undefined ? `tower:${s.spotId}`
        : s.unitId === KING_ID ? (s.via === 'ability' ? 'king.ability' : 'king')
          : s.unitId !== undefined && soldiers.has(s.unitId) ? `squad:${soldiers.get(s.unitId)}` : 'other');
    // The blades that stand with an enemy in sight, and the enemies of note that are alive.
    const idle = new Map<number, Idle>();
    const alive = new Map<number, Life & { cameStep: number }>();
    // The enemies that are sheep now, by the step each was turned on.
    const sheep = new Map<number, number>();
    const unsheep = (id: number): void => {
      const since = sheep.get(id);
      if (since === undefined || !night) return;
      night.sheepSec += (nightSteps - since) / TICKS_PER_SECOND;
      sheep.delete(id);
    };
    const closeIdle = (id: number): void => {
      const run = idle.get(id);
      idle.delete(id);
      if (!run || !night || nightSteps - run.fromStep < STANDS_STEPS) return;
      const why = (Object.entries(run.why) as [Standing['why'], number][]).sort((a, b) => b[1] - a[1])[0][0];
      night.standing.push({ ...run.head, toSec: nightSteps / TICKS_PER_SECOND, why, against: run.against });
    };
    const finish = (state: GameState, finished: boolean): void => {
      if (!watcher || !night) return;
      for (const id of [...idle.keys()]) closeIdle(id);
      for (const life of alive.values()) { const { cameStep, ...rest } = life; night.lives.push({ ...rest, livedSec: (nightSteps - cameStep) / TICKS_PER_SECOND }); }
      alive.clear();
      for (const id of [...sheep.keys()]) unsheep(id);
      night.lives.sort((a, b) => a.cameSec - b.cameSec);
      watcher.end(state);
      night.finished = finished;
      night.score = finished ? state.nightScores[night.record.night - 1] ?? null : null;
      for (const [k, v] of Object.entries(kingSteps)) { night.king[k] = v / Math.max(1, nightSteps); delete kingSteps[k]; }
      nightRows.push(night);
      watcher = null;
      night = null;
    };
    try {
      const played = replay(content, log, {
        started(state, world) {
          drainEvents(state);
          for (const spot of world.land.spots) {
            // Whatever may keep a squad: a barracks, or a tower spot that takes a house of an order.
            if (!kindsOf(spot).some((kind) => world.content.buildings[kind].variants.some((v) => v.squad !== undefined))) continue;
            for (let slot = 0; slot < SQUAD_SLOTS; slot += 1) soldiers.set(soldierId(world, spot.id, slot), spot.id);
          }
        },
        beforeCommand(state, world, e) {
          goldBefore = state.gold;
          if (e.cmd.type === 'startNight') {
            const d = row(state.day);
            d.goldAtNightfall = state.gold;
            d.forecast = scout(state, world);
            d.squads = world.land.spots.filter((s) => Object.hasOwn(state.squads, s.id)).map((s) => ({
              spotId: s.id, variantId: state.buildings[s.id]?.variantId ?? null, mode: state.squads[s.id].mode,
              x: state.squads[s.id].post.x, y: state.squads[s.id].post.y, men: state.units.filter((u) => u.soldier?.squad === s.id).length,
            }));
          }
        },
        afterCommand(state, world, e) {
          const cmd = e.cmd;
          if (cmd.type === 'build' || cmd.type === 'upgrade' || cmd.type === 'repair') {
            const b = state.buildings[cmd.spotId];
            const d = row(e.day);
            const cost = goldBefore - state.gold;
            d.purchases.push({ what: cmd.type === 'build' ? 'built' : cmd.type === 'upgrade' ? 'upgraded' : 'repaired', spotId: cmd.spotId, kind: b.kind, variantId: b.variantId ?? null, level: b.level, cost });
            d.goldSpent += cost;
          } else if (cmd.type === 'startNight') {
            watcher = watchNight(state, world, goldBefore);
            night = { record: watcher.record, finished: false, score: null, kills: {}, falls: [], orders: [], king: {}, damage: {}, healed: {}, sheeped: 0, sheepSec: 0, lives: [], standing: [], pausedSec: null, fastSec: null, refused: [] };
            idle.clear();
            alive.clear();
            sheep.clear();
            nightSteps = 0;
          } else if (night && (cmd.type === 'squadHold' || cmd.type === 'squadFollow' || cmd.type === 'squadHome')) {
            night.orders.push({ atSec: nightSteps / TICKS_PER_SECOND, type: cmd.type, squads: [...cmd.squads], ...(cmd.type === 'squadHold' ? { x: cmd.x, y: cmd.y } : {}) });
          } else if (night && cmd.type === 'ability') {
            night.orders.push({ atSec: nightSteps / TICKS_PER_SECOND, type: 'ability', squads: [] });
          }
        },
        beforeStep(state, world) {
          if (!watcher) return;
          watcher.before(state, world);
          const king = state.units.find((u) => u.id === KING_ID);
          if (king && state.king.onField) kingAt = { x: king.x, y: king.y };
        },
        afterStep(state, world) {
          const events: GameEvent[] = drainEvents(state);
          if (!watcher || !night) return;
          watcher.after(state, world, events);
          nightSteps += 1;
          const atSec = nightSteps / TICKS_PER_SECOND;
          for (const e of events) {
            if (e.type === 'unitSpawned' && NOTED.has(world.content.units[e.kind]?.base ?? e.kind)) {
              alive.set(e.unitId, { kind: e.kind, gateId: e.gateId, cameSec: (nightSteps - 1) / TICKS_PER_SECOND, cameStep: nightSteps - 1, livedSec: 0, fell: false, by: {} });
            }
          }
          for (const e of events) {
            if (e.type === 'unitHit' && e.amount > 0) {
              const hit = hitKinds.get(e.unitId) ?? state.units.find((x) => x.id === e.unitId)?.kind;
              if (hit !== undefined && world.content.units[hit]?.side === 'enemy') {
                const by = sourceOf(e.source);
                night.damage[by] = (night.damage[by] ?? 0) + e.amount;
                const life = alive.get(e.unitId);
                if (life) life.by[by] = (life.by[by] ?? 0) + e.amount;
              }
            } else if (e.type === 'unitHealed' && e.amount > 0) {
              const by = sourceOf(e.source);
              night.healed[by] = (night.healed[by] ?? 0) + e.amount;
            } else if (e.type === 'unitSheeped') {
              night.sheeped += 1;
              sheep.set(e.unitId, nightSteps);
            } else if (e.type === 'unitRestored' || e.type === 'unitDied') unsheep(e.unitId);
          }
          for (const e of events) {
            if (e.type === 'unitDied') {
              if (world.content.units[e.kind]?.side === 'enemy') {
                const who = sourceOf(e.source);
                night.kills[who] = (night.kills[who] ?? 0) + 1;
                const life = alive.get(e.unitId);
                if (life) {
                  const { cameStep, ...rest } = life;
                  night.lives.push({ ...rest, livedSec: (nightSteps - cameStep) / TICKS_PER_SECOND, fell: true });
                  alive.delete(e.unitId);
                }
              } else if (e.unitId !== KING_ID) {
                night.falls.push({ who: soldiers.has(e.unitId) ? `squad:${soldiers.get(e.unitId)}` : 'soldier', kind: e.kind, atSec, x: Math.floor(e.x), y: Math.floor(e.y), near: nearest(world, e.x, e.y), by: sourceName(state, e.source) });
              }
            } else if (e.type === 'unitLeft') {
              // One that flew away: it lived until it left, and nobody felled it.
              const life = alive.get(e.unitId);
              if (life) {
                const { cameStep, ...rest } = life;
                night.lives.push({ ...rest, livedSec: (nightSteps - cameStep) / TICKS_PER_SECOND, left: true });
                alive.delete(e.unitId);
              }
            } else if (e.type === 'kingFell') {
              night.falls.push({ who: 'king', kind: 'king', atSec, x: Math.floor(kingAt.x), y: Math.floor(kingAt.y), near: nearest(world, kingAt.x, kingAt.y), by: sourceName(state, e.source) });
            }
          }
          hitKinds.clear();
          for (const u of state.units) hitKinds.set(u.id, u.kind);
          watchBlades(state, world, nightSteps, idle, closeIdle);
          const king = state.units.find((u) => u.id === KING_ID);
          const region = king && state.king.onField ? regionOf(world, king.x, king.y) : 'down';
          kingSteps[region] = (kingSteps[region] ?? 0) + 1;
          if (state.phase !== 'night') finish(state, true);
        },
      });
      finish(played.state, false);
      reading.ok = true;
      // Purchases before a load: what this segment starts from against where the last one we could read stopped.
      if (!first && lastGood && digestOf(lastGood) !== digestOf(log.base)) {
        const d = dayOf(log.base.day);
        d.reloads += 1;
        if (lastGood.day === log.base.day) {
          // What the journal of the stretch before says was bought, and the save the battle went on from does not have: undone by the load.
          const base = log.base;
          const stands = (p: Purchase): boolean => {
            const b = base.buildings[p.spotId];
            return b !== undefined && (p.what === 'repaired' ? !b.ruined : b.level >= p.level);
          };
          const gone = d.purchases.filter((p) => !stands(p));
          if (gone.length) {
            d.undone.push(...gone);
            d.purchases = d.purchases.filter(stands);
            d.goldSpent = d.purchases.reduce((a, p) => a + p.cost, 0);
          }
          // And the other way: what stands in the save and no journal tells of. Only by day: a night ruins and the morning mends.
          if (lastGood.phase === 'day') d.beforeReload.push(...boughtBetween(lastGood, base, played.world));
        }
      }
      for (const [day, got] of dayRows) {
        const d = dayOf(day);
        d.purchases.push(...got.purchases);
        d.goldSpent += got.goldSpent;
        if (got.goldAtNightfall !== null) { d.goldAtNightfall = got.goldAtNightfall; d.squads = got.squads; d.forecast = got.forecast; }
      }
      const marks = (env.marks ?? []).filter((m) => typeof m?.atMs === 'number');
      for (const n of nightRows) {
        // A night played again after a load takes the place of the one cut short.
        const from = marks.find((m) => m.kind === 'nightStart' && (m.day === undefined || m.day === n.record.night));
        const to = marks.find((m) => m.kind === 'nightEnd' && (m.day === undefined || m.day === n.record.night));
        if (from && to) { const c = clockOf(marks, from.atMs, to.atMs); n.pausedSec = c.pausedSec; n.fastSec = c.fastSec; }
        nights.set(n.record.night, n);
      }
      // A record that does not mark the night's ends: the pause and the pace go to the segment's day as a whole, up to its last mark.
      if (!marks.some((m) => m.kind === 'nightStart') && marks.some((m) => ['paused', 'resumed', 'speed', 'hidden', 'shown'].includes(m.kind))) {
        const c = clockOf(marks, 0, Math.max(...marks.map((m) => m.atMs)));
        const d = dayOf(log.base.day);
        if (!d.clock) d.clock = c;
        else {
          d.clock.pausedSec += c.pausedSec;
          d.clock.hiddenSec += c.hiddenSec;
          for (const [k, v] of Object.entries(c.fastSec)) d.clock.fastSec[k] = (d.clock.fastSec[k] ?? 0) + v;
          d.clock.open = [...new Set([...d.clock.open, ...c.open])];
        }
      }
      for (const r of env.refused ?? []) {
        const type = r.cmd?.type ?? '?', reason = r.reason ?? '?';
        const target = r.phase === 'night' ? nights.get(r.day)?.refused : dayOf(r.day).refused;
        if (target) count(target, type, reason);
      }
      end = played.state;
      endWorld = played.world;
      lastGood = played.state;
    } catch (error) {
      reading.why = (error as Error).message;
      if (env.content !== printOf(content)) reading.why += `; the content's print is ${env.content}, ours is ${printOf(content)}`;
      lastGood = null;
    }
    first = false;
  }

  const last = sorted.at(-1)!;
  const final = end as GameState | null;
  const scores = final ? [...final.nightScores] : [];
  const shown = [...(last.nights ?? [])];
  const ended = [...sorted].reverse().find((e) => e.end);
  // The battle's last word read: the total the game showed must be the one we count.
  const endRead = ended !== undefined && segments.find((x) => x.segment === ended.segment)?.ok === true;
  const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
  const nightList = [...nights.values()].sort((a, b) => a.record.night - b.record.night);
  const costly = (n: NightReading): boolean => n.record.kingFell > 0 || n.record.lost > 0 || n.record.castleLost > 1e-9;
  const done = nightList.filter((n) => n.finished);
  void endWorld;
  return {
    battleId: head.battleId, clientId: head.clientId, nick: head.nick, commit: last.commit, content: last.content, contentNow: printOf(content),
    landId: head.landId, seed: head.seed, difficulty: head.difficulty, loadout: head.loadout, dev: sorted.some((e) => e.dev), startedAt: head.startedAt, device: head.device,
    reloads: Math.max(0, ...sorted.map((e) => e.reloads ?? 0)),
    segments, days: [...days.values()].sort((a, b) => a.day - b.day), nights: nightList,
    result: final && (final.phase === 'won' || final.phase === 'lost') ? final.phase : ended?.end?.result ?? (final || sorted.some((e) => e.partial) ? 'left' : 'unknown'),
    // Nights we could not read are counted as the game showed them.
    score: shown.length > scores.length ? sum(shown) : sum(scores), scores, shown,
    scoresMatch: (shown.length === 0 || shown.every((s, i) => i >= scores.length || s === scores[i]))
      && (!endRead || ended?.end?.total === undefined || ended.end.total === sum(scores)),
    kingFalls: nightList.reduce((a, n) => a + n.record.kingFell, 0),
    verdict: { free: done.filter((n) => !costly(n)).map((n) => n.record.night), firstCostly: done.find(costly)?.record.night ?? null },
  };
}

function sourceName(state: GameState, s: { unitId?: number; spotId?: string; modId?: string }): string {
  if (s.modId !== undefined) return `perk:${s.modId}`;
  if (s.spotId !== undefined) return s.spotId;
  const u = s.unitId === undefined ? undefined : state.units.find((x) => x.id === s.unitId);
  return u ? u.kind : 'enemy';
}

// ---------------------------------------------------------------------------------------------
// The report

/** The bots' rows a person's battle is set beside: the same land and loadout. */
export interface BotRows {
  commit: string;
  seeds: number;
  rows: Record<string, { games: number; won: number; kingFalls: number; free: number; firstCostly: number | null; score: number | null }>;
}

/** The rows of some bots' games, in the shape the report sets beside a person's battle. */
export function botRow(games: readonly GameRecord[]): BotRows['rows'][string] {
  const n = Math.max(1, games.length);
  const costly = (x: NightRecord): boolean => x.kingFell > 0 || x.lost > 0 || x.castleLost > 1e-9;
  const firsts = games.map((g) => g.nights.find(costly)?.night).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
  const winners = games.filter((g) => g.won);
  return {
    games: games.length,
    won: games.filter((g) => g.won).length / n,
    kingFalls: games.reduce((a, g) => a + g.nights.reduce((b, x) => b + x.kingFell, 0), 0) / n,
    free: games.reduce((a, g) => a + g.nights.filter((x) => x.result === 'held' && !costly(x)).length, 0) / n,
    firstCostly: firsts.length ? firsts[Math.floor(firsts.length / 2)] : null,
    score: winners.length ? winners.reduce((a, g) => a + g.score, 0) / winners.length : null,
  };
}

const f1 = (x: number): string => x.toFixed(1);
const pc = (x: number): string => `${Math.round(x * 100)}%`;
const who = (r: BattleReading): string => r.nick ?? r.clientId.slice(0, 8);

/** The game's texts by their keys (`STR` of the content): with them the report names things as the player sees them. */
export type Texts = Readonly<Record<string, string>>;

const RESULTS: Readonly<Record<string, string>> = {
  won: 'победа', lost: 'поражение', surrendered: 'сдался', left: 'ушёл, не доиграв', unknown: 'неизвестно', held: 'выстояли', hung: 'зависла',
};
const WHATS: Readonly<Record<string, string>> = { built: 'построено', upgraded: 'улучшено', repaired: 'починено' };
const MODES: Readonly<Record<string, string>> = { hold: 'стоит', follow: 'за королём' };
const ORDERS: Readonly<Record<string, string>> = { squadHold: 'стоять', squadFollow: 'за королём', squadHome: 'домой' };
const REGIONS: Readonly<Record<string, string>> = { field: 'в поле', yard: 'во дворе', castle: 'у замка', down: 'повержен' };
const OPEN: Readonly<Record<string, string>> = { paused: 'пауза', hidden: 'страница скрыта' };
const WHY: Readonly<Record<Standing['why'], string>> = {
  leash: 'привязь — все, кого он видит, дальше от поста, чем отряду можно отходить',
  'no-way': 'нет короткого пути к врагу',
  wall: 'враг в досягаемости, но за стеной',
  bodies: 'упёрся в тела',
  nothing: 'цель есть, никто не мешает, а он стоит',
};
const AGAINST: Readonly<Record<string, string>> = { 'own squad': 'свой отряд', 'other squad': 'другой отряд', king: 'король', enemy: 'враги' };

/** How the report names things: by the game's texts where they are given and have the name, by the ids otherwise. Squads and spots keep their id in brackets. */
function wording(r: BattleReading, str: Texts | undefined) {
  const variants = new Map<string, string>();
  for (const d of r.days) {
    for (const p of [...d.undone, ...d.beforeReload, ...d.purchases]) variants.set(p.spotId, p.variantId ?? p.kind);
    for (const s of d.squads) if (s.variantId) variants.set(s.spotId, s.variantId);
  }
  const thing = (id: string): string => str?.[`variant.${id}.name`] ?? str?.[`building.${id}`] ?? id;
  const unit = (id: string): string => str?.[`unit.${id}`] ?? id;
  const gate = (id: string): string => str?.[`gate.${r.landId}.${id}`] ?? id;
  const perk = (id: string): string => str?.[`perk.${id}.name`] ?? id;
  const mutation = (id: string): string => str?.[`mutation.${id}.name`] ?? id;
  const spot = (id: string): string => {
    if (!str) return id;
    if (id === 'castle') return thing(variants.get(id) ?? 'castle');
    return variants.has(id) ? `${thing(variants.get(id)!)} [${id}]` : `[${id}]`;
  };
  const source = (id: string): string => {
    if (!str) return id;
    if (id === 'king') return unit('king');
    if (id === 'king.ability') return 'способность короля';
    if (id === 'other') return 'прочее';
    const [kind, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
    if (kind === 'perk') return `перк «${perk(rest)}»`;
    if (kind === 'squad' || kind === 'tower') return spot(rest);
    // An enemy by its kind, or a spot by its id.
    return str[`unit.${id}`] ?? (variants.has(id) || id === 'castle' ? spot(id) : id);
  };
  return {
    thing, unit, gate, spot, source,
    result: (x: string): string => (str ? RESULTS[x] ?? x : x),
    land: (): string => (str?.[`land.${r.landId}`] ? `«${str[`land.${r.landId}`]}» (${r.landId})` : r.landId),
    // The perks, and the mutations apart from them: these make the battle harder and its score larger.
    loadout: (): string => (r.loadout.perks.map(perk).join(', ') || 'без перков') + (r.loadout.mutations.length > 0 ? `; мутации: ${r.loadout.mutations.map(mutation).join(', ')}` : ''),
    purchase: (p: Omit<Purchase, 'cost'> & { cost?: number }): string => (str
      ? `${WHATS[p.what]} ${thing(p.variantId ?? p.kind)} [${p.spotId}] ур. ${p.level}`
      : `${p.what} ${p.spotId} ${p.variantId ?? p.kind} ур. ${p.level}`) + (p.cost === undefined ? '' : ` (${p.cost})`),
    squad: (s: SquadPost): string => (str
      ? `${spot(s.spotId)} ×${s.men} ${MODES[s.mode] ?? s.mode} (${f1(s.x)}, ${f1(s.y)})`
      : `${s.spotId} ${s.variantId} ×${s.men} ${s.mode} (${f1(s.x)}, ${f1(s.y)})`),
    fallen: (f: Fall): string => (!str ? `${f.who} (${f.kind})` : f.who === 'king' ? unit('king') : `${unit(f.kind)} — ${source(f.who)}`),
    near: (text: string): string => {
      if (!str) return text;
      const m = /^(gate )?(\S+) \((.*)\)$/.exec(text);
      if (!m) return text;
      return `${m[1] ? `ворот «${gate(m[2])}»` : spot(m[2])} (${m[3]})`;
    },
    region: (k: string): string => (!str ? k : k.startsWith('gate:') ? `у ворот «${gate(k.slice(5))}»` : REGIONS[k] ?? k),
    order: (type: string): string => (str ? ORDERS[type] ?? type : type),
    mode: (m: string): string => (str ? MODES[m] ?? m : m),
    open: (k: string): string => OPEN[k] ?? k.replace(/^x/, '×'),
  };
}

/** The report of one battle, in Markdown. With the game's `texts`, units, buildings, gates and results are named as the player sees them. */
export function battleMarkdown(r: BattleReading, bots: BotRows | null, texts?: Texts): string {
  const w = wording(r, texts);
  const out: string[] = [];
  if (r.content !== r.contentNow) out.push(`> **Содержимое другое:** запись сыграна на ${r.content} (коммит ${r.commit}), у этого кода ${r.contentNow}. Судья — отпечаток каждого отрезка; отрезки, что не сошлись, названы ниже и в разбор не вошли.`, '');
  for (const s of r.segments.filter((x) => !x.ok)) {
    const name = `Отрезок ${s.segment}${s.file ? ` (${s.file})` : ''}`;
    if (s.absent === 'left') out.push(`> **${name}: журнала нет** — страница ушла посреди отрезка, пришла только отметка об этом.`, '');
    else if (s.absent === 'truncated') out.push(`> **${name}: журнала нет** — он оказался длиннее, чем игра шлёт, и не прислан.`, '');
    else out.push(`> **${name} отвергнут:** ${s.why}. Записан на коммите ${s.commit} — переиграть из worktree на нём.`, '');
  }
  for (const s of r.segments.filter((x) => x.ok && x.partial)) out.push(`> Отрезок ${s.segment}${s.file ? ` (${s.file})` : ''} неполный: игрок ушёл посреди него; журнал до этого места прочитан.`, '');
  out.push(`# Партия ${r.battleId.slice(0, 8)} — ${who(r)}`, '');
  out.push(`- Когда: ${r.startedAt}; экран ${r.device.w}×${r.device.h}${r.device.touch ? ', касания' : ''}${r.dev ? '; **разработческий бой**' : ''}`);
  out.push(`- Земля ${w.land()}, сложность ${r.difficulty}, зерно ${r.seed}; набор: ${w.loadout()}`);
  out.push(`- Итог: **${w.result(r.result)}**, счёт ${r.score}${r.scoresMatch ? '' : ` — **не сходится с экраном** (${r.shown.join(', ')})`}; падений короля ${r.kingFalls}; перезагрузок ${r.reloads}`);
  out.push(`- Отрезков ${r.segments.length}, прочитано ${r.segments.filter((s) => s.ok).length}; коммит ${r.commit}, содержимое ${r.content}`, '');

  out.push('## Вердикт', '');
  const done = r.nights.filter((n) => n.finished);
  out.push(`- «Свободные» ночи (ни падений, ни потерь, замок 100%): ${r.verdict.free.length ? r.verdict.free.join(', ') : 'нет'} — ${r.verdict.free.length} из ${done.length}`);
  out.push(`- Первая ночь, которая чего-то стоила: ${r.verdict.firstCostly ?? 'ни одной'}`);
  if (bots) {
    out.push(`- Боты на той же земле с тем же набором (${bots.seeds} зёрен, коммит ${bots.commit}):`);
    for (const [name, b] of Object.entries(bots.rows)) {
      out.push(`  - \`${name}\`: побед ${pc(b.won)}, падений короля ${f1(b.kingFalls)}, свободных ночей ${f1(b.free)}, первая дорогая ночь (медиана) ${b.firstCostly ?? '—'}, счёт победителей ${b.score === null ? '—' : Math.round(b.score)}`);
    }
    out.push(`  - эта партия: ${w.result(r.result)}, падений короля ${r.kingFalls}, свободных ночей ${r.verdict.free.length}, первая дорогая ночь ${r.verdict.firstCostly ?? '—'}, счёт ${r.score}`);
  } else out.push('- Строк ботов для этой земли и набора нет (BOTS=<зёрен> сыграет и сохранит их).');
  out.push('');

  out.push('## Ночи', '', '| Ночь | Итог | Счёт | Длина, с | Замок | Падений короля | Зданий потеряно (стен) | Хозяйств / их здоровья | Врагов во дворе: с / пик | Пик врагов | Золото к ночи / утром | Пауза, с | Ускорение, с |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const n of r.nights) {
    const x = n.record;
    const fast = n.fastSec ? Object.entries(n.fastSec).map(([k, v]) => `${k} ${f1(v)}`).join(', ') || '0' : '—';
    out.push(`| ${x.night} | ${n.finished ? w.result(x.result) : 'брошена'} | ${n.score ?? '—'} | ${f1(x.seconds)} | ${pc(x.castle)} | ${x.kingFell} | ${x.lost} (${x.wallsFell}) | ${x.farmsLost ?? 0} / ${Math.round(x.farmHpLost ?? 0)} | ${f1(x.yard)} / ${x.yardPeak} | ${x.peak} | ${x.goldLeft} / +${x.income} | ${n.pausedSec === null ? '—' : f1(n.pausedSec)} | ${fast} |`);
  }
  if (r.nights.some((n) => n.pausedSec === null) && r.days.some((d) => d.clock)) out.push('', 'Пауза и ускорение по ночам не разнесены: запись не отмечает начало и конец ночи. Они — в днях, «за день и ночь».');
  out.push('');
  for (const n of r.nights) {
    out.push(`### Ночь ${n.record.night}`, '');
    const kills = Object.entries(n.kills).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${w.source(k)} ${v}`).join(', ');
    out.push(`- Убийства: ${kills || 'нет'}`);
    out.push(`- Король: ${Object.entries(n.king).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${w.region(k)} ${pc(v)}`).join(', ') || '—'}`);
    if (n.falls.length) {
      out.push('- Пали:');
      for (const f of n.falls) out.push(`  - ${f1(f.atSec)} с: ${w.fallen(f)} в клетке (${f.x}, ${f.y}), у ${w.near(f.near)}; от ${w.source(f.by)}`);
    } else out.push('- Никто не пал.');
    const dealt = Object.values(n.damage).reduce((x, y) => x + y, 0);
    if (dealt > 0) out.push(`- Урон по врагам: ${Object.entries(n.damage).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${w.source(k)} ${Math.round(v)} (${pc(v / dealt)})`).join(', ')}`);
    const mended = Object.entries(n.healed ?? {}).sort((x, y) => y[1] - x[1]);
    if (mended.length > 0) out.push(`- Вылечено: ${mended.map(([k, v]) => `${w.source(k)} ${Math.round(v)}`).join(', ')}`);
    if ((n.sheeped ?? 0) > 0) out.push(`- Враги в овцах: ${n.sheeped} раз, всего ${f1(n.sheepSec)} с`);
    if (n.lives.length) {
      out.push('- Вожаки и громилы:');
      for (const l of n.lives) {
        const all = Object.values(l.by).reduce((x, y) => x + y, 0);
        const by = Object.entries(l.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${w.source(k)} ${pc(v / all)}`).join(', ');
        out.push(`  - ${w.unit(l.kind)}${l.gateId ? ` (${w.gate(l.gateId)})` : ''}: вышел на ${f1(l.cameSec)} с, ${l.fell ? `пал через ${f1(l.livedSec)} с` : `жив к концу ночи, ${f1(l.livedSec)} с`}${by ? `; урон по нему: ${by}` : ''}`);
      }
    }
    if (n.standing.length) {
      out.push('- **Клинки стояли с врагом на виду** (1,5 с и дольше не бьют и не идут):');
      for (const x of n.standing) {
        const against = Object.entries(x.against).sort((p, q) => q[1] - p[1]).map(([k]) => AGAINST[k] ?? k).join(', ');
        out.push(`  - ${f1(x.fromSec)}–${f1(x.toSec)} с: ${w.unit(x.kind)} №${x.unitId} — ${w.spot(x.squad)} в клетке (${x.x}, ${x.y}), у ${w.near(x.near)}; пост (${f1(x.post.x)}, ${f1(x.post.y)}), ${w.mode(x.mode)}; `
          + `враг: ${w.unit(x.enemy.kind)} в (${x.enemy.x}, ${x.enemy.y}), ${f1(x.enemy.fromHim)} от бойца, ${f1(x.enemy.fromPost)} от поста; причина: ${WHY[x.why]}${x.why === 'bodies' && against ? ` (${against})` : ''}`);
      }
    }
    const orders = n.orders.filter((o) => o.type !== 'ability');
    out.push(`- Приказы ночью: ${orders.length ? orders.map((o) => `${f1(o.atSec)} с ${w.order(o.type)} ${o.squads.map(w.spot).join(' + ')}${o.x !== undefined ? ` → (${f1(o.x)}, ${f1(o.y!)})` : ''}`).join('; ') : 'нет'}; способность короля — ${n.orders.length - orders.length} раз`);
    if (n.refused.length) out.push(`- Отказано: ${n.refused.map((x) => `${x.type} (${x.reason}) ×${x.n}`).join(', ')}`);
    out.push('');
  }

  out.push('## Дни', '');
  for (const d of r.days) {
    out.push(`### День ${d.day}`, '');
    out.push(`- Куплено: ${d.purchases.length ? d.purchases.map(w.purchase).join('; ') : 'ничего'}`);
    if (d.undone.length) out.push(`- **Отменено загрузкой** (куплено по журналу, но бой продолжен с сохранения, где этого нет): ${d.undone.map(w.purchase).join('; ')}`);
    if (d.beforeReload.length) out.push(`- **До перезагрузки** (журнала нет, найдено по состоянию): ${d.beforeReload.map(w.purchase).join('; ')}`);
    if (d.reloads) out.push(`- Перезагрузок в этот день: ${d.reloads}`);
    out.push(`- Потрачено ${d.goldSpent}, к ночи осталось ${d.goldAtNightfall ?? '—'}`);
    if (d.squads.length) out.push(`- Отряды к ночи: ${d.squads.map(w.squad).join('; ')}`);
    if (d.forecast.length) {
      const gates = [...new Set(d.forecast.map((x) => x.gateId))];
      out.push(`- Разведка на ночь: ${gates.map((g) => `${w.gate(g)}: ${d.forecast.filter((x) => x.gateId === g).map((x) => `${w.unit(x.enemy)} ${x.count}`).join(', ')}`).join('; ')}`);
    }
    if (d.clock) {
      const c = d.clock;
      const fast = Object.entries(c.fastSec).map(([k, v]) => `${w.open(k)} ${f1(v)} с`).join(', ');
      out.push(`- Пауза и ускорение за день и ночь (по часам игрока): пауза ${f1(c.pausedSec)} с${fast ? `, ${fast}` : ', ускорения не было'}${c.hiddenSec > 0 ? `, страница скрыта ${f1(c.hiddenSec)} с` : ''}`
        + (c.open.length ? `; на последней отметке ещё шло: ${c.open.map(w.open).join(', ')} — сколько это длилось дальше, запись не говорит` : ''));
    }
    if (d.refused.length) out.push(`- Отказано: ${d.refused.map((x) => `${x.type} (${x.reason}) ×${x.n}`).join(', ')}`);
    out.push('');
  }
  return out.join('\n');
}

/** One table over many battles. */
export function battlesTable(readings: readonly BattleReading[], texts?: Texts): string {
  const out = ['| Когда | Кто | Экран | Земля | Набор | Итог | Счёт | Падений короля | Первая дорогая ночь | Перезагрузок | Коммит | Примечание |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of [...readings].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const w = wording(r, texts);
    const bad = r.segments.filter((s) => !s.ok && !s.absent).length, absent = r.segments.filter((s) => s.absent).length;
    const note = [bad ? `отвергнуто отрезков ${bad}` : '', absent ? `без журнала ${absent}` : '', r.scoresMatch ? '' : 'счёт не сходится', r.dev ? 'dev' : '', r.difficulty !== 'normal' ? r.difficulty : ''].filter(Boolean).join('; ');
    out.push(`| ${r.startedAt} | ${who(r)} | ${r.device.w}×${r.device.h}${r.device.touch ? ' т' : ''} | ${texts?.[`land.${r.landId}`] ?? r.landId} | ${w.loadout()} | ${w.result(r.result)} | ${r.score} | ${r.kingFalls} | ${r.verdict.firstCostly ?? '—'} | ${r.reloads} | ${r.commit} | ${note} |`);
  }
  return out.join('\n');
}
