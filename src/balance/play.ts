/** Plays one battle from the first day to its end with a strategy, without a screen, and writes down how it went. */
import {
  CASTLE_SPOT, applyCommand, buildingAt, createGame, drainEvents, maxHp, step, TICKS_PER_SECOND,
  type Command, type CommandResult, type GameEvent, type GameState, type Loadout, type Phase, type World,
} from '../sim';
import { lead, newHand, postSquads, squadsInPlace, takeStation, walkToStation , type HandOptions } from './hand';
import { nextPurchase, ownOrder, playerOf, type Strategy } from './strategy';

export interface NightRecord {
  /** The night's number, from 1. */
  night: number;
  /** `held`: the castle stood. `lost`: it fell. `hung`: the night did not end in the time allowed. */
  result: 'held' | 'lost' | 'hung';
  seconds: number;
  /** The castle's health when the night ended, as a share of its full health. */
  castle: number;
  /** Gold in hand when the night began, after the day's buying. */
  goldLeft: number;
  /** Gold the morning brought. */
  income: number;
  /** Buildings lost this night. */
  lost: number;
  /** Times the king fell. */
  kingFell: number;
  /** Enemies the remedy for the stuck had to rescue. */
  unstuck: number;
  /** The longest time, in seconds, with no living enemy on the field while more were still to come. */
  gap: number;
  /** The most enemies alive on the field at once. */
  peak: number;
  /** All the time, in seconds, with no living enemy on the field while more were still to come. */
  idle: number;
  /** Walls that fell this night. */
  wallsFell: number;
  /** Buildings lost this night, walls apart: what the result screen shows, from `nightEnded`. */
  buildingsLost: number;
  /** Seconds in which at least one living enemy was past the wall of its own lane, and the most that were there at once. */
  yard: number;
  yardPeak: number;
  /** The share of the castle's health lost this night: the morning mends it. */
  castleLost: number;
  /** Rams that came this night, and rams killed. */
  ramsCame: number;
  ramsKilled: number;
  /**
   * Mills and mines that fell this night, and the health all of them lost in it. A night `playGame`
   * wrote down always has both; a record from before plan 14b has neither.
   */
  farmsLost?: number;
  farmHpLost?: number;
}

export interface GameRecord {
  strategy: string;
  seed: number;
  won: boolean;
  /** Nights survived. */
  survived: number;
  /** All the gold the mornings brought. */
  earned: number;
  /** The battle's score: the sum of its nights'. */
  score: number;
  /** Building levels owned when the battle ended, as a share of all there are to buy on the land. */
  bought: number;
  /** Gold in hand when the battle ended. */
  goldLeft: number;
  /** That gold as a share of all the battle gave: the gold it began with and what the mornings brought. */
  unspent: number;
  /** Days, from the second on, on which the strategy wanted nothing more: everything it asks for was bought. */
  idleDays: number;
  nights: NightRecord[];
  /** Commands the simulation refused; a strategy that is right has none. */
  refused: string[];
}

export interface PlayLimits {
  /** A night longer than this, in seconds, is given up as hung. */
  nightSec: number;
  /** The king gets this many seconds of a day to walk to his station. */
  walkSec: number;
  /** What befalls the battle as a night begins, if anything: for the runs that ask what one mishap costs. */
  mishap?: (state: GameState, world: World) => void;
  /** The battle is left after this many nights, for a look at its first ones only; it is not won then. */
  nights?: number;
  /** The hand as it was before plan 20a, in one thing or another: for the tests that compare. */
  hand?: HandOptions;
  /** Called after every step of the simulation, by day and by night, before the step's events are read. */
  watch?: (state: GameState, world: World) => void;
  /** The perks and mutations the battle is played with; none when not given. */
  loadout?: Loadout;
  /** How a command is given, in place of `applyCommand`: for the play that is written into a journal. */
  issue?: (state: GameState, world: World, cmd: Command) => CommandResult;
  /** The battle goes on from this state — one loaded from a save, by day — instead of beginning anew; its loadout is the state's own. */
  from?: GameState;
}

/** The longest a strategy that posts its squads by the scouts' word waits by day for them to get there, in seconds. */
const POSTS_WALK_SEC = 60;

export const LIMITS: PlayLimits = { nightSec: 300, walkSec: 20 };

/**
 * A night that cost nothing (plan 25): the castle stood untouched, nothing built was lost and the king
 * did not fall. The owner's word for a land that is easy: nine such nights of ten.
 */
export function freeNight(n: NightRecord): boolean {
  return n.result === 'held' && n.kingFell === 0 && n.lost === 0 && n.castleLost <= 1e-9;
}

export function playGame(world: World, strategy: Strategy, seed: number, limits: PlayLimits = LIMITS): GameRecord {
  const state = limits.from ?? createGame(world, limits.loadout ? { seed, loadout: limits.loadout } : { seed });
  const hand = newHand(strategy.king, seed, strategy.family === true, limits.hand);
  // A family's member buys in his own order and keeps his own reserve.
  const player = strategy.family ? playerOf(seed) : null;
  const buying: Strategy = player ? { ...strategy, wishes: (s, w) => ownOrder(strategy.wishes(s, w), player) } : strategy;
  const reserve = player?.reserve ?? 0;
  const record: GameRecord = { strategy: strategy.id, seed, won: false, survived: 0, earned: 0, score: 0, bought: 0, goldLeft: 0, unspent: 0, idleDays: 0, nights: [], refused: [] };
  const tell = (cmd: Command): boolean => {
    const r = limits.issue ? limits.issue(state, world, cmd) : applyCommand(state, world, cmd);
    if (!r.ok) record.refused.push(`day ${state.day}: ${cmd.type}: ${r.reason}`);
    return r.ok;
  };

  // Read through a function: the steps change the phase behind the compiler's back.
  const phase = (): Phase => state.phase;

  while (phase() === 'day') {
    // The buying; a refused purchase would be offered again for ever.
    for (let cmd = nextPurchase(state, world, buying, reserve); cmd && tell(cmd); cmd = nextPurchase(state, world, buying, reserve));
    if (state.day >= 2 && !wantsMore(state, world, strategy)) record.idleDays += 1;
    const posts = strategy.posts?.(state, world);
    postSquads(state, world, hand, posts).forEach(tell);
    const at = strategy.postsAt?.(state, world);
    if (at) for (const [spotId, p] of Object.entries(at)) if (Object.hasOwn(state.squads, spotId)) tell({ type: 'squadHold', squads: [spotId], x: p.x, y: p.y });
    const waits = posts !== undefined || at !== undefined;
    takeStation(state, world, hand);
    // A squad sent across the land walks longer than the king does: such a day is given the time for it.
    const daySec = waits ? Math.max(limits.walkSec, POSTS_WALK_SEC) : limits.walkSec;
    for (let i = 0; i < daySec * TICKS_PER_SECOND; i += 1) {
      const cmds = i < limits.walkSec * TICKS_PER_SECOND ? walkToStation(state, world, hand) : [];
      if (cmds.length === 0) {
        // A strategy that posts its squads by the scouts' word waits for them to get there.
        if (!waits || squadsInPlace(state, world)) break;
        cmds.push({ type: 'move', x: 0, y: 0 });
      }
      cmds.forEach(tell);
      step(state, world);
      limits.watch?.(state, world);
    }
    tell({ type: 'move', x: 0, y: 0 });
    drainEvents(state);

    const goldLeft = state.gold;
    if (!tell({ type: 'startNight' })) break;
    const watcher = watchNight(state, world, goldLeft);
    const night = watcher.record;
    limits.mishap?.(state, world);
    let steps = 0;
    while (phase() === 'night' && steps < limits.nightSec * TICKS_PER_SECOND) {
      lead(state, world, hand).forEach(tell);
      watcher.before(state, world);
      step(state, world);
      steps += 1;
      limits.watch?.(state, world);
      watcher.after(state, world, drainEvents(state));
    }
    watcher.end(state);
    record.nights.push(night);
    record.earned += night.income;
    if (night.result !== 'held') break;
    record.survived += 1;
    if (limits.nights !== undefined && record.nights.length >= limits.nights) break;
  }
  record.won = phase() === 'won';
  record.score = state.nightScores.reduce((a, b) => a + b, 0);
  record.bought = boughtShare(state, world);
  record.goldLeft = state.gold;
  record.unspent = state.gold / Math.max(1, record.earned + world.content.economy.startGold);
  return record;
}

/** Building levels owned, the castle's two upgrades among them, as a share of all a land has to buy. */
export function boughtShare(state: GameState, world: World): number {
  const all = world.land.spots.length * 3 + 2;
  const owned = Object.values(state.buildings).reduce((sum, b) => sum + (b.spotId === CASTLE_SPOT ? b.level - 1 : b.level), 0);
  return owned / all;
}

/** Whether anything the strategy asks for is still not bought, affordable or not. */
function wantsMore(state: GameState, world: World, strategy: Strategy): boolean {
  return strategy.wishes(state, world).some((wish) => {
    const b = buildingAt(state, wish.spotId);
    if (!b) return world.spots.has(wish.spotId);
    return b.ruined || b.level < wish.level;
  });
}

/** Living enemies past the wall of their own lane: in the yard, whether the wall stands or not. */
export function enemiesInYard(state: GameState, world: World): number {
  let n = 0;
  for (const u of state.units) {
    if (u.side !== 'enemy' || u.hp <= 0 || !u.enemy) continue;
    const lane = world.lanes.get(u.enemy.lane);
    if (lane && u.enemy.progress > lane.wallAt) n += 1;
  }
  return n;
}

const isRam = (world: World, kind: string): boolean => world.content.units[kind]?.behaviour === 'ram';

/** The health of all the mills and mines that stand. */
export function farmHp(state: GameState, world: World): number {
  let sum = 0;
  for (const b of Object.values(state.buildings)) if (world.content.buildings[b.kind].economic && b.hp > 0) sum += b.hp;
  return sum;
}

/**
 * The watcher of one night: what `playGame` writes down of a bot's night, and what the reading of a
 * person's replay writes down of his — the same function, so that the two are measured alike. Made
 * right after the night has begun, with the gold that was in hand before it; `before` and `after` go
 * round every step of the night, `after` with the events of that step; `end` closes the record.
 */
export interface NightWatcher {
  record: NightRecord;
  before(state: GameState, world: World): void;
  after(state: GameState, world: World, events: readonly GameEvent[]): void;
  end(state: GameState): void;
}

export function watchNight(state: GameState, world: World, goldLeft: number): NightWatcher {
  const night: NightRecord = { night: state.day, result: 'held', seconds: 0, castle: 0, goldLeft, income: 0, lost: 0, kingFell: 0, unstuck: 0, gap: 0, peak: 0, idle: 0, wallsFell: 0, buildingsLost: 0, yard: 0, yardPeak: 0, castleLost: 0, ramsCame: 0, ramsKilled: 0, farmsLost: 0, farmHpLost: 0 };
  let steps = 0, empty = 0, farms = farmHp(state, world);
  return {
    record: night,
    before(s, w) {
      // The castle's health is read before the step that may end the night: the morning mends it.
      const castle = s.buildings[CASTLE_SPOT];
      night.castle = Math.max(0, castle.hp) / maxHp(s, w, castle);
    },
    after(s, w, events) {
      steps += 1;
      tallyEvents(w, night, events);
      // What the farms lost on this step; the morning's mending is not a loss.
      const left = farmHp(s, w);
      if (left < farms) night.farmHpLost = (night.farmHpLost ?? 0) + farms - left;
      farms = left;
      // A pause: nobody to fight, and the night is not over.
      const alive = s.units.reduce((n, u) => n + (u.side === 'enemy' ? 1 : 0), 0);
      night.peak = Math.max(night.peak, alive);
      empty = s.spawns.length > 0 && alive === 0 ? empty + 1 : 0;
      night.gap = Math.max(night.gap, empty / TICKS_PER_SECOND);
      if (empty > 0) night.idle += 1 / TICKS_PER_SECOND;
      const inYard = enemiesInYard(s, w);
      if (inYard > 0) night.yard += 1 / TICKS_PER_SECOND;
      night.yardPeak = Math.max(night.yardPeak, inYard);
    },
    end(s) {
      night.seconds = steps / TICKS_PER_SECOND;
      if (s.phase === 'night') night.result = 'hung';
      else if (s.phase === 'lost') { night.result = 'lost'; night.castle = 0; }
      night.castleLost = 1 - night.castle;
    },
  };
}

/** Writes down what the events since the last step say of the night. */
export function tally(state: GameState, world: World, night: NightRecord): void {
  tallyEvents(world, night, drainEvents(state));
}

function tallyEvents(world: World, night: NightRecord, events: readonly GameEvent[]): void {
  for (const e of events) {
    if (e.type === 'income') night.income += e.amount;
    else if (e.type === 'buildingDestroyed') {
      night.lost += 1;
      const kind = world.spots.get(e.spotId)?.kind;
      if (kind === 'wall') night.wallsFell += 1;
      if (kind !== undefined && world.content.buildings[kind].economic) night.farmsLost = (night.farmsLost ?? 0) + 1;
    } else if (e.type === 'nightEnded') night.buildingsLost = e.buildingsLost;
    else if (e.type === 'unitSpawned') { if (isRam(world, e.kind)) night.ramsCame += 1; }
    else if (e.type === 'unitDied') { if (isRam(world, e.kind)) night.ramsKilled += 1; }
    else if (e.type === 'kingFell') night.kingFell += 1;
    else if (e.type === 'unitUnstuck') night.unstuck += 1;
  }
}
