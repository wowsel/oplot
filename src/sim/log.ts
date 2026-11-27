/**
 * The journal of a stretch of a battle: the state it starts from and every accepted command with
 * the moment it was given. Playing the journal back gives the same stretch, which is how a reported
 * fault is examined.
 *
 * The state of a battle is plain data, so the journal keeps a copy of it whole: it can start at any
 * moment, by day or by night. The game starts a new one at the beginning of a battle, every morning
 * and after every load: a loaded battle counts its steps from zero, so a journal cannot run across
 * a load.
 */
import type { Content } from './defs';
import { applyCommand, type Command, type CommandResult } from './commands';
import type { GameState, Phase } from './state';
import { step } from './step';
import { createWorld, type World } from './world';

export interface LogEntry {
  day: number;
  phase: Phase;
  tick: number;
  cmd: Command;
}

/** The moment the journal was closed and a digest of the whole state then; playing it back must arrive at the same. */
export interface LogOutcome {
  day: number;
  phase: Phase;
  tick: number;
  digest: string;
}

export interface BattleLog {
  /** The battle as it stood when the journal started, without the events not yet drained. */
  base: GameState;
  entries: LogEntry[];
  outcome: LogOutcome | null;
}

/** Starts a journal from the present moment. */
export function startLog(state: GameState): BattleLog {
  return { base: structuredClone({ ...state, events: [] }), entries: [], outcome: null };
}

/** Applies a command and, if it was accepted, writes it down. */
export function issue(state: GameState, world: World, log: BattleLog, cmd: Command): CommandResult {
  const at = { day: state.day, phase: state.phase, tick: state.tick };
  const result = applyCommand(state, world, cmd);
  if (result.ok) log.entries.push({ ...at, cmd: JSON.parse(JSON.stringify(cmd)) as Command });
  return result;
}

/** A short digest of the whole state, events aside: two states with the same digest are, for this purpose, the same. */
export function digestOf(state: GameState): string {
  const text = JSON.stringify({ ...state, events: [] });
  // FNV-1a, 32 bits.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Closes the journal with where the battle stands now, so that a replay can be checked against it. */
export function sealLog(state: GameState, log: BattleLog): void {
  log.outcome = { day: state.day, phase: state.phase, tick: state.tick, digest: digestOf(state) };
}

/**
 * Eyes on a journal as it is played back: called round every step and every command, with the state
 * as it then is. Whoever watches may drain the events; nothing else of the state is his to touch.
 */
export interface ReplayWatch {
  started?(state: GameState, world: World): void;
  beforeStep?(state: GameState, world: World): void;
  afterStep?(state: GameState, world: World): void;
  beforeCommand?(state: GameState, world: World, entry: LogEntry): void;
  afterCommand?(state: GameState, world: World, entry: LogEntry): void;
}

/** More steps than any stretch of a battle takes; a journal that needs more does not belong to this game. */
const MAX_STEPS = 2_000_000;

/**
 * Plays a journal back: takes a copy of its starting state, steps to the moment of each command
 * and applies it. A sealed journal is then played on to the moment it was sealed and checked
 * against what was written down there. Throws when the journal does not fit: the game's data have
 * changed since, or the journal is from another game. The starting state is taken on trust: a
 * journal is a tool of the developer, not something the game reads from a stranger.
 */
export function replay(content: Content, log: BattleLog, watch?: ReplayWatch): { state: GameState; world: World } {
  const state = structuredClone(log.base);
  const world = createWorld(content, state.landId);
  watch?.started?.(state, world);
  let steps = 0;
  const stepTo = (at: { day: number; phase: Phase; tick: number }): void => {
    while (state.day !== at.day || state.phase !== at.phase || state.tick !== at.tick) {
      const over = state.phase === 'won' || state.phase === 'lost';
      if (over || steps >= MAX_STEPS) {
        throw new Error(`the journal does not fit the battle at day ${at.day}, ${at.phase}, step ${at.tick}`);
      }
      watch?.beforeStep?.(state, world);
      step(state, world);
      steps += 1;
      watch?.afterStep?.(state, world);
    }
  };
  for (const e of log.entries) {
    stepTo(e);
    watch?.beforeCommand?.(state, world, e);
    const result = applyCommand(state, world, e.cmd);
    if (result.ok) watch?.afterCommand?.(state, world, e);
    if (!result.ok) throw new Error(`the journal's command was refused at day ${e.day}, step ${e.tick}: ${result.reason}`);
  }
  if (log.outcome) {
    const { day, phase, tick, digest } = log.outcome;
    stepTo(log.outcome);
    if (digestOf(state) !== digest) throw new Error(`the journal played out differently by day ${day}, ${phase}, step ${tick}`);
  }
  return { state, world };
}
