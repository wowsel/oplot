/**
 * A battle on the screen: the session, the scene, the input and the panels, tied together. The
 * scene and the panels do not know each other; what one needs from the other goes through here.
 */
import type { Hints } from './hints';
import type { BuildingKind as SpotKind } from '../sim';
import { STR } from '../ui/strings';
import { manReachAt, reachAt, soldierAt, spotAt, type ManHit } from '../input/hit';
import { listenToKeys } from '../input/keyboard';
import { listenToField, readTap } from '../input/pointer';
import {
  CASTLE_SPOT, KING_ID, buildingAt, footprintOf, kingOf, maxHp,
  type Command, type Content, type GameEvent, type GameState, type Loadout, type World,
} from '../sim';
import { LOAN } from '../content/perks/loan';
import { bannerText } from '../ui/hud/banner';
import { flightsTonight, newRoads } from '../ui/hud/roads';
import { gateFace, gateFaces, type GateFace } from '../ui/hud/gates';
import { comingSurges, groupSpawns, surgeStatus, type Surge } from '../ui/hud/surges';
import { buildOffer, upgradeOffer } from '../ui/cards/info';
import { economyOver } from '../ui/cards/payback';
import { pick, scoutByGate, squadBadges } from '../ui/hud/squads';
import { FrameWatch, type Quality } from '../view/mood';
import type { StickView, UiArt, UiModel, UiRecord, UiSound, UiTutor, UiView } from '../ui/model';
import { REJECT, UI } from '../ui/strings';
import type { BattleView } from '../view/battleView';
import type { GameAudio } from './audio';
import { confirmTarget } from './decide';
import { HitStop, kingLanded } from './hitstop';
import { Peek } from './peek';
import { NEWS_MS, NEWS_WAITING, newsOf, squadsAlive, type NewsItem } from './news';
import type { Ear } from './sounds';
import { StatsCounter, type BattleStats } from './stats';
import { recordable } from './loadout';
import { createFrameTimer, createStepClock } from './loop';
import { BattleSession } from './session';
import { Store } from './store';
import {
  BANNER_MS, MORNING_MS as TUTOR_MORNING_MS, NEAR_CELLS, finished, guideBarracks, guidePass, guideTower, inPlaque, lineOf, next as nextLesson, startOf,
  type Tutor, type TutorFacts, type TutorInput,
} from './tutorial';
import { uiNeed } from './uiEvents';

/** The night starts when its key or button has been held this long. */
export const NIGHT_HOLD_MS = 500;
const TOAST_MS = 2600;
/** How long the advice of a day stays up. */
const ADVICE_MS = 12_000;
const MORNING_MS = 6000;
/** By night the panels are told of changes no more often than every this many steps. */
const UI_EVERY_TICKS = 6;
/** How fast the night goes when the player hurries it. */
export const FAST = 2;
/** The phone shakes for a blow at the castle no oftener than this. */
const SHAKE_EVERY_MS = 500;
const VIBRATION = 'vibration';

export interface BattleOptions {
  /** The game's data. */
  content: Content;
  landId: string;
  stage: HTMLElement;
  view: BattleView;
  /** The player uses a touch screen: what the game takes the device for when it opens. */
  touch: boolean;
  /** Whether a battle left now can be taken up again: there is a storage to keep it in. */
  canResume(): boolean;
  /** Enter or Space on the lands: into battle. */
  onPlayKey(): void;
  /** Esc while no battle is on the screen: the screen of the loadout goes back to the lands. */
  onMenuEscape?(): void;
  /** The arrows outside a battle: the direction held now (the screen of the loadout walks its cursor by it). */
  onMenuMove?(x: number, y: number): void;
  /** Whether the loadouts are open on this page: whether a battle with perks sets a record, and whether an empty loadout is named. */
  loadoutsOpen?: boolean;
  /** «Ещё раз» on the result. True when the game took it over (the screen of the loadout opens): no battle is started here. */
  onAgain?(): boolean;
  /** Whether a new battle on this land will be given the lessons of the first battle. */
  willTeach?(landId: string): boolean;
  /** What a player is told once: the kinds of enemy new to him, the scouts' list. */
  hints?: Hints | null;
  /** A frame threw: the picture has stopped, and the player must be told. */
  onCrash(error: unknown): void;
  /** A number to seed each new battle with. */
  newSeed: () => number;
  art: UiArt;
  /** A moment at which the battle is worth writing down; always by day. */
  onSave(battle: Battle): void;
  /** The battle is won or lost. Returns how it stands against the record. */
  onEnd(battle: Battle): UiRecord;
  /** The player gave the battle up, or left its result for the lands. */
  onLeave(battle: Battle, surrendered: boolean): void;
  /** A battle is on the screen: a new one, or one read from a save (`loaded`). For the record of the battle. */
  onBegin?(battle: Battle, loaded: boolean): void;
  /** The pause and the pace, as they change: for the record of the battle. */
  onMark?(kind: 'paused' | 'resumed' | 'speed', value?: number): void;
  toggleFullscreen(): void;
  /** The quality the player chose on an earlier visit, if any; and where a new choice is written down. */
  quality: Quality | null;
  onQuality(quality: Quality): void;
  /** The sound of the game; none in a check that does without. */
  sound?: GameAudio | null;
  /** A setting the player made earlier, and where a new one is written down. */
  setting?(key: string): boolean | number | string | undefined;
  setSetting?(key: string, value: boolean | number | string): void;
  /** Whether the player has ever won a battle, on any land. */
  everWon?(): boolean;
  /** Where it is written down that the lessons of the first battle are over. */
  onLessonsDone?(): void;
}

/** A banner that names a boss for the first time stays this long. */
const BANNER_WARN_MS = 6_000;

/** A battle waits for its pictures while they keep coming, and gives up when none has come for this long; and says nothing of the wait if it is shorter than the second number. */
const ART_WAIT_MS = 20_000;
const ART_VEIL_AFTER_MS = 500;

export class Battle implements UiModel {
  readonly store = new Store();
  readonly holdMs = NIGHT_HOLD_MS;
  touch: boolean;
  session: BattleSession;
  /** The battle is on the screen and being played; false while the lands are shown. */
  active = false;
  /** Steps of the battle per second of the clock, as a multiple of the usual: the developer's fast mode. */
  speed = 1;
  /** The night hurried by the player: twice as fast. Never by day, never kept past the night. */
  fast = false;
  /** The developer's castle that cannot fall. */
  invulnerable = false;
  /** The developer's tools have touched this battle. */
  devBattle = false;
  record: UiRecord = { best: null, isNew: false };
  /** Whether an empty loadout is named to the player («без перков»): only where loadouts are open. */
  get loadoutNamed(): boolean {
    return this.opts.loadoutsOpen ?? false;
  }
  /** The land this battle is fought on. */
  landId: string;
  /** The lessons of the first battle, while they last. */
  private tutor: Tutor | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | undefined;
  private artTimer: ReturnType<typeof setInterval> | undefined;
  private counter = new StatsCounter();
  private readonly hitStop = new HitStop();
  /** How much of the air is drawn, and whether the player has said so: a machine that cannot keep up is given less by itself. */
  quality: Quality = 'full';
  private qualityChosen = false;
  private readonly watch = new FrameWatch();

  private readonly clock = createStepClock();
  /** The real time between the frames of a battle: what the steps are counted from. */
  private readonly frameTimer = createFrameTimer();
  private readonly scene: BattleView;
  private readonly stage: HTMLElement;
  private pending: GameEvent[] = [];
  /** While set, what happens is not shown as flashes on the scene: a fast-forward would leave thousands. */
  private quiet = false;
  private uiDirty = false;
  /** The day the advice on income was last weighed on: once a day is enough. */
  private adviceDay = 0;
  private adviceTimer: ReturnType<typeof setTimeout> | undefined;
  private toastId = 0;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** The news waiting to be said, the squads that had a man alive after the last step that was looked at. */
  private newsWaiting: string[] = [];
  private readonly firedTonight = new Set<string>();
  private newsTimer: ReturnType<typeof setTimeout> | undefined;
  private squads: Set<string> = new Set();
  /** The surges of the night being played, read at nightfall; of the night to come, read by day. */
  private daySurges: Surge[] = [];
  private daySurgesOf = '';
  /** The surge the scene was last told to mark. */
  private markedSurge: Surge | null = null;
  /** The whole land is shown because the player asked for it: the camera stays out while the king walks. */
  private wholeLand = false;
  private readonly peek = new Peek();
  private gateList: GateFace[] = [];
  private gatesOf = '';
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private morningTimer: ReturnType<typeof setTimeout> | undefined;
  private stopListening: (() => void)[] = [];
  /** The direction the player holds, and the one the battle was last told of. */
  private wanted = { x: 0, y: 0 };
  private sent = { x: 0, y: 0 };
  /** The direction the keys hold, kept through a pause: the keyboard tells of changes only. */
  private keysHeld = { x: 0, y: 0 };
  /** The player has folded or unfolded the scouts' list himself: it then stays as he left it. */
  private scoutChosen = false;
  /** When the battle ended, by the clock of the page. */
  private endedAt = 0;
  private crashed = false;
  private readonly stickSubs = new Set<(stick: StickView | null) => void>();
  /** Time of the latest step and of the latest frame, and frames a second, for the developer's readout. */
  stepMs = 0;
  frameMs = 0;
  fps = 0;
  private frames = 0;
  private fpsSince = 0;
  private lastShake = -Infinity;
  /** Whether leaving the page is asked about: only while a night is being fought. */
  private guarding = false;
  private readonly guard = (e: BeforeUnloadEvent): void => {
    e.preventDefault();
    e.returnValue = '';
  };
  /** Where a point of the land is heard from: the middle of the screen. */
  private readonly ear: Ear = {
    toScreen: (x, y) => this.scene.camera.worldToScreen(x, y),
    get width() { return 0; },
    get height() { return 0; },
  };

  constructor(private readonly opts: BattleOptions) {
    this.scene = opts.view;
    this.stage = opts.stage;
    const stage = opts.stage;
    Object.defineProperties(this.ear, {
      width: { get: () => stage.clientWidth },
      height: { get: () => stage.clientHeight },
    });
    this.touch = opts.touch;
    this.landId = opts.landId;
    this.session = this.newSession();
    this.listen();
    if (opts.quality) {
      this.quality = opts.quality;
      this.qualityChosen = true;
      this.scene.setQuality(opts.quality);
    }
    this.scene.onFrame((dt) => this.frame(dt));
    this.scene.onContext((lost) => {
      // The battle waits while the picture is being made again, and stays paused after: the player says when.
      if (lost) this.setPaused(true);
      else this.watch.reset();
      this.store.set({ restoring: lost });
    });
  }

  /* ---------- what the panels read ---------- */

  get state(): GameState {
    return this.session.state;
  }

  get world(): World {
    return this.session.world;
  }

  get view(): UiView {
    return this.store.state;
  }

  get art(): UiArt {
    return this.opts.art;
  }

  get canResume(): boolean {
    return this.opts.canResume();
  }

  /** The gates of the land being played, as the player is told of them. */
  get gates(): readonly GateFace[] {
    const land = this.session.world.land;
    if (this.gatesOf !== land.id) {
      this.gatesOf = land.id;
      this.gateList = gateFaces(land);
      this.scene.setGates(this.gateList.map((g) => ({ gateId: g.gateId, tint: g.tint })));
    }
    return this.gateList;
  }

  pulseGate(gateId: string): void {
    this.scene.pulseGate(gateId);
  }

  /** The surges of this night, or by day of the night to come. */
  get surges(): readonly Surge[] {
    const state = this.session.state;
    if (state.phase !== 'day' && state.phase !== 'night') return [];
    // By night the next wave may be called early when the field is clear: the times are read anew then.
    const pulled = state.pulledTicks ?? 0;
    const key = `${state.seed}:${state.day}:${state.phase}:${pulled}:${this.landId}`;
    if (key !== this.daySurgesOf) {
      this.daySurgesOf = key;
      this.daySurges = comingSurges(state, this.session.world);
      // A night whose list cannot be read as surges is grouped from who is still to come.
      if (this.daySurges.length === 0 && state.spawns.length > 0) this.daySurges = groupSpawns(state.spawns);
    }
    return this.daySurges;
  }

  /** Tells the scene which surge to mark at the gates: the next one, with its numbers and names. */
  private markSurge(): void {
    const state = this.session.state;
    const next = state.phase === 'night' ? surgeStatus(this.surges, state.tick)?.next ?? null : null;
    if (next === this.markedSurge) return;
    this.markedSurge = next;
    this.scene.setSurge(next && {
      first: next === this.surges[0],
      atTick: next.atTick,
      gates: next.gates.map((g) => ({ gateId: g.gateId, count: g.total, enemies: g.enemies })),
    });
  }

  /** What the battle is summed up by so far. */
  get stats(): BattleStats {
    return this.counter.stats;
  }

  /** The volumes and the switches of the pause; null where there is no sound. */
  get sound(): UiSound | null {
    const audio = this.opts.sound;
    if (!audio) return null;
    const canShake = this.touch && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    return {
      music: audio.music,
      sfx: audio.sfx,
      muted: audio.muted,
      vibration: canShake ? this.opts.setting?.(VIBRATION) !== false : null,
    };
  }

  setVolume(which: 'music' | 'sfx', value: number): void {
    this.opts.sound?.setVolume(which, value);
    this.store.bump();
  }

  toggleMute(): void {
    this.opts.sound?.toggleMute();
    this.store.bump();
    this.toast(this.opts.sound?.muted ? UI.soundOff : UI.soundOn);
  }

  toggleVibration(): void {
    const on = this.opts.setting?.(VIBRATION) !== false;
    this.opts.setSetting?.(VIBRATION, !on);
    this.store.bump();
  }

  /** The night twice as fast, or back to its pace. Only while a night is being fought. */
  toggleFast(): void {
    if (!this.playing || this.session.state.phase !== 'night') return;
    this.fast = !this.fast;
    this.opts.onMark?.('speed', this.fast ? 2 : 1);
    this.store.bump();
  }

  /** Shakes a phone, if the player lets it. */
  private shake(pattern: number | number[]): void {
    if (this.quiet || !this.touch || this.opts.setting?.(VIBRATION) === false) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // A browser that will not.
    }
  }

  /** Asks before the page is left in the middle of a night, and only then. */
  private guardNight(on: boolean): void {
    if (on === this.guarding) return;
    this.guarding = on;
    if (on) window.addEventListener('beforeunload', this.guard);
    else window.removeEventListener('beforeunload', this.guard);
  }

  /** The player turned out to use a finger, or a mouse: the panels follow. */
  setTouch(touch: boolean): void {
    if (touch === this.touch) return;
    this.touch = touch;
    if (!touch) this.showStick(null);
    this.store.bump();
  }

  subscribe(fn: () => void): () => void {
    return this.store.subscribe(fn);
  }

  private get smallScreen(): boolean {
    return window.innerHeight <= 500;
  }

  /* ---------- the battle ---------- */

  private newSession(loaded?: GameState, loadout?: Loadout): BattleSession {
    const session = new BattleSession(this.opts.content, loaded?.landId ?? this.landId, this.opts.newSeed(), loaded, loadout);
    session.onEvents((events) => this.onEvents(events));
    session.onSaveMoment = () => {
      if (this.active) this.opts.onSave(this);
    };
    session.onEnd = () => {
      this.record = this.opts.onEnd(this);
    };
    return session;
  }

  /**
   * Puts a battle on the screen: a new one, or one read from a save. A new battle is played with
   * `loadout` (the empty one when left out); a battle read from a save has its own.
   */
  begin(loaded?: { state: GameState; dev: boolean; stats?: BattleStats }, landId?: string, loadout?: Loadout): void {
    this.cancelHold();
    this.clearNews();
    this.adviceDay = 0;
    clearTimeout(this.adviceTimer);
    if (this.store.state.advice) this.store.set({ advice: null });
    this.daySurgesOf = '';
    clearTimeout(this.morningTimer);
    clearTimeout(this.bannerTimer);
    this.counter = new StatsCounter(loaded?.stats);
    this.landId = loaded?.state.landId ?? landId ?? this.landId;
    this.session = this.newSession(loaded?.state, loadout);
    // The scene is set for this battle's land; on the same land only the world changes.
    this.scene.setWorld(this.session.world);
    this.scene.setSpotNames(UI.spotNames, this.touch);
    this.scene.secWord = UI.secShort;
    // The one place a battle is marked as one that sets no record: the same for a new battle, one played again and one read from a save.
    this.devBattle = (loaded?.dev ?? false) || !recordable(this.session.world.content, this.session.state.loadout, this.opts.loadoutsOpen ?? false, this.session.state.landId);
    this.invulnerable = false;
    this.speed = 1;
    this.fast = false;
    this.guardNight(false);
    this.opts.sound?.reset();
    this.record = { best: null, isNew: false };
    this.pending = [];
    this.wanted = { x: 0, y: 0 };
    this.sent = { x: 0, y: 0 };
    this.clock.reset();
    this.frameTimer.reset();
    this.hitStop.reset();
    this.scene.setSelection([]);
    this.scene.setFocus(null);
    this.scene.camera.follow();
    this.store.reset();
    // Whether this is the battle with the lessons is kept with the battle: a reload on a later day goes on with them.
    // On the first day the game itself says whether they are still to be given.
    const stats = this.counter.stats;
    const teach = this.opts.willTeach?.(this.landId) ?? false;
    const goesOn = loaded !== undefined && stats.lessons === true && stats.lessonsOver !== true && this.session.state.day > 1;
    this.tutor = teach || goesOn ? startOf(this.session.state) : null;
    this.lessonsTold = false;
    if (!loaded && this.tutor !== null) stats.lessons = true;
    this.lessonsBattle = this.tutor !== null || stats.lessons === true;
    // On a low screen the scouts' list starts folded. Decided now, not when the page opened: the
    // screen may have been turned or made full since.
    this.scoutByGame = false;
    this.toldScouts = false;
    this.shownWas = null;
    this.markedSpot = null;
    if (!this.scoutChosen) this.store.set({ scoutOpen: !this.smallScreen });
    this.showLesson();
    this.freshFor = '';
    this.tellFresh();
    if (this.portrait?.matches) this.store.set({ paused: true });
    this.dayCamera();
    this.active = true;
    this.opts.onBegin?.(this, loaded !== undefined);
    // A new battle is written down at once, so that a reload on the first day finds it.
    if (!loaded) this.opts.onSave(this);
  }

  /**
   * On a small screen a day opens with the whole land in sight: every plot and every pass can be
   * reached at once. The camera comes back to the king when he walks or when the night starts.
   */
  private dayCamera(): void {
    if (!this.smallScreen || this.session.state.phase !== 'day') return;
    this.scene.camera.overview();
    this.store.set({ cameraFree: true });
  }

  /** Another battle on the same land, with the loadout of the battle just played. */
  restart(): void {
    if (this.opts.onAgain?.()) return;
    this.begin(undefined, this.landId, this.session.state.loadout);
  }

  /* ---------- the lessons ---------- */

  /** The lesson to show now, if any. A lesson of the day waits until the morning's plaque has gone. */
  private get shownLesson(): Exclude<Tutor['step'], 'wait' | 'done'> | null {
    const step = this.tutor ? lineOf(this.tutor) : null;
    if (!step) return null;
    if (inPlaque(step)) return this.store.state.morning ? step : null;
    return this.store.state.morning && this.session.state.day > 1 ? null : step;
  }

  /** The line of the lessons to show now, if any. */
  get tutorial(): UiTutor | null {
    const step = this.shownLesson;
    if (!step) return null;
    // The side the first night comes from, in words: «с запада». Only the first lesson names a side.
    const gateId = guidePass(this.session.world)?.gateId ?? '';
    return { step, gate: gateFace(this.gates, gateId).from, pays: this.raiseMark()?.pays ?? false };
  }

  openHelp(): void {
    // Over a battle being fought, the battle waits.
    if (this.playing) this.setPaused(true);
    this.store.set({ help: true });
  }

  closeHelp(): void {
    this.store.set({ help: false });
  }

  skipTutorial(): void {
    this.lesson({ kind: 'skip' });
  }

  /** Feeds the lessons; marks them over when they are, and shows the change. */
  private lesson(input: TutorInput): void {
    const was = this.tutor;
    if (!was) return;
    const now = nextLesson(was, input);
    if (now === was) return;
    this.tutor = now.step === 'done' ? null : now;
    if (finished(now) && !this.lessonsTold) {
      this.lessonsTold = true;
      this.opts.onLessonsDone?.();
    }
    // Skipped or told to the end: a reload of this battle does not begin them again.
    if (now.step === 'done') {
      this.counter.stats.lessonsOver = true;
      if (this.active && !this.session.over && this.session.state.phase === 'day') this.opts.onSave(this);
    }
    if (now.step !== was.step || lineOf(now) !== lineOf(was)) this.showLesson();
  }

  /** It has been written down, in this battle, that the lessons of the first day are over. */
  private lessonsTold = false;
  /** The spot the mark of the lesson is on. */
  private markedSpot: string | null = null;

  /** The spot a lesson marks on the field, if it marks one. */
  private lessonSpot(step: UiTutor['step'] | null): string | null {
    const { state, world } = this.session;
    switch (step) {
      case 'build': return guideTower(world);
      case 'king': return guidePass(world)?.spotId ?? null;
      case 'barracks': return this.barracksSpot();
      // The pass of the night that is coming, not of the first one.
      case 'order': return guidePass(world, state.day)?.spotId ?? null;
      case 'upgrade': return this.raiseMark()?.spotId ?? null;
      default: return null;
    }
  }

  /** How the battle stands, as the lessons ask every frame. */
  private facts(): TutorFacts {
    const { state, world } = this.session;
    const step = this.tutor?.step;
    const kinds = Object.values(state.buildings).map((b) => b.kind);
    const spot = step === 'barracks' ? this.barracksSpot() : null;
    const offer = spot ? buildOffer(state, world, spot) : null;
    return {
      day: state.day,
      phase: state.phase,
      gold: state.gold,
      kingNear: step === 'king' && this.kingAtPass(),
      hasBarracks: kinds.includes('infantry') || kinds.includes('archers'),
      hasSquad: squadBadges(state, world).length > 0,
      canBuildBarracks: offer !== null && offer.blocked === null,
      canUpgrade: step === 'upgrade' || step === 'losses' ? this.raiseMark() !== null : true,
      morningShown: this.store.state.morning !== null,
    };
  }

  /** The free spot the lessons ask a barracks on: the nearest to the pass of the coming night. */
  private barracksSpot(): string | null {
    const { state, world } = this.session;
    return guideBarracks(world, state.day, (id) => !buildingAt(state, id));
  }

  /**
   * What the lesson of the upgrades marks: something that can be raised with the gold there is. A
   * mill or a mine first (`pays`: its card has the line of when it pays back), then a tower, then
   * anything else, the castle last. None when nothing can be paid for.
   */
  private raiseMark(): { spotId: string; pays: boolean } | null {
    const { state, world } = this.session;
    const rank = (kind: SpotKind): number => (kind === 'mill' || kind === 'mine' ? 0 : kind === 'tower' ? 1 : kind === 'castle' ? 3 : 2);
    const can = Object.values(state.buildings)
      .filter((b) => { const up = upgradeOffer(state, world, b); return 'target' in up && up.blocked === null; })
      .sort((a, b) => rank(a.kind) - rank(b.kind) || (a.spotId < b.spotId ? -1 : 1));
    const first = can[0];
    return first ? { spotId: first.spotId, pays: rank(first.kind) === 0 } : null;
  }

  /** The mark on the field the current lesson points at, and the panels told. */
  private showLesson(): void {
    const step = this.shownLesson;
    const { state, world } = this.session;
    const spotId = this.lessonSpot(step);
    const r = spotId ? footprintOf(world, spotId) : undefined;
    this.scene.setGuide(r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null);
    // The marked spot may lie off the screen: a lesson that marks one opens on the whole land, as a phone's day does.
    if (r && step !== this.shownWas && step !== 'king' && state.phase === 'day') {
      this.scene.camera.overview();
      this.store.set({ cameraFree: true });
    }
    this.markedSpot = spotId;
    // The scouts' lesson unfolds their list; on a phone it is folded back after it, unless the player has touched it.
    if (step === 'scouts') this.openScout();
    else if (this.toldScouts) {
      this.toldScouts = false;
      if (this.scoutByGame && this.smallScreen && !this.scoutChosen) this.store.set({ scoutOpen: false });
      this.scoutByGame = false;
    }
    if (step === 'scouts') this.toldScouts = true;
    this.shownWas = step;
    this.store.bump();
  }

  private shownWas: UiTutor['step'] | null = null;
  private toldScouts = false;
  /** The scouts' list was unfolded by the game, not by the player. */
  private scoutByGame = false;

  /** The one way the game itself unfolds the scouts' list: the player's own choice of it is left as it was. */
  private openScout(): void {
    if (this.store.state.scoutOpen) return;
    this.scoutByGame = true;
    this.store.set({ scoutOpen: true });
  }

  /** Whether the king stands at the pass the lessons lead him to. */
  private kingAtPass(): boolean {
    const king = kingOf(this.session.state);
    const pass = guidePass(this.session.world);
    return king !== undefined && pass !== null && Math.hypot(king.x - pass.point.x, king.y - pass.point.y) < NEAR_CELLS;
  }

  surrender(): void {
    this.leave(true);
  }

  toLands(): void {
    // A battle left by day is written down as it is; one left by night goes back to its morning.
    if (!this.session.over && this.session.state.phase === 'day') this.opts.onSave(this);
    this.leave(false);
  }

  /** The notes over every building: shown while Alt is held, or switched by the button of a phone. */
  setInfo(on: boolean): void {
    this.scene.setShowHands(on && this.playing);
    this.store.set({ info: on && this.playing });
  }

  toggleInfo(): void {
    this.setInfo(!this.store.state.info);
  }

  placeOf(spotId: string): { x: number; y: number } | null {
    const r = footprintOf(this.session.world, spotId);
    if (!r) return null;
    const box = this.stage.getBoundingClientRect();
    const at = this.scene.camera.worldToScreen(r.x + r.w / 2, r.y - 0.55);
    return { x: box.left + at.x, y: box.top + at.y };
  }

  /** The whole land on the screen: the look a day opens with on a phone. */
  overview(): void {
    if (!this.playing) return;
    this.wholeLand = true;
    this.scene.camera.overview();
    this.store.set({ cameraFree: true });
  }

  private leave(surrendered: boolean): void {
    this.cancelHold();
    this.active = false;
    this.fast = false;
    this.guardNight(false);
    this.store.set({ paused: false, card: null });
    this.tutor = null;
    this.scene.setGuide(null);
    this.opts.onLeave(this, surrendered);
  }

  /** Takes the battle off the screen without leaving for the lands: the screen of the loadout comes in its place. */
  standDown(): void {
    this.cancelHold();
    this.active = false;
    this.fast = false;
    this.guardNight(false);
    this.store.set({ paused: false, card: null });
    this.tutor = null;
    this.scene.setGuide(null);
  }

  toggleFullscreen(): void {
    this.opts.toggleFullscreen();
  }

  /** Sets how much of the air is drawn. A choice of the player's is kept for the next visit and is not changed behind his back. */
  setQuality(quality: Quality, chosen: boolean): void {
    this.quality = quality;
    this.scene.setQuality(quality);
    this.watch.reset();
    if (chosen) {
      this.qualityChosen = true;
      this.opts.onQuality(quality);
    }
    this.store.bump();
  }

  toggleQuality(): void {
    this.setQuality(this.quality === 'full' ? 'reduced' : 'full', true);
  }

  private onEvents(events: readonly GameEvent[]): void {
    this.counter.onEvents(events, this.session.world);
    if (!this.quiet) {
      this.pending.push(...events);
      // The lessons and the banner of the night follow what the player sees, never a fast-forward.
      for (const e of events) this.lesson({ kind: 'event', event: e });
    }
    this.tellNews(events);
    const need = uiNeed(events);
    const now = need === 'now';
    let income = 0;
    // What a perk gives or takes in the morning is told apart from what the buildings pay.
    const byPerk = new Map<string, number>();
    let ended: { night: number; score: number; kingFalls: number; fallPenalty: number; buildingsLost: number; buildingPenalty: number } | null = null;
    let morning = false;
    for (const e of events) {
      // What is built may change who comes at night: the list is read anew.
      if (e.type === 'built' || e.type === 'upgraded') this.daySurgesOf = '';
      if (e.type === 'income') {
        if (e.modId !== undefined) byPerk.set(e.modId, (byPerk.get(e.modId) ?? 0) + e.amount);
        else income += e.amount;
      }
      if (e.type === 'nightEnded') {
        ended = {
          night: e.day, score: e.score, kingFalls: e.kingFalls ?? 0, fallPenalty: e.fallPenalty ?? 0,
          buildingsLost: e.buildingsLost ?? 0, buildingPenalty: e.buildingPenalty ?? 0,
        };
      }
      if (e.type === 'dayStarted') {
        morning = true;
        this.fast = false;
        this.guardNight(false);
      }
      if (e.type === 'kingFell') this.shake([90, 60, 90]);
      if (e.type === 'buildingDestroyed') this.shake(140);
      if (e.type === 'unitAttacked' && e.spotId === CASTLE_SPOT) {
        const t = performance.now();
        if (t - this.lastShake >= SHAKE_EVERY_MS) {
          this.lastShake = t;
          this.shake(35);
        }
      }
      if (e.type === 'nightStarted') {
        this.firedTonight.clear();
        if (!this.quiet) this.guardNight(true);
        // The night opens with the camera on the king, and there is nothing to build.
        this.wholeLand = false;
        this.peek.reset();
        this.scene.camera.follow();
        this.scene.setFocus(null);
        clearTimeout(this.morningTimer);
        // A phone's notes over the buildings are a thing of the day: by night its screen has no room for the button that takes them off.
        this.store.set({ card: null, cameraFree: false, morning: null, nightHold: false, ...(this.touch ? { info: false } : {}) });
        if (!this.quiet) this.showBanner();
        // The night has come: what was new this day has been told, whether or not the night is watched.
        this.opts.hints?.seen(...this.fresh.map((kind) => `enemy.${kind}`));
      }
      if (e.type === 'battleEnded') {
        // One who has won needs no word on where a battle is lost.
        if (e.result === 'won') this.opts.hints?.seen('won');
        this.fast = false;
        this.guardNight(false);
        this.endedAt = performance.now();
        this.cancelHold();
        this.setSelection([]);
        this.store.set({ card: null, paused: false, morning: null, banner: null });
        clearTimeout(this.bannerTimer);
        this.clearNews();
      }
    }
    if (morning) {
      this.dayCamera();
      this.tellFresh();
    }
    if (morning && ended) {
      const roads = newRoads(this.session.state, this.session.world);
      const flights = flightsTonight(this.session.state, this.session.world).first;
      this.store.set({ morning: { ...ended, income, ...(roads.length > 0 ? { roads } : {}), ...(flights ? { flights } : {}), byPerk: [...byPerk].filter(([, amount]) => amount !== 0).map(([modId, amount]) => ({
        modId, amount,
        // «Ссуда»: how many mornings of the debt are left, by the perk's own number.
        ...(modId === 'loan' ? { note: UI.debtLeft(LOAN.mornings + 1 - this.session.state.day) } : {}),
      })) } });
      clearTimeout(this.morningTimer);
      // The morning that carries a lesson stays as long as the lesson.
      const ms = this.tutor && inPlaque(this.tutor.step) ? TUTOR_MORNING_MS : MORNING_MS;
      this.morningTimer = setTimeout(() => this.store.set({ morning: null }), ms);
    }
    if (now) {
      // A squad whose barracks is gone is no longer chosen.
      const alive = squadBadges(this.session.state, this.session.world).map((b) => b.spotId);
      const kept = this.store.state.selection.filter((id) => alive.includes(id));
      if (kept.length !== this.store.state.selection.length) this.setSelection(kept);
      this.store.bump();
    } else if (need === 'frame') this.uiDirty = true;
  }

  /** The banner of a night that has just begun: which night, and who comes from where. */
  private showBanner(): void {
    const { state, world } = this.session;
    const text = bannerText(scoutByGate(state, world), state.day, world.content.economy.nights, this.gates);
    // A boss met for the first time is named on the banner too, with what to do about it; the banner then stays longer.
    const warn = this.fresh.filter((kind) => Object.hasOwn(UI.bannerWarn, kind)).map((kind) => UI.bannerWarn[kind]);
    this.store.set({ banner: { night: state.day, ...text, ...(warn.length > 0 ? { warn } : {}) } });
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.store.set({ banner: null }), warn.length > 0 ? BANNER_WARN_MS : BANNER_MS);
  }

  /** What the result of a lost battle adds for one who has never won: where the night was lost. */
  get lostAdvice(): { gateId: string | null; first: { kind: SpotKind; variantId: string | null } | null } | null {
    const { state, world } = this.session;
    // One who has ever won, on any land, needs no such word: the game's own list of victories says so.
    if (state.phase !== 'lost' || !(this.opts.hints?.fresh('won') ?? false) || (this.opts.everWon?.() ?? false)) return null;
    const night = this.counter.lastNight;
    if (!night) return null;
    const gateId = Object.entries(night.byGate).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const lost = night.firstLost !== null ? state.buildings[night.firstLost] : undefined;
    const spot = night.firstLost !== null ? world.land.spots.find((s) => s.id === night.firstLost) : undefined;
    const first = lost ? { kind: lost.kind, variantId: lost.variantId } : spot ? { kind: spot.kind, variantId: null } : null;
    return { gateId, first };
  }

  /** The kinds of enemy that come tonight and that this player has not been told of: the scouts' list says a word of each. */
  fresh: string[] = [];
  /** This battle began with the lessons: the hints told once are neither given nor spent in it. */
  private lessonsBattle = false;
  private freshFor = '';

  /**
   * By day: reads who of tonight's enemies is new to the player, and unfolds the scouts' list when
   * someone is — and, once per player, on the first day of the first battle after the lessons.
   */
  private tellFresh(): void {
    const { state, world } = this.session;
    const hints = this.opts.hints;
    // The battle with the lessons has its own lines to read: nothing is told there, and nothing counted as told.
    if (!hints || state.phase !== 'day' || this.lessonsBattle) {
      this.fresh = [];
      return;
    }
    const key = `${state.landId}:${state.seed}:${state.day}`;
    if (key === this.freshFor) return;
    this.freshFor = key;
    const kinds = [...new Set(scoutByGate(state, world).flatMap((g) => g.enemies.map((e) => e.enemy)))];
    this.fresh = kinds.filter((kind) => hints.fresh(`enemy.${kind}`));
    const firstReal = state.day === 1 && hints.fresh('scout');
    if (firstReal) hints.seen('scout');
    if (this.fresh.length > 0 || firstReal) this.openScout();
  }

  /** One step of the battle, with what the developer's tools add to it. */
  private step(): void {
    this.session.tick();
    this.counter.onStep(this.session.state, this.session.world);
    if (this.invulnerable && !this.session.over) {
      const castle = this.session.state.buildings[CASTLE_SPOT];
      castle.hp = maxHp(this.session.state, this.session.world, castle);
    }
  }

  /** One frame: the steps that are due, then the picture. */
  private frame(dtMs: number): void {
    if (this.crashed) return;
    const state = this.session.state;
    this.opts.sound?.frame(
      { screen: this.active ? 'battle' : 'lands', phase: state.phase, day: state.day, landId: state.landId },
      this.active && this.store.state.paused,
    );
    if (!this.active) { this.frameTimer.reset(); return; }
    try {
      this.play(dtMs, true);
    } catch (error) {
      // The picture has stopped. The battle is not played on blind: the player is told, and may load the page anew.
      this.crashed = true;
      this.opts.onCrash(error);
    }
  }

  /**
   * For the browser check: makes `n` steps of the battle whose events are shown on the next frame,
   * as in play — unlike a fast-forward, which shows none.
   */
  stepShown(n: number): void {
    for (let i = 0; i < n && !this.session.over; i += 1) this.step();
    this.uiDirty = true;
  }

  /** For the developer's tools: makes the next frame fail, to see what the player is shown then. */
  failNextFrame = false;

  /** `byClock`: the steps are owed by the real time since the frame before (the scene's frames); without it, by `dtMs` as given (frames fed by hand, in a check). */
  private play(dtMs: number, byClock = false): void {
    if (this.failNextFrame) throw new Error('a frame failed (asked for by the developer\'s tools)');
    const t0 = performance.now();
    this.frames += 1;
    if (t0 - this.fpsSince >= 500) {
      this.fps = (this.frames * 1000) / (t0 - this.fpsSince);
      this.frames = 0;
      this.fpsSince = t0;
    }
    const paused = this.store.state.paused || this.session.over;
    if (!paused) this.sendMove();
    if (!paused && this.tutor) {
      this.lesson({ kind: 'frame', dtMs, facts: this.facts() });
      // The mark follows what the lesson can point at now (a spot taken, gold spent), and a lesson that waited for the morning's plaque comes out.
      const shown = this.shownLesson;
      if (shown !== this.shownWas || this.lessonSpot(shown) !== this.markedSpot) this.showLesson();
    }
    // A machine that cannot keep up with the full picture is given the lighter one.
    if (!paused && !this.qualityChosen && this.quality === 'full' && this.watch.feed(dtMs)) {
      this.setQuality('reduced', false);
      this.toast(UI.qualityAuto);
    }
    const hurry = this.fast && this.session.state.phase === 'night' ? FAST : 1;
    // A blow of the king's that landed: the battle stands still for a moment. No step is lost.
    const held = this.hitStop.holds(t0);
    // The steps are owed by the real clock, not by the scene's smoothed one: a slow frame is a long one.
    const wallMs = byClock ? this.frameTimer.since(t0) : dtMs;
    const { steps, alpha } = this.clock.advance(held ? 0 : wallMs, { paused, speed: this.speed * hurry });
    for (let i = 0; i < steps && !this.session.over; i += 1) {
      const s0 = performance.now();
      this.step();
      this.stepMs = performance.now() - s0;
    }
    const state = this.session.state;
    // By night the panels show things that change by themselves: the health of the castle, the wait for the ability.
    if (steps > 0 && state.phase === 'night' && state.tick % UI_EVERY_TICKS < steps) this.uiDirty = true;
    this.adviseOnEconomy();
    if (this.uiDirty) {
      this.uiDirty = false;
      this.store.bump();
    }
    this.markSurge();
    void this.gates;
    this.scene.render(state, this.session.world, this.session.prev, alpha);
    if (this.pending.length > 0) {
      // Only what the player watches at its own pace: a fast-forward never comes here, a hurried night is refused.
      if (kingLanded(this.pending, KING_ID)) this.hitStop.hit(performance.now(), hurry === 1 && this.speed === 1);
      this.scene.onEvents(this.pending);
      this.opts.sound?.events(this.pending, state, this.session.world, this.ear);
      this.pending = [];
    }
    this.opts.sound?.standing(state, this.session.world, this.ear, paused);
    this.frameMs = performance.now() - t0;
  }

  /** Tells the battle of the direction the player holds, when it has changed. At most once a frame: a finger moves far more often. */
  private sendMove(): void {
    const { x, y } = this.wanted;
    const stopped = this.sent.x === 0 && this.sent.y === 0;
    const same = x === 0 && y === 0 ? stopped : Math.abs(x - this.sent.x) < 0.02 && Math.abs(y - this.sent.y) < 0.02;
    if (same || this.session.over) return;
    this.session.dispatch({ type: 'move', x, y });
    this.sent = { x, y };
  }

  private want(x: number, y: number): void {
    this.wanted = { x, y };
    // Once the king walks, the camera comes back to him — unless the player asked to see the whole land:
    // then the king goes where he is told while the flanks are watched.
    if ((x !== 0 || y !== 0) && this.playing && !this.scene.camera.following && !this.wholeLand) this.toKing();
    // Letting go is told at once: a pause or a hidden tab may stop the frames.
    if (x === 0 && y === 0) this.sendMove();
  }

  /**
   * Plays the battle on without drawing, until `done` says so, the battle ends, or `maxSteps` have
   * been made; every day met on the way is ended at once. For the developer and the browser check.
   * Returns the number of steps made.
   */
  runUntil(done: (state: GameState) => boolean, maxSteps: number): number {
    return this.runWith((state) => (done(state) ? null : state.phase === 'day' ? [{ type: 'startNight' }] : []), maxSteps);
  }

  /**
   * Plays the battle on without drawing, led by `driver`: before every step it gives the commands
   * for that step, or null to stop. Returns the number of steps made.
   */
  runWith(driver: (state: GameState) => readonly Command[] | null, maxSteps: number): number {
    this.quiet = true;
    let n = 0;
    try {
      while (n < maxSteps && !this.session.over) {
        const cmds = driver(this.session.state);
        if (cmds === null) break;
        for (const cmd of cmds) this.session.dispatch(cmd);
        this.step();
        n += 1;
      }
    } finally {
      this.quiet = false;
    }
    this.sent = { x: this.session.state.king.moveX, y: this.session.state.king.moveY };
    this.clock.reset();
    this.frameTimer.reset();
    this.store.bump();
    return n;
  }

  /* ---------- what the player does ---------- */

  act(cmd: Command): boolean {
    const result = this.session.dispatch(cmd);
    if (result.ok) {
      this.store.bump();
      return true;
    }
    if (REJECT[result.reason]) this.opts.sound?.ui('ui.deny');
    this.toast(REJECT[result.reason]);
    return false;
  }

  /** Says what has just happened, if it is news: one line at a time, each for two seconds. Never of a fast-forward. */
  private tellNews(events: readonly GameEvent[]): void {
    let matters = false;
    for (const e of events) if (e.type === 'unitDied' || e.type === 'buildingDestroyed' || e.type === 'nightStarted' || e.type === 'modTriggered') matters = true;
    if (!matters) return;
    const state = this.session.state;
    const world = this.session.world;
    const news = this.quiet || state.phase !== 'night' ? [] : newsOf(events, state, world, this.squads);
    this.squads = squadsAlive(state);
    for (const item of news) this.newsWaiting.push(this.newsText(item));
    // A perk that did its work is named in one line: the player sees what he took it for.
    if (!this.quiet) {
      for (const e of events) {
        if (e.type !== 'modTriggered' || this.firedTonight.has(e.modId)) continue;
        // Once a night for each perk: one that works at every blow would fill the line.
        this.firedTonight.add(e.modId);
        const key = `perk.${e.modId}.name`;
        if (Object.hasOwn(STR, key)) this.newsWaiting.push(UI.perkFired(STR[key]));
      }
    }
    // What has waited too long is no longer news.
    if (this.newsWaiting.length > NEWS_WAITING) this.newsWaiting.splice(0, this.newsWaiting.length - NEWS_WAITING);
    if (!this.store.state.news) this.nextNews();
  }

  private newsText(item: NewsItem): string {
    switch (item.kind) {
      case 'wall': return UI.newsWall(item.gateId ? gateFace(this.gates, item.gateId).name.toLowerCase() : undefined);
      // By the name of the house's own variant — «щитоносцы», not «пехота», and never by the spot it stands on.
      case 'squad': return item.variant && Object.hasOwn(STR, `variant.${item.variant}.name`) ? UI.newsSquadOf(STR[`variant.${item.variant}.name`]) : UI.newsSquad[item.barracks] ?? UI.newsSquad.infantry;
      case 'lost': return UI.newsLost[item.building] ?? '';
    }
  }

  /**
   * Once in a battle, on the first day when nothing bought for income pays back before the end, the
   * player is told so: a line by day, up for a while, in nobody's way. Kept with the saved battle.
   */
  private adviseOnEconomy(): void {
    const state = this.session.state;
    if (state.phase !== 'day' || this.adviceDay === state.day || this.session.over) return;
    this.adviceDay = state.day;
    if (this.counter.stats.economyWarned || !economyOver(state, this.session.world)) return;
    this.counter.stats.economyWarned = true;
    this.toastId += 1;
    this.store.set({ advice: { id: this.toastId, text: UI.economyOver(this.session.world.content.economy.nights - state.day + 1) } });
    clearTimeout(this.adviceTimer);
    this.adviceTimer = setTimeout(() => this.store.set({ advice: null }), ADVICE_MS);
    this.opts.onSave(this);
  }

  private nextNews(): void {
    const text = this.newsWaiting.shift();
    clearTimeout(this.newsTimer);
    if (!text) {
      if (this.store.state.news) this.store.set({ news: null });
      return;
    }
    this.toastId += 1;
    this.store.set({ news: { id: this.toastId, text } });
    this.newsTimer = setTimeout(() => this.nextNews(), NEWS_MS);
  }

  private clearNews(): void {
    this.newsWaiting = [];
    clearTimeout(this.newsTimer);
    if (this.store.state.news) this.store.set({ news: null });
  }

  toast(text: string): void {
    if (!text) return;
    this.toastId += 1;
    this.store.set({ toast: { id: this.toastId, text } });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.store.set({ toast: null }), TOAST_MS);
  }

  private get playing(): boolean {
    return this.active && !this.session.over && !this.store.state.paused;
  }

  openCard(spotId: string): void {
    if (this.session.state.phase !== 'day') return;
    // The card goes to the side of the screen away from its spot.
    const r = this.stage.getBoundingClientRect();
    const spot = footprintOf(this.world, spotId);
    const at = spot ? this.scene.camera.worldToScreen(spot.x + spot.w / 2, spot.y + spot.h / 2) : { x: 0, y: 0 };
    this.scene.setFocus(spotId);
    if (this.store.state.card !== spotId) this.opts.sound?.ui('ui.open');
    this.store.set({ card: spotId, cardSide: at.x > r.width / 2 ? 'left' : 'right' });
  }

  closeCard(): void {
    this.scene.setFocus(null);
    this.store.set({ card: null });
  }

  holdNight(down: boolean): void {
    if (!down) {
      this.cancelHold();
      return;
    }
    if (!this.playing || this.session.state.phase !== 'day' || this.holdTimer !== undefined) return;
    this.store.set({ nightHold: true });
    this.holdTimer = setTimeout(() => {
      this.holdTimer = undefined;
      this.store.set({ nightHold: false });
      this.act({ type: 'startNight' });
    }, NIGHT_HOLD_MS);
  }

  private cancelHold(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.store.set({ nightHold: false });
  }

  ability(): void {
    if (!this.playing || this.session.state.phase !== 'night') return;
    // The ability is aimed where the king is told to go right now.
    this.sendMove();
    // An ability that is not ready, or a fallen king, is no news: the button shows both.
    if (this.session.dispatch({ type: 'ability' }).ok) this.store.bump();
  }

  toKing(): void {
    this.wholeLand = false;
    this.scene.camera.follow();
    this.store.set({ cameraFree: false });
  }

  setPaused(paused: boolean): void {
    if (!this.active || this.session.over) return;
    if (paused) {
      this.cancelHold();
      this.want(0, 0);
      this.showStick(null);
      // Nothing is bought from under the pause.
      this.closeCard();
    } else {
      this.clock.reset();
      this.frameTimer.reset();
    }
    if (this.store.state.paused !== paused) this.opts.onMark?.(paused ? 'paused' : 'resumed');
    this.store.set({ paused });
    // The keys held through the pause are held still: the king goes on.
    if (!paused) this.want(this.keysHeld.x, this.keysHeld.y);
  }

  dismissMorning(): void {
    clearTimeout(this.morningTimer);
    this.store.set({ morning: null });
    this.lesson({ kind: 'tap' });
  }

  toggleScout(): void {
    this.scoutChosen = true;
    this.scoutByGame = false;
    this.store.set({ scoutOpen: !this.store.state.scoutOpen });
  }

  /**
   * Enter or Space outside the fight: into battle, on from the pause, again from the result.
   * True when the key was taken.
   */
  private confirm(): boolean {
    // Enter and Space do nothing behind «Как играть».
    if (this.store.state.help) return true;
    const target = confirmTarget({
      screen: this.active ? 'battle' : 'lands', paused: this.store.state.paused, over: this.session.over,
      sinceEndMs: performance.now() - this.endedAt,
    });
    if (target === 'play') this.opts.onPlayKey();
    else if (target === 'resume') this.setPaused(false);
    else if (target === 'again') this.restart();
    return target !== null;
  }

  private portrait: MediaQueryList | null = null;

  /* ---------- squads ---------- */

  private setSelection(selection: readonly string[]): void {
    this.scene.setSelection(selection);
    this.store.set({ selection: [...selection] });
  }

  pickSquad(which: string | 'all'): void {
    if (!this.playing) return;
    const all = squadBadges(this.session.state, this.session.world).map((b) => b.spotId);
    const next = pick(this.store.state.selection, which, all);
    // With a squad chosen a tap on the field is an order, not a card.
    if (next.length > 0) this.closeCard();
    this.setSelection(next);
  }

  /** A squad by its place on the panel, from 0: for the keys 1–9. */
  private pickSquadAt(index: number): void {
    const all = squadBadges(this.session.state, this.session.world);
    if (index < all.length) this.pickSquad(all[index].spotId);
  }

  /* ---------- the joystick ---------- */

  onStick(fn: (stick: StickView | null) => void): () => void {
    this.stickSubs.add(fn);
    return () => {
      this.stickSubs.delete(fn);
    };
  }

  private showStick(stick: StickView | null): void {
    for (const fn of this.stickSubs) fn(stick);
  }

  /* ---------- input ---------- */

  private listen(): void {
    const cam = this.scene.camera;
    const spotUnder = (sx: number, sy: number): { cell: { x: number; y: number }; spotId: string | null } => {
      const cell = cam.screenToWorld(sx, sy);
      const size = cam.cellSize();
      return { cell, spotId: spotAt(this.session.state, this.session.world, cell.x, cell.y, reachAt(size.w, size.h)) };
    };

    /** Whether the point is on the plot of the spot itself. */
    const inPlot = (spotId: string | null, cell: { x: number; y: number }): boolean => {
      const r = spotId !== null ? footprintOf(this.session.world, spotId) : undefined;
      return r !== undefined && r !== null && cell.x >= r.x && cell.x <= r.x + r.w && cell.y >= r.y && cell.y <= r.y + r.h;
    };
    /** The king under the point, and the player's soldier — whichever is nearer. */
    const whoUnder = (cell: { x: number; y: number }): { onKing: boolean; man: ManHit | null } => {
      const state = this.session.state;
      const size = cam.cellSize();
      const king = kingOf(state);
      const reach = Math.max(0.6, 28 / size.w);
      // The king is drawn standing up from the point he is at.
      const kingD = king !== undefined ? Math.hypot(king.x - cell.x, king.y - 0.4 - cell.y) : Infinity;
      const man = soldierAt(state, cell.x, cell.y, size, manReachAt(size.w, this.touch));
      const onKing = kingD < reach && (man === null || kingD * size.w <= man.d);
      return { onKing, man: onKing ? null : man };
    };

    this.stopListening.push(listenToField(this.stage, {
      tap: (sx, sy) => {
        if (!this.playing) return;
        const state = this.session.state;
        const { cell, spotId } = spotUnder(sx, sy);
        const { onKing, man } = whoUnder(cell);
        const b = spotId !== null ? buildingAt(state, spotId) : undefined;
        const squads = this.store.state.selection;
        const meaning = readTap({
          phase: state.phase,
          selection: squads,
          x: cell.x,
          y: cell.y,
          spotId,
          // A barracks is whatever keeps a squad: a house of an order on a tower's spot is one too.
          spotIsBarracks: b !== undefined && spotId !== null && Object.hasOwn(state.squads, spotId),
          spotCore: inPlot(spotId, cell),
          onKing,
          squad: man?.squad ?? null,
          squadClear: man?.clear ?? false,
        });
        switch (meaning.type) {
          case 'card':
            this.openCard(meaning.spotId);
            break;
          case 'squadHold':
            this.act({ type: 'squadHold', squads: [...squads], x: meaning.x, y: meaning.y });
            break;
          case 'squadFollow':
            if (this.act({ type: 'squadFollow', squads: [...squads] })) this.toast(UI.orderFollow);
            break;
          case 'squadHome':
            if (this.act({ type: 'squadHome', squads: [...squads] })) this.toast(UI.orderHome);
            break;
          case 'select':
            // The same state as a press on the squad's badge; a card gives way to it.
            this.closeCard();
            this.setSelection([meaning.squad]);
            break;
          case 'none':
            this.closeCard();
            break;
        }
      },
      drag: (dx, dy) => {
        // The camera is dragged about by day only: by night a finger on the field is the king's.
        if (!this.playing || this.session.state.phase !== 'day') return;
        this.wholeLand = false;
        cam.pan(dx, dy);
        this.store.set({ cameraFree: true });
      },
      zoom: (factor, sx, sy) => {
        if (!this.playing) return;
        if (this.session.state.phase !== 'day') {
          // By night there are two looks: out to the whole land, in to the king.
          if (factor < 0.97 && !this.wholeLand) this.overview();
          else if (factor > 1.03 && this.wholeLand) this.toKing();
          return;
        }
        this.wholeLand = false;
        cam.zoom(factor, sx, sy);
        this.store.set({ cameraFree: true });
      },
      stick: (on, ox, oy, x, y) => {
        if (!this.playing || !on) {
          this.want(0, 0);
          this.showStick(null);
          return;
        }
        this.want(x, y);
        this.showStick({ ox, oy, x, y });
      },
      hover: (sx, sy) => {
        // What a press here would do, shown before it: the spot whose card would open, or the squad that would be chosen.
        const under = this.playing ? spotUnder(sx, sy) : null;
        const squads = this.store.state.selection;
        const who = under ? whoUnder(under.cell) : null;
        const meaning = under && who ? readTap({
          phase: this.session.state.phase, selection: squads, x: under.cell.x, y: under.cell.y, spotId: under.spotId,
          spotIsBarracks: false, spotCore: inPlot(under.spotId, under.cell), onKing: who.onKing, squad: who.man?.squad ?? null, squadClear: who.man?.clear ?? false,
        }) : null;
        const spotId = meaning?.type === 'card' ? meaning.spotId : null;
        const squad = meaning?.type === 'select' ? meaning.squad : null;
        this.scene.setHover(spotId);
        this.scene.setHoverSquad(squad);
        this.stage.style.cursor = spotId !== null || squad !== null ? 'pointer' : 'default';
      },
      leave: () => {
        this.scene.setHover(null);
        this.scene.setHoverSquad(null);
      },
      cancel: () => {
        this.closeCard();
        this.setSelection([]);
      },
    }));

    this.stopListening.push(listenToKeys(window, {
      move: (x, y) => {
        this.keysHeld = { x, y };
        if (!this.active) this.opts.onMenuMove?.(x, y);
        if (!this.active || this.session.over) return;
        if (this.store.state.paused && (x !== 0 || y !== 0)) return;
        this.want(x, y);
      },
      ability: () => {
        if (!this.confirm()) this.ability();
      },
      nightKey: (down) => {
        if (down && this.confirm()) return;
        this.holdNight(down);
      },
      mute: () => this.toggleMute(),
      faster: () => this.toggleFast(),
      wholeLand: (down) => {
        if (!this.playing || this.store.state.paused) {
          this.peek.reset();
          return;
        }
        const act = down ? this.peek.down(performance.now(), this.wholeLand) : this.peek.up(performance.now());
        if (act === 'out') this.overview();
        else if (act === 'back') this.toKing();
      },
      escape: () => {
        if (this.store.state.help) {
          this.closeHelp();
          return;
        }
        if (!this.active) this.opts.onMenuEscape?.();
        if (!this.active || this.session.over) return;
        if (this.store.state.card !== null) this.closeCard();
        else if (this.store.state.selection.length > 0) this.setSelection([]);
        else this.setPaused(!this.store.state.paused);
      },
      squad: (which) => {
        if (which === 'all') this.pickSquad('all');
        else this.pickSquadAt(which);
      },
      info: (down) => this.setInfo(down),
      released: () => {
        // A key let go outside the window is never heard: the notes held by Alt go with the window.
        if (!this.touch) this.setInfo(false);
        this.peek.reset();
        this.keysHeld = { x: 0, y: 0 };
        if (this.active && !this.session.over) this.want(0, 0);
      },
    }));

    // At a desk the battle waits while the window is not the one being used.
    const blurred = (): void => {
      if (!this.touch && this.playing) this.setPaused(true);
    };
    window.addEventListener('blur', blurred);
    this.stopListening.push(() => window.removeEventListener('blur', blurred));

    // A phone held upright is asked to be turned, and the battle waits behind the request.
    try {
      const portrait = window.matchMedia('(orientation: portrait) and (max-width: 600px)');
      this.portrait = portrait;
      const turned = (): void => {
        if (portrait.matches && this.playing) this.setPaused(true);
      };
      portrait.addEventListener('change', turned);
      this.stopListening.push(() => portrait.removeEventListener('change', turned));
    } catch {
      // A browser that cannot tell: the request to turn the phone is shown all the same.
    }

    // A hidden tab, an incoming call: the battle waits.
    const hidden = (): void => {
      if (document.hidden && this.active && !this.session.over) this.setPaused(true);
    };
    document.addEventListener('visibilitychange', hidden);
    this.stopListening.push(() => document.removeEventListener('visibilitychange', hidden));
  }

  /**
   * A battle is on the screen: what it cannot begin without — the ground of its land, its buildings, its
   * figures — is sent for ahead of everything else. A player with the pictures already at hand sees
   * nothing of it; one who is ahead of them sees how far they are, and plays when they are here (or after
   * a while without them: the stand-ins are drawn until they come).
   */
  awaitArt(): void {
    clearInterval(this.artTimer);
    if (this.store.state.loading !== null) this.store.set({ loading: null });
    if (this.scene.artStatus().battle.ready) return;
    this.scene.hurryArt();
    const t0 = performance.now();
    let moved = t0, had = -1;
    this.artTimer = setInterval(() => {
      const art = this.scene.artStatus().battle;
      const now = performance.now(), waited = now - t0;
      if (art.done !== had) { had = art.done; moved = now; }
      // A line that brings nothing for so long is not waited on: the battle goes on with the stand-ins.
      if (art.ready || now - moved > ART_WAIT_MS) {
        clearInterval(this.artTimer);
        if (this.store.state.loading !== null) this.store.set({ loading: null });
      } else if (waited >= ART_VEIL_AFTER_MS) {
        const pct = Math.floor((100 * art.done) / Math.max(1, art.total));
        if (this.store.state.loading !== pct) this.store.set({ loading: pct });
      }
    }, 100);
  }

  destroy(): void {
    clearInterval(this.artTimer);
    for (const stop of this.stopListening) stop();
    this.stopListening = [];
    this.scene.onFrame(null);
    this.scene.onContext(null);
    this.guardNight(false);
    clearTimeout(this.toastTimer);
    clearTimeout(this.newsTimer);
    clearTimeout(this.holdTimer);
    clearTimeout(this.morningTimer);
    clearTimeout(this.bannerTimer);
  }
}
