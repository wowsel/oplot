/**
 * What the game keeps between visits, under two keys of the browser's storage: the battle being
 * played, and what outlives battles (records, settings). Everything read is checked; a browser
 * without storage, or one that refuses to write, leaves the game playable without saves.
 */
import { fromSave, type Content, type GameState, type Loadout, type SaveV2 } from '../sim';
import { readStoredReplay, type StoredReplay } from './replays';
import { readStats, type BattleStats } from './stats';

export const BATTLE_KEY = 'oplot.battle';
export const META_KEY = 'oplot.meta';
/** The setting under which the first battle's lessons being over is kept. (The settings `difficulty:<land>` of the game with levels are left as they lie: nothing reads them.) */
export const TUTORIAL_SETTING = 'tutorialDone';

/** The part of the browser's storage the game uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * The version of what outlives battles. 2: the rules and the lands were made anew (plan 13), and the
 * records set under the old ones were dropped; the settings were kept.
 */
export const META_VERSION = 2;
/** The version of a stored battle. 2: the lands are wider and the rules new; a battle of version 1 cannot be played on. */
export const BATTLE_VERSION = 2;

export interface Meta {
  version: typeof META_VERSION;
  /** The best score on each land, by land id. */
  records: Record<string, number>;
  settings: Record<string, boolean | number | string>;
  /** The loadout of the last battle the player started from the screen of the loadout. Absent: he has never chosen one. */
  lastLoadout?: { perks: string[]; mutations: string[] };
  /** The perks each record was set with, by the record's key. A record of before this was kept has none. */
  recordPerks?: Record<string, string[]>;
  /** The mutations each record was set with, by the record's key; absent where there were none. */
  recordMutations?: Record<string, string[]>;
  /**
   * The lands won, by land id: written when a battle that is not the developer's ends in victory. A
   * key `land:level` is a victory of the game with levels, on a level above the first: it counts as
   * a victory on the land and is kept as it is.
   */
  won?: Record<string, true>;
  /**
   * The lands that are open whatever the ladder says: what a player of the game before the ladder
   * had open stays open. Always there once the meta has been read (`parseMeta` works it out once,
   * from the victories, where it was never written); a new player has none.
   */
  opened?: Record<string, true>;
}

/**
 * Before the ladder a victory on the first land opened every other land. The lands of that game, by
 * name — not «every land of the game's data»: a land added later is not opened by an old victory.
 */
export const BEFORE_LADDER = { first: 'greenford', rest: ['stonepass', 'serpentine'] } as const;

/**
 * A record above this was set by a victory: a lost battle scores at most a thousand for each of its
 * nine nights held (`lostAtMost` of the game's data; a test holds the two together). The victories
 * of before they were written down are told so.
 */
export const RECORD_PROVES_WIN = 9000;
/** The land of a record's key (`greenford`; `greenford:hard` of the game with levels). */
const landOfRecord = (key: string): string => key.split(':')[0];

/** A stored loadout holds no more ids than this, none longer than this: anything else is not a loadout. */
const LOADOUT_IDS = 16;
const LOADOUT_ID_LENGTH = 40;
const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= LOADOUT_IDS && v.every((id) => typeof id === 'string' && id.length <= LOADOUT_ID_LENGTH);

export const emptyMeta = (): Meta => ({ version: META_VERSION, records: {}, settings: {}, opened: {} });

/** A battle as it is stored: the game's own save, and whether the developer's tools have touched the battle. */
export interface StoredBattle {
  version: typeof BATTLE_VERSION;
  dev: boolean;
  save: SaveV2;
  /** What the battle is summed up by so far; absent in a battle stored before it was counted. */
  stats?: BattleStats;
  /** The level of the game with levels: absent or `normal` in a battle that can be played on; a battle on another level is of a game that is no more. */
  difficulty?: string;
  /** The record of the battle sent to the author: its number and how far it has got. Absent in a battle stored before there were records. */
  replay?: StoredReplay;
}

export type LoadedBattle =
  | { kind: 'none' }
  /** There was something under the key, and it was not a battle of this version of the game. It has been removed. */
  | { kind: 'broken' }
  /** There was a battle of an earlier version of the game: its land and rules are no more. It has been removed. */
  | { kind: 'outdated'; /** What of the earlier game it was played on that is no more: a level of difficulty. Absent: the lands and the rules themselves. */ gone?: 'level' }
  | { kind: 'ok'; state: GameState; dev: boolean; stats: BattleStats; replay?: StoredReplay | null };

/**
 * Where the record of a land is kept: under its id. The records of the game with levels set above
 * the first level lie under `land:level`; they are kept, written back as they are, and shown nowhere.
 */
export const recordKey = (landId: string): string => landId;

/** The levels of the game with levels above the first: a battle stored on one of them is a battle of a game that is no more. */
const GONE_LEVELS: readonly string[] = ['hard', 'nightmare'];

/** The browser's storage if it can be written to, otherwise null. */
export function openBrowserStorage(): StorageLike | null {
  try {
    const s = window.localStorage;
    const probe = 'oplot.probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads what was stored as the meta data, keeping every part that makes sense and dropping the rest. */
export function parseMeta(text: string | null): Meta {
  const meta = emptyMeta();
  if (text === null) return meta;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return meta;
  }
  if (!isObject(raw)) return meta;
  // Records set under the rules of an earlier version are not carried over: they could not be beaten fairly.
  if (raw.version === META_VERSION && isObject(raw.records)) {
    for (const [land, score] of Object.entries(raw.records)) {
      if (typeof score === 'number' && Number.isFinite(score) && score >= 0) meta.records[land] = Math.floor(score);
    }
  }
  if (isObject(raw.settings)) {
    for (const [key, value] of Object.entries(raw.settings)) {
      if (typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
        meta.settings[key] = value;
      }
    }
  }
  // Kept as it is written: whether the game still knows these perks is for whoever reads it to check.
  if (isObject(raw.lastLoadout) && isIdList(raw.lastLoadout.perks) && isIdList(raw.lastLoadout.mutations)) {
    meta.lastLoadout = { perks: [...raw.lastLoadout.perks], mutations: [...raw.lastLoadout.mutations] };
  }
  if (isObject(raw.recordPerks)) {
    for (const [key, perks] of Object.entries(raw.recordPerks)) {
      // Only beside a record that is there: the perks of a dropped record are dropped with it.
      if (Object.hasOwn(meta.records, key) && isIdList(perks)) (meta.recordPerks ??= {})[key] = [...perks];
    }
  }
  if (isObject(raw.recordMutations)) {
    for (const [key, ids] of Object.entries(raw.recordMutations)) {
      if (Object.hasOwn(meta.records, key) && isIdList(ids) && ids.length > 0) (meta.recordMutations ??= {})[key] = [...ids];
    }
  }
  if (isObject(raw.won)) {
    for (const [land, yes] of Object.entries(raw.won)) if (yes === true && land.length <= LOADOUT_ID_LENGTH) (meta.won ??= {})[land] = true;
  }
  // What was open before the ladder: written down by a game that knows the ladder, or worked out here, once, from the victories.
  if (isObject(raw.opened)) {
    for (const [land, yes] of Object.entries(raw.opened)) if (yes === true && land.length <= LOADOUT_ID_LENGTH) meta.opened![land] = true;
  } else if (wonLandsOf(meta).includes(BEFORE_LADDER.first)) {
    for (const land of BEFORE_LADDER.rest) meta.opened![land] = true;
  }
  return meta;
}

/** The lands won: those written down, and those whose stored record only a victory could have set. */
export function wonLandsOf(meta: Meta): string[] {
  // A victory on a level above the first is written under the key of that level's record: it is a victory on the land all the same.
  const won = new Set(Object.keys(meta.won ?? {}).map(landOfRecord));
  // A record set with mutations proves nothing: they multiply the score of a lost battle too.
  for (const [key, score] of Object.entries(meta.records)) {
    if (score > RECORD_PROVES_WIN && !(meta.recordMutations && Object.hasOwn(meta.recordMutations, key))) won.add(landOfRecord(key));
  }
  return [...won];
}

export class GameStorage {
  /** False once a write has failed, or when there was no storage to begin with. */
  private working: boolean;

  constructor(private readonly backend: StorageLike | null) {
    this.working = backend !== null;
  }

  get available(): boolean {
    return this.working;
  }

  private read(key: string): string | null {
    if (!this.backend) return null;
    try {
      return this.backend.getItem(key);
    } catch {
      this.working = false;
      return null;
    }
  }

  private write(key: string, value: string | null): boolean {
    if (!this.backend) return false;
    try {
      if (value === null) this.backend.removeItem(key);
      else this.backend.setItem(key, value);
      return true;
    } catch {
      this.working = false;
      return false;
    }
  }

  /**
   * The stored battle, checked by the game itself against its data. Anything that is not a battle is
   * removed; a battle on a level of the game with levels is removed as one of an earlier game.
   */
  loadBattle(content: Content): LoadedBattle {
    const text = this.read(BATTLE_KEY);
    if (text === null) return { kind: 'none' };
    let state: GameState | null = null;
    let dev = false;
    let stats = readStats(undefined);
    let outdated = false;
    let onLevel = false;
    let replay: StoredReplay | null = null;
    try {
      const raw: unknown = JSON.parse(text);
      const level = isObject(raw) && raw.difficulty !== undefined ? raw.difficulty : 'normal';
      outdated = isObject(raw) && typeof raw.version === 'number' && isObject(raw.save)
        && ((raw.version >= 1 && raw.version < BATTLE_VERSION) || (raw.version === BATTLE_VERSION && GONE_LEVELS.includes(level as string)));
      onLevel = isObject(raw) && raw.version === BATTLE_VERSION && GONE_LEVELS.includes(level as string);
      if (isObject(raw) && raw.version === BATTLE_VERSION && typeof raw.dev === 'boolean' && level === 'normal') {
        state = fromSave(raw.save, content);
        dev = raw.dev;
        stats = readStats(raw.stats);
        replay = readStoredReplay(raw.replay);
      }
    } catch {
      state = null;
    }
    if (outdated) state = null;
    if (!state) {
      this.write(BATTLE_KEY, null);
      return outdated ? (onLevel ? { kind: 'outdated', gone: 'level' } : { kind: 'outdated' }) : { kind: 'broken' };
    }
    return { kind: 'ok', state, dev, stats, replay };
  }

  /** The land of the stored battle, read without checking the battle: the scene is set up for it first. */
  savedLandId(): string | null {
    try {
      const raw: unknown = JSON.parse(this.read(BATTLE_KEY) ?? 'null');
      const land = isObject(raw) && isObject(raw.save) ? raw.save.landId : null;
      return typeof land === 'string' ? land : null;
    } catch {
      return null;
    }
  }

  /** Writes the battle down. False when it could not be written. */
  saveBattle(save: SaveV2, dev: boolean, stats?: BattleStats, replay: StoredReplay | null = null): boolean {
    const stored: StoredBattle = stats ? { version: BATTLE_VERSION, dev, save, stats } : { version: BATTLE_VERSION, dev, save };
    if (replay) stored.replay = replay;
    return this.write(BATTLE_KEY, JSON.stringify(stored));
  }

  clearBattle(): void {
    this.write(BATTLE_KEY, null);
  }

  loadMeta(): Meta {
    return parseMeta(this.read(META_KEY));
  }

  /** Keeps the score if it beats the record under `key` (see `recordKey`). Returns whether it was kept. */
  offerRecord(key: string, score: number, perks?: readonly string[], mutations?: readonly string[]): boolean {
    const meta = this.loadMeta();
    const best = Object.hasOwn(meta.records, key) ? meta.records[key] : 0;
    if (!(score > best)) return false;
    meta.records[key] = Math.floor(score);
    // With what the record was set: told beside it.
    if (perks) (meta.recordPerks ??= {})[key] = [...perks];
    else if (meta.recordPerks) delete meta.recordPerks[key];
    if (mutations && mutations.length > 0) (meta.recordMutations ??= {})[key] = [...mutations];
    else if (meta.recordMutations) delete meta.recordMutations[key];
    // A record that could not be written down is not announced: it would be gone on the next visit.
    return this.write(META_KEY, JSON.stringify(meta));
  }

  /** The lands the player has won, for `landOpen` and `mutationsOpen` of `unlocks.ts`. */
  wonLands(): string[] {
    return wonLandsOf(this.loadMeta());
  }

  /** The lands open whatever the ladder says (`Meta.opened`). */
  openedLands(): string[] {
    return Object.keys(this.loadMeta().opened ?? {});
  }

  /** Writes a victory on a land down. False when it could not be written. */
  markWon(landId: string): boolean {
    const meta = this.loadMeta();
    if (meta.won?.[landId] === true) return true;
    (meta.won ??= {})[landId] = true;
    return this.write(META_KEY, JSON.stringify(meta));
  }

  /** A setting the player made, or undefined when it was never made. */
  setting(key: string): boolean | number | string | undefined {
    const { settings } = this.loadMeta();
    return Object.hasOwn(settings, key) ? settings[key] : undefined;
  }

  /** Remembers a setting. False when it could not be written. */
  setSetting(key: string, value: boolean | number | string): boolean {
    const meta = this.loadMeta();
    meta.settings[key] = value;
    return this.write(META_KEY, JSON.stringify(meta));
  }

  /** The perks the record under `key` was set with; null when that was not kept. */
  recordMutations(key: string): string[] | null {
    const meta = this.loadMeta();
    return Object.hasOwn(meta.records, key) && meta.recordMutations && Object.hasOwn(meta.recordMutations, key) ? meta.recordMutations[key] : null;
  }

  recordPerks(key: string): string[] | null {
    const meta = this.loadMeta();
    return Object.hasOwn(meta.records, key) && meta.recordPerks && Object.hasOwn(meta.recordPerks, key) ? meta.recordPerks[key] : null;
  }

  /** The record under `key` (see `recordKey`). */
  record(key: string): number | null {
    const meta = this.loadMeta();
    return Object.hasOwn(meta.records, key) ? meta.records[key] : null;
  }

  /** What was last chosen on the screen of the loadout, unchecked against the game data; null when nothing was. */
  lastLoadout(): { perks: string[]; mutations: string[] } | null {
    return this.loadMeta().lastLoadout ?? null;
  }

  /** Remembers the loadout a battle was started with from the screen. False when it could not be written. */
  setLastLoadout(loadout: Loadout): boolean {
    const meta = this.loadMeta();
    meta.lastLoadout = { perks: [...loadout.perks], mutations: [...loadout.mutations] };
    return this.write(META_KEY, JSON.stringify(meta));
  }

}

/**
 * A save with another day or another amount of gold: how the developer's tools move a battle. The
 * nights not played are scored zero, so that the save stays one the game accepts.
 */
export function editSave(save: SaveV2, change: { day?: number; gold?: number }): SaveV2 {
  const out: SaveV2 = structuredClone(save);
  if (change.gold !== undefined) out.gold = Math.max(0, Math.floor(change.gold));
  if (change.day !== undefined) {
    out.day = Math.max(1, Math.floor(change.day));
    out.nightScores = out.nightScores.slice(0, out.day - 1);
    while (out.nightScores.length < out.day - 1) out.nightScores.push(0);
  }
  return out;
}
