/**
 * One battle being played: the only owner of its state. Commands go in through `dispatch`, time
 * through `tick`; what happened comes out to whoever listens.
 */
import {
  createGame, createWorld, drainEvents, issue, sealLog, startLog, step,
  type BattleLog, type Command, type CommandResult, type Content, type GameEvent, type GameState, type Loadout, type World,
} from '../sim';

/** Where everything that moves stood before the latest step, by id. */
export interface Snapshot {
  units: Map<number, { x: number; y: number }>;
  projectiles: Map<number, { x: number; y: number }>;
}

/** After these the battle by day is worth writing down: something the player paid for or arranged, or a new morning. */
const SAVE_ON = new Set<GameEvent['type']>(['built', 'upgraded', 'repaired', 'squadOrdered', 'dayStarted']);

export type EventListener = (events: readonly GameEvent[]) => void;

export class BattleSession {
  readonly world: World;
  readonly state: GameState;
  /** The journal of the stretch being played: it starts anew with the battle and every morning. */
  log: BattleLog;
  /** The journal of the stretch before, closed: kept for the developer to take out. */
  sealed: BattleLog | null = null;
  /** Positions before the latest step, for the picture to glide from. */
  readonly prev: Snapshot = { units: new Map(), projectiles: new Map() };
  private readonly spare: { x: number; y: number }[] = [];
  /** Called at the moments a battle is saved, always by day. The storage hooks in here. */
  onSaveMoment: ((session: BattleSession) => void) | null = null;
  /** Called with every command the game refused: the record of the battle keeps them apart from the journal. */
  onRefused: ((cmd: Command, reason: string, at: { day: number; phase: GameState['phase']; tick: number }) => void) | null = null;
  /** Called once when the battle is won or lost. */
  onEnd: ((session: BattleSession) => void) | null = null;

  private readonly listeners = new Set<EventListener>();

  /** A state read from a save comes with its own loadout; `loadout` is for a new battle, and is the empty one when left out. */
  constructor(content: Content, landId: string, seed: number, loaded?: GameState, loadout?: Loadout) {
    this.world = createWorld(content, landId);
    this.state = loaded ?? createGame(this.world, { seed, loadout });
    this.log = startLog(this.state);
  }

  get over(): boolean {
    return this.state.phase === 'won' || this.state.phase === 'lost';
  }

  onEvents(fn: EventListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** The only way to change the battle from outside. A refused command changes nothing and is not written down. */
  dispatch(cmd: Command): CommandResult {
    const at = { day: this.state.day, phase: this.state.phase, tick: this.state.tick };
    const result = issue(this.state, this.world, this.log, cmd);
    if (result.ok) this.deliver();
    else this.onRefused?.(cmd, result.reason, at);
    return result;
  }

  /** One step of the battle. */
  tick(): void {
    if (this.over) return;
    const { units, projectiles } = this.prev;
    this.remember(units, this.state.units);
    this.remember(projectiles, this.state.projectiles);
    step(this.state, this.world);
    this.deliver();
  }

  /**
   * Writes down where everything stands before the step. The points are kept from step to step:
   * the same ones are filled in again, and those of the gone wait for the next to come.
   */
  private remember(into: Map<number, { x: number; y: number }>, from: readonly { id: number; x: number; y: number }[]): void {
    for (const p of into.values()) if (this.spare.length < 512) this.spare.push(p);
    into.clear();
    for (const u of from) {
      const p = this.spare.pop() ?? { x: 0, y: 0 };
      p.x = u.x;
      p.y = u.y;
      into.set(u.id, p);
    }
  }

  private deliver(): void {
    const events = drainEvents(this.state);
    if (events.length === 0) return;
    let save = false;
    let ended = false;
    for (const e of events) {
      // Enemies are numbered from 1 every night, and in the morning everyone is put back in place:
      // an old position under the same number would send the picture gliding across the field.
      if (e.type === 'nightStarted' || e.type === 'dayStarted') {
        this.prev.units.clear();
        this.prev.projectiles.clear();
      }
      if (e.type === 'dayStarted') {
        sealLog(this.state, this.log);
        this.sealed = this.log;
        this.log = startLog(this.state);
      }
      if (e.type === 'battleEnded') ended = true;
      if (SAVE_ON.has(e.type)) save = true;
    }
    // Those who listen hear first: what they count is then in the save.
    for (const fn of [...this.listeners]) fn(events);
    if (save && this.state.phase === 'day') this.onSaveMoment?.(this);
    if (ended) this.onEnd?.(this);
  }
}
