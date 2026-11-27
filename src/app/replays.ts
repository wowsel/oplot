/**
 * The record of a battle as it is sent to the author of the game: an envelope round the journal the
 * session already keeps. A battle is sent a stretch at a time — a day and its night, each closed
 * journal by itself — every morning and at the end; a battle taken up again after a load starts a
 * new stretch, for a journal cannot run across a load.
 *
 * Nothing here may trouble the game: every write to the storage and every word to the network is
 * tried and, failing, forgotten. The queue of what could not be sent lives under a key of its own
 * and never goes through the storage of the game, whose first refused write switches the saves off.
 */
import {
  sealLog, type BattleLog, type Command, type Content, type GameEvent, type GameState, type Loadout, type LogEntry, type LogOutcome, type Phase,
} from '../sim';
import type { BattleSession } from './session';
import type { StorageLike } from './storage';

/** A command of the king's walk, written short: [day, 0 by day and 1 by night, step, x, y]. Everything else is a whole entry. */
export type PackedEntry = LogEntry | [number, 0 | 1, number, number, number];
export interface PackedLog { base: GameState; entries: PackedEntry[]; outcome: LogOutcome | null }

/**
 * A moment of the stretch by the clock on the wall, in ms since the stretch began: the pause and the
 * pace (`value`: 2 while the night runs twice as fast), the night's beginning and end (`day`: which
 * night), the page hidden and shown again, the battle taken up after a load, the player leaving.
 */
export interface ReplayMark {
  atMs: number;
  kind: 'paused' | 'resumed' | 'speed' | 'nightStart' | 'nightEnd' | 'continued' | 'left' | 'hidden' | 'shown';
  value?: number;
  day?: number;
}
export interface ReplayRefused { day: number; phase: Phase; tick: number; cmd: Command; reason: string }

export interface ReplayEnvelope {
  v: 1;
  battleId: string;
  clientId: string;
  nick?: string;
  /** The git commit the game was built from; 'unknown' in a build that was not told. */
  commit: string;
  /** The fingerprint of the game's data, as tests/proof counts it. */
  content: string;
  landId: string;
  seed: number;
  /** Always `normal`: the game has no levels. The field stays — whoever receives the records asks for it, and the records of the game with levels carry `hard` and `nightmare` in it. */
  difficulty: string;
  loadout: Loadout;
  /** The developer's tools have touched the battle: its state may have changed past the commands. */
  dev: boolean;
  startedAt: string;
  device: { w: number; h: number; touch: boolean };
  /** The number of this stretch within the battle, from nought. */
  segment: number;
  /** How many times the battle was taken up again after a load. */
  reloads: number;
  /** The journal of the stretch; null in the small note of a player who left, and when it was too long to send. */
  log: PackedLog | null;
  refused: ReplayRefused[];
  marks: ReplayMark[];
  /** The scores of the nights so far, as the result shows them. */
  nights: number[];
  /** The stretch is not whole: the player left in the middle of it. */
  partial?: true;
  /** The journal was too long and is left out. */
  truncated?: true;
  end?: { result: 'won' | 'lost' | 'surrendered'; day: number; total: number };
}

/** What of a record is kept with the saved battle: enough to go on with the same record after a load. */
export interface StoredReplay { battleId: string; segment: number; reloads: number; startedAt: string }

const HEX32 = /^[0-9a-f]{32}$/;
export function readStoredReplay(raw: unknown): StoredReplay | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Partial<StoredReplay>;
  const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100_000;
  if (typeof r.battleId !== 'string' || !HEX32.test(r.battleId) || !count(r.segment) || !count(r.reloads)) return null;
  return { battleId: r.battleId, segment: r.segment, reloads: r.reloads, startedAt: typeof r.startedAt === 'string' ? r.startedAt.slice(0, 40) : '' };
}

export function packLog(log: BattleLog): PackedLog {
  return {
    base: log.base,
    entries: log.entries.map((e): PackedEntry => (e.cmd.type === 'move' && (e.phase === 'day' || e.phase === 'night')
      ? [e.day, e.phase === 'night' ? 1 : 0, e.tick, e.cmd.x, e.cmd.y] : e)),
    outcome: log.outcome,
  };
}

export function unpackLog(packed: PackedLog): BattleLog {
  return {
    base: packed.base,
    entries: packed.entries.map((e): LogEntry => (Array.isArray(e)
      ? { day: e[0], phase: e[1] === 1 ? 'night' : 'day', tick: e[2], cmd: { type: 'move', x: e[3], y: e[4] } } : e)),
    outcome: packed.outcome,
  };
}

/** The fingerprint of the game's data: the same count as `contentPrint` of tests/proof (the modifiers and the loadout's rules aside). */
export function contentPrint(content: Content): string {
  const { mods: _mods, economy, ...rest } = content;
  const { loadoutLimits: _limits, defaultLoadout: _default, ...plainEconomy } = economy as Content['economy'] & { loadoutLimits?: unknown; defaultLoadout?: unknown };
  const text = JSON.stringify({ ...rest, economy: plainEconomy });
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function randomHex(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  try {
    crypto.getRandomValues(buf);
  } catch {
    for (let i = 0; i < bytes; i += 1) buf[i] = Math.floor(Math.random() * 256);
  }
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- the sending ---------- */

/** How a sending went: taken; to be tried later (no answer, the door's password, a fault of the server); or never to be taken. */
export type Sent = 'ok' | 'later' | 'drop';
export type Post = (body: string, keepalive: boolean) => Promise<Sent>;

/** Reads an answer's status as the fate of what was sent. */
export function fateOf(status: number): Sent {
  if (status >= 200 && status < 300) return 'ok';
  // Too long, or not a record by the receiver's lights: sending it again changes nothing.
  if (status === 400 || status === 413 || status === 415) return 'drop';
  return 'later';
}

/**
 * The browser's own sending. The request goes to the page's own origin with the browser's usual
 * credentials, so the password at the door is carried as for the page itself; the address is built
 * from the origin alone — a page opened with a name and a password in its address would make a
 * relative one throw.
 */
export const browserPost: Post = async (body, keepalive) => {
  try {
    const url = new URL('/api/replays', window.location.origin);
    const reply = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive, credentials: 'same-origin' });
    return fateOf(reply.status);
  } catch {
    return 'later';
  }
};

/** The settings of the player: whether records are sent (yes unless switched off), and the name he gives himself. */
export const REPLAYS_SETTING = 'replays';
export const NICK_SETTING = 'nick';
export const QUEUE_KEY = 'oplot.replays';
/** The queue holds at most this many characters of records; the oldest give way. */
export const QUEUE_LIMIT = 1_000_000;
/** A record longer than this is sent without its journal. */
export const BODY_LIMIT = 480_000;
const BACKOFF_MS = [15_000, 60_000, 300_000, 900_000];

interface Kept { clientId: string; queue: string[] }

/** The queue of records not yet taken, and the number of this browser: under a key of their own, every access tried. */
export class ReplayOutbox {
  private kept: Kept;
  private busy = false;
  private fails = 0;
  private notBefore = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private warned = false;

  constructor(
    private readonly storage: StorageLike | null,
    private readonly post: Post,
    private readonly now: () => number = Date.now,
    private readonly later: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = (fn, ms) => setTimeout(fn, ms),
  ) {
    this.kept = this.read();
    if (!HEX32.test(this.kept.clientId)) {
      this.kept.clientId = randomHex();
      this.write();
    }
  }

  get clientId(): string {
    return this.kept.clientId;
  }

  get waiting(): number {
    return this.kept.queue.length;
  }

  private read(): Kept {
    try {
      const raw: unknown = JSON.parse(this.storage?.getItem(QUEUE_KEY) ?? 'null');
      if (typeof raw === 'object' && raw !== null) {
        const r = raw as Partial<Kept>;
        const queue = Array.isArray(r.queue) ? r.queue.filter((x): x is string => typeof x === 'string') : [];
        return { clientId: typeof r.clientId === 'string' ? r.clientId : '', queue };
      }
    } catch { /* nothing kept, or nothing readable */ }
    return { clientId: '', queue: [] };
  }

  private write(): void {
    try {
      this.storage?.setItem(QUEUE_KEY, JSON.stringify(this.kept));
    } catch {
      // No room: the number of the browser is kept, the queue lives in memory only.
      try { this.storage?.setItem(QUEUE_KEY, JSON.stringify({ clientId: this.kept.clientId, queue: [] })); } catch { /* not even that */ }
    }
  }

  /** Puts a record in the queue and tries to send what waits. */
  add(body: string): void {
    this.kept.queue.push(body);
    let size = this.kept.queue.reduce((n, b) => n + b.length, 0);
    while (this.kept.queue.length > 1 && size > QUEUE_LIMIT) size -= this.kept.queue.shift()!.length;
    this.write();
    void this.flush();
  }

  /** Forgets everything that waits. */
  clear(): void {
    this.kept.queue = [];
    this.write();
  }

  /** Sends what waits, the oldest first; stops at the first that is not taken, and tries once more after a while. */
  async flush(): Promise<void> {
    if (this.busy || this.kept.queue.length === 0 || this.now() < this.notBefore) return;
    this.busy = true;
    try {
      while (this.kept.queue.length > 0) {
        const body = this.kept.queue[0];
        let fate: Sent;
        try { fate = await this.post(body, false); } catch { fate = 'later'; }
        if (fate === 'later') {
          const wait = BACKOFF_MS[Math.min(this.fails, BACKOFF_MS.length - 1)];
          this.fails += 1;
          this.notBefore = this.now() + wait;
          // One more try by itself; after that, the next record or the next visit brings the next.
          if (this.timer === undefined && this.fails === 1) {
            this.timer = this.later(() => { this.timer = undefined; void this.flush(); }, wait + 50);
          }
          return;
        }
        if (fate === 'drop' && !this.warned) {
          this.warned = true;
          console.warn('Оплот: запись партии не принята и отброшена.');
        }
        this.fails = 0;
        // Whatever was added meanwhile is behind it: the first is the one that was sent.
        if (this.kept.queue[0] === body) this.kept.queue.shift();
        this.write();
      }
    } finally {
      this.busy = false;
    }
  }

  /** A small note sent at once, as the page goes away; not queued. */
  note(body: string): void {
    try {
      void this.post(body, true).catch(() => {});
    } catch { /* the page is going: nothing to do */ }
  }
}

/* ---------- the recording ---------- */

export interface RecorderOptions {
  outbox: ReplayOutbox;
  commit: string;
  /** Whether records are sent at all: the player's switch, and the page (none from the developer's, unless asked). */
  enabled(): boolean;
  nick(): string;
  device(): { w: number; h: number; touch: boolean };
  now?: () => number;
}

/** What every record says of its level (see `ReplayEnvelope.difficulty`). */
export const REPLAY_LEVEL = 'normal';

interface Running {
  session: BattleSession;
  dev: () => boolean;
  info: StoredReplay;
  since: number;
  marks: ReplayMark[];
  refused: ReplayRefused[];
  /** The night being fought, by its day; null by day. */
  night: number | null;
  done: boolean;
  stop: () => void;
}

const MARKS_LIMIT = 2000;
const REFUSED_LIMIT = 500;

export class ReplayRecorder {
  private run: Running | null = null;
  private readonly now: () => number;

  constructor(private readonly opts: RecorderOptions) {
    this.now = opts.now ?? Date.now;
  }

  /** What to keep with the saved battle; null when no battle is being recorded. */
  get stored(): StoredReplay | null {
    return this.run ? { ...this.run.info } : null;
  }

  /**
   * A battle begins, or is taken up again from a save: `kept` is what was stored with it. A battle
   * read from a save without it (an older save) is recorded as a new one from here on.
   */
  begin(session: BattleSession, dev: () => boolean, kept: StoredReplay | null): void {
    this.run?.stop();
    const now = this.now();
    const info: StoredReplay = kept
      ? { battleId: kept.battleId, segment: kept.segment + 1, reloads: kept.reloads + 1, startedAt: kept.startedAt }
      : { battleId: randomHex(), segment: 0, reloads: 0, startedAt: new Date(now).toISOString() };
    const run: Running = { session, dev, info, since: now, marks: [], refused: [], night: null, done: false, stop: () => {} };
    if (kept) run.marks.push({ atMs: 0, kind: 'continued' });
    run.stop = session.onEvents((events) => this.heard(run, events));
    session.onRefused = (cmd, reason, at) => {
      if (run.refused.length < REFUSED_LIMIT) run.refused.push({ ...at, cmd: JSON.parse(JSON.stringify(cmd)) as Command, reason });
    };
    this.run = run;
    // What waited from an earlier visit goes now.
    if (this.opts.enabled()) void this.opts.outbox.flush();
  }

  mark(kind: ReplayMark['kind'], value?: number): void {
    const run = this.run;
    if (!run || run.done || run.marks.length >= MARKS_LIMIT) return;
    run.marks.push(value === undefined ? { atMs: this.now() - run.since, kind } : { atMs: this.now() - run.since, kind, value });
  }

  /** The night begins or ends: the pause and the pace between the two marks are that night's. */
  private night(run: Running, kind: 'nightStart' | 'nightEnd', day: number): void {
    if (kind === 'nightStart') run.night = day;
    else if (run.night === null) return;
    else run.night = null;
    run.marks.push({ atMs: this.now() - run.since, kind, day });
  }

  private heard(run: Running, events: readonly GameEvent[]): void {
    if (run !== this.run || run.done) return;
    for (const e of events) {
      if (e.type === 'nightStarted') this.night(run, 'nightStart', e.day);
      if (e.type === 'nightEnded') this.night(run, 'nightEnd', e.day);
      // A night the castle fell in tells of no end of its own.
      if (e.type === 'battleEnded' && run.night !== null) this.night(run, 'nightEnd', run.night);
      // The session has just closed the journal of the day and the night before this morning.
      if (e.type === 'dayStarted' && run.session.sealed) this.send(run, run.session.sealed, {});
      if (e.type === 'battleEnded') {
        const { state } = run.session;
        sealLog(state, run.session.log);
        const total = state.nightScores.reduce((a, b) => a + b, 0);
        this.send(run, run.session.log, { end: { result: state.phase === 'won' ? 'won' : 'lost', day: state.day, total } });
        run.done = true;
      }
    }
  }

  /** The player gave the battle up, or left it for the lands: what there is of the stretch goes as it stands. */
  left(surrendered: boolean): void {
    const run = this.run;
    if (!run || run.done) return;
    const { state } = run.session;
    this.mark('left');
    // A copy is closed: the session's own journal goes on if the battle does.
    if (run.night !== null) this.night(run, 'nightEnd', run.night);
    const log: BattleLog = { ...run.session.log, entries: [...run.session.log.entries], outcome: null };
    sealLog(state, log);
    const total = state.nightScores.reduce((a, b) => a + b, 0);
    this.send(run, log, surrendered ? { end: { result: 'surrendered', day: state.day, total } } : { partial: true }, false);
    run.done = true;
    run.stop();
    this.run = null;
  }

  /** The page is going away in the middle of a battle: a small note, sent as the browser allows at such a moment. */
  pageHidden(): void {
    const run = this.run;
    if (!run || run.done || !this.opts.enabled()) return;
    const note = this.envelope(run, null, { partial: true });
    note.marks = [{ atMs: this.now() - run.since, kind: 'left' }];
    note.refused = [];
    this.opts.outbox.note(JSON.stringify(note));
  }

  private envelope(run: Running, log: BattleLog | null, extra: Pick<ReplayEnvelope, 'end' | 'partial'>): ReplayEnvelope {
    const { state, world } = run.session;
    const nick = this.opts.nick().trim().slice(0, 24);
    return {
      v: 1,
      battleId: run.info.battleId,
      clientId: this.opts.outbox.clientId,
      ...(nick ? { nick } : {}),
      commit: this.opts.commit,
      content: contentPrint(world.content),
      landId: state.landId,
      seed: state.seed,
      difficulty: REPLAY_LEVEL,
      loadout: { perks: [...state.loadout.perks], mutations: [...state.loadout.mutations] },
      dev: run.dev(),
      startedAt: run.info.startedAt,
      device: this.opts.device(),
      segment: run.info.segment,
      reloads: run.info.reloads,
      log: log ? packLog(log) : null,
      refused: run.refused,
      marks: run.marks,
      nights: [...state.nightScores],
      ...extra,
    };
  }

  private send(run: Running, log: BattleLog, extra: Pick<ReplayEnvelope, 'end' | 'partial'>, next = true): void {
    try {
      if (this.opts.enabled()) {
        let body = JSON.stringify(this.envelope(run, log, extra));
        if (body.length > BODY_LIMIT) body = JSON.stringify({ ...this.envelope(run, null, extra), refused: [], truncated: true });
        this.opts.outbox.add(body);
      }
    } catch { /* a record that cannot be made is not made */ }
    // The next stretch, whether this one went or not: the numbers say what is missing.
    if (next) run.info.segment += 1;
    run.marks = [];
    run.refused = [];
    run.since = this.now();
  }
}
