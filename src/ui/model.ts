/**
 * What the panels need from the game. The interface knows the game only through this: it reads
 * the state, redraws when told, and asks for things to be done.
 */
import type { Pick, PickInput, PickRules } from './loadout/pick';
import type { GateFace } from './hud/gates';
import type { Surge } from './hud/surges';
import type { BuildingKind, Command, GameState, Level, World } from '../sim';

export interface UiToast {
  id: number;
  text: string;
}

export interface UiMorning {
  night: number;
  score: number;
  income: number;
  kingFalls: number;
  fallPenalty: number;
  buildingsLost: number;
  buildingPenalty: number;
  /** What the perks gave or took this morning, each by its id: apart from the income of the buildings. */
  byPerk?: readonly { modId: string; amount: number; note?: string }[];
  /** The roads that open on the night to come, and whether what is built reaches each. Absent: none. */
  roads?: readonly { gateId: string; reached: boolean }[];
  /** Those that fly come for the first time on this land on the night to come, by a way of their own. */
  flights?: boolean;
}

export interface UiView {
  card: string | null;
  cardSide: 'left' | 'right';
  /** Spot ids of the chosen squads' barracks. */
  selection: readonly string[];
  paused: boolean;
  toast: UiToast | null;
  nightHold: boolean;
  morning: UiMorning | null;
  cameraFree: boolean;
  /** Whether the list of tonight's enemies is unfolded. */
  scoutOpen: boolean;
  /** The picture was lost by the video card and is being made again. */
  restoring: boolean;
  /** The pictures of the battle are still coming: how much of them is here, in hundredths; null when none is waited for. */
  loading: number | null;
  /** The banner a night opens with, while it is shown. */
  banner: { night: number; title: string; line: string; warn?: readonly string[] } | null;
  /** «Как играть» is open. */
  help: boolean;
  /** What has just happened (a wall fell, a squad is gone), while it is said. */
  news: UiToast | null;
  /** A word of advice by day, said once and left up for a while. */
  advice?: { id: number; text: string } | null;
  /** The notes over every building are shown. */
  info?: boolean;
}

/** The line of the first battle's lessons shown now, and the gate of the first night it speaks of. */
export interface UiTutor {
  step: 'build' | 'king' | 'night' | 'ability' | 'morning' | 'scouts' | 'barracks' | 'order' | 'losses' | 'upgrade' | 'end';
  gate: string;
  /** The lesson of the upgrades marks a building whose card says when the upgrade pays back. */
  pays?: boolean;
}

/** The joystick as it is shown: where it was put down and how far it is pushed, in points of the field. */
export interface StickView {
  ox: number;
  oy: number;
  x: number;
  y: number;
}

/** How a finished battle stands against the land's record. */
export interface UiRecord {
  best: number | null;
  isNew: boolean;
  /** The perks the record was set with; null or absent when that is not known. */
  perks?: readonly string[] | null;
  /** The mutations it was set with; null or absent when there were none. */
  mutations?: readonly string[] | null;
  /** This victory opened the next land of the ladder: its id. Absent: it opened none. */
  landOpened?: string | null;
}

/** A picture of the art: where it lies, and its size in points. */
export interface UiPicture {
  url: string;
  w: number;
  h: number;
  /** The picture is borrowed from another variant of the building: a badge of this colour and letter says so. */
  badge?: { color: string; letter: string };
}

/** The pictures the panels show. Null where the art has none: the panel then does without. */
export interface UiArt {
  building(kind: BuildingKind, variantId: string | null, level: Level): UiPicture | null;
  unit(kind: string): UiPicture | null;
  /** A small painted picture by its name in the art (`perk.<id>`, `group.<id>`); null when the art has none, and the panel draws its own. */
  icon?(key: string): UiPicture | null;
  /** The painted ground of the first land, once it has loaded: the lands screen lies on it. */
  readonly ground: string | null;
  /** The painted ground of a land, for its card. */
  landGround(landId: string): string | null;
}

/** What a battle is summed up by, besides its score. */
export interface UiStats {
  slain: number;
  gold: number;
  built: number;
  upgraded: number;
  kingFalls: number;
  hardest: { night: number; castleLeft: number } | null;
  /** What each night's score was made of, by night; null where the night was not seen to its end. */
  nights?: readonly ({ score: number; held: number; kingFalls: number; fallPenalty: number; buildingsLost: number; buildingPenalty: number } | null)[];
}

/** The sound as the pause shows it. */
export interface UiSound {
  /** 0…1. */
  music: number;
  sfx: number;
  muted: boolean;
  /** Whether a phone shakes at the hard moments; null where it cannot. */
  vibration: boolean | null;
}

/** How much of the air of the scene is drawn. */
export type UiQuality = 'full' | 'reduced';

export const NO_PICTURES: UiArt = { building: () => null, unit: () => null, ground: null, landGround: () => null };

/** A battle, as the panels see it. */
export interface UiModel {
  /** Calls back whenever something the panels show has changed. Returns the function that stops it. */
  subscribe(fn: () => void): () => void;
  /** The battle being played. A new battle is a new object. */
  readonly state: GameState;
  readonly world: World;
  readonly view: UiView;
  /** Milliseconds the night button has to be held. */
  readonly holdMs: number;
  /** The player uses a touch screen: there is a joystick and no keyboard to explain. */
  readonly touch: boolean;
  /** The developer's tools have touched this battle: it sets no record. */
  readonly devBattle: boolean;
  readonly record: UiRecord;
  readonly art: UiArt;
  /** Whether a battle left now can be taken up again from the lands. */
  readonly canResume: boolean;
  /** Shows the whole land: the look a day opens with on a phone. */
  overview(): void;
  /** Shows the notes over every building, or puts them away: the button of a phone. */
  toggleInfo(): void;
  /** Where the top of a building spot is on the page, in points: a note stands on it. Null for no such spot. */
  placeOf(spotId: string): { x: number; y: number } | null;
  readonly quality: UiQuality;
  /** Switches between all of the pictures of the air and the few a slow machine can afford. */
  toggleQuality(): void;
  readonly stats: UiStats;
  /** The surges of this night, or by day of the night to come: who comes when and through which gate. */
  readonly surges: readonly Surge[];
  /** The gates of the land as the player is told of them: side, arrow, name, colour. */
  readonly gates: readonly GateFace[];
  /** Makes a gate's mark on the field beat for a moment: the eye is led from the list to the place. */
  pulseGate(gateId: string): void;
  /** The volumes; null where the game has no sound. */
  readonly sound: UiSound | null;
  setVolume(which: 'music' | 'sfx', value: number): void;
  toggleMute(): void;
  toggleVibration(): void;
  /** Whether the night is hurried, twice as fast. */
  readonly fast: boolean;
  toggleFast(): void;
  /** Gives a command; a refusal is told to the player. True when the command was accepted. */
  act(cmd: Command): boolean;
  closeCard(): void;
  /** The button that starts the night went down or up. */
  holdNight(down: boolean): void;
  ability(): void;
  toKing(): void;
  setPaused(paused: boolean): void;
  dismissMorning(): void;
  /** A tap on a squad's badge chooses it, a second tap lets it go; `'all'` does the same with every squad. */
  pickSquad(which: string | 'all'): void;
  toggleScout(): void;
  /** The kinds of enemy that come tonight and are new to this player: the scouts' list says a word of each. Left out: none. */
  readonly fresh?: readonly string[];
  /** After a battle lost by a player who has never won: through which gate most enemies came on the last night, and what fell first. Null otherwise. */
  readonly lostAdvice?: { gateId: string | null; first: { kind: BuildingKind; variantId: string | null } | null } | null;
  /** Calls back with the joystick whenever it moves; null when it is let go. */
  onStick(fn: (stick: StickView | null) => void): () => void;
  /** Starts a new battle on the same land. */
  restart(): void;
  /** Whether an empty loadout is named («без перков»): only where the loadouts are open. Left out: not named. */
  readonly loadoutNamed?: boolean;
  /** The lessons of the first battle: the line to show now, if any. */
  readonly tutorial: UiTutor | null;
  skipTutorial(): void;
  /** «Как играть»: opened from the lands or the pause; the battle stays as it was (paused, if it was). */
  openHelp(): void;
  closeHelp(): void;
  /** Gives the battle up and goes back to the lands. */
  surrender(): void;
  /** Leaves for the lands. An unfinished battle stays as it was last written down, to be continued. */
  toLands(): void;
  toggleFullscreen(): void;
}

/** The developer's tools. */
export interface DevModel {
  readonly speed: number;
  readonly invulnerable: boolean;
  setSpeed(times: number): void;
  setInvulnerable(on: boolean): void;
  /** Both work by day only; false when refused. */
  jumpToDay(day: number): boolean;
  giveGold(amount: number): boolean;
  /** Frames a second, and the milliseconds the latest step took. */
  readout(): { fps: number; stepMs: number };
  /** Hands the journals of the battle to the browser as a file. */
  exportLog(): void;
}

export interface UiLand {
  id: string;
  /** The land's place in the ladder of lands, from 1, and how many lands there are. Absent: not told. */
  step?: number;
  steps?: number;
  /** The land's record. */
  record: number | null;
  /** The perks that record was set with; null or absent when that is not known. */
  recordPerks?: readonly string[] | null;
  /** The mutations that record was set with; null or absent when there were none. */
  recordMutations?: readonly string[] | null;
  /** Where the castle stands, as a share of the land's width and height: the card's picture is centred on it. */
  castleAt: { x: number; y: number; aspect: number };
  /** Not to be played yet: shown closed, with no way into battle. */
  soon?: boolean;
  /** The land that must be won before this one opens — the one before it in the ladder; null or absent for a land that is open. */
  lockedBy?: string | null;
  /** A land of the march: the enemy walks to the castle and looks at nothing on its way. */
  march?: boolean;
  /** On this land infantry at its posts holds enemies on the road. */
  holding?: boolean;
}

/** The screen of the loadout, while it is open. */
export interface LoadoutModel {
  readonly landId: string;
  /** The perks that change nothing on this land: marked so, and none forbidden. Absent: none. */
  readonly idle?: readonly string[];
  /** The perks that take another form on this land (a land of the march): their words for it are shown in place of the usual ones. Absent: none. */
  readonly marchForms?: readonly string[];
  readonly rules: PickRules;
  readonly pick: Pick;
  /** The player sees this screen for the first time: a word says that what is picked may be played at once. Left out: not so. */
  readonly intro?: boolean;
  act(input: PickInput): void;
  /** Into battle with what is chosen. */
  start(): void;
  /** Back to the lands; nothing is changed. */
  back(): void;
}

/** The whole game, as the panels see it. */
export interface MenuModel {
  subscribe(fn: () => void): () => void;
  readonly screen: 'lands' | 'loadout' | 'battle';
  /** The screen of the loadout, while it is open. */
  readonly choosing: LoadoutModel | null;
  /** The way to a new battle: opens the screen of the loadout or, where there is none, starts the battle at once. */
  choose(landId: string): void;
  /** Whether the loadouts are open on this page: «Как играть» tells of the perks then. */
  readonly loadoutsOpen: boolean;
  readonly battle: UiModel;
  readonly lands: readonly UiLand[];
  /** A battle waiting to be continued. */
  readonly saved: { landId: string; day: number } | null;
  /** Things the player should be told once: no storage, a save that could not be read. */
  readonly notices: readonly string[];
  readonly art: UiArt;
  play(landId: string, how: 'new' | 'continue'): void;
  toggleFullscreen(): void;
  readonly dev: DevModel | null;
  /** The records of battles sent to the author: whether they are sent, and the name the player gives himself. Absent where nothing is ever sent. */
  readonly replays?: UiReplays | null;
}

export interface UiReplays {
  readonly on: boolean;
  readonly nick: string;
  setOn(on: boolean): void;
  setNick(nick: string): void;
}
