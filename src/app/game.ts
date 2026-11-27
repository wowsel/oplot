/**
 * The game around a battle: the screen of lands, the saved battle and the records, the full
 * screen. One battle object lives through the whole visit; this decides what it plays.
 */
import type { Hints } from './hints';
import { createWorld, loadoutProblem, toSave, type Content, type Loadout } from '../sim';
import { loadoutOf, pick, rulesOf, startPick, type Pick, type PickInput, type PickRules } from '../ui/loadout/pick';
import type { DevModel, LoadoutModel, MenuModel, UiArt, UiLand, UiRecord, UiReplays } from '../ui/model';
import { UI } from '../ui/strings';
import type { BattleView } from '../view/battleView';
import type { GameAudio } from './audio';
import { Battle } from './battle';
import { EMPTY_LOADOUT, defaultLoadout, idleOn, isEmpty, newBattleLoadout, offered, onAgain, onNewBattle, storedOrDefault } from './loadout';
import { mutationsOpen } from './unlocks';
import { NICK_SETTING, REPLAYS_SETTING, type ReplayRecorder, type StoredReplay } from './replays';
import { ladder, landOpen, lockedBy, nextLand } from './unlocks';
import { TUTORIAL_SETTING, recordKey, type GameStorage, type LoadedBattle } from './storage';

export interface GameOptions {
  content: Content;
  landId: string;
  stage: HTMLElement;
  /** The element that goes full screen: the whole game, panels included. */
  root: HTMLElement;
  view: BattleView;
  storage: GameStorage;
  touch: boolean;
  newSeed: () => number;
  /** Where the panels find the pictures of the art. */
  art: UiArt;
  /** A frame of the battle threw. */
  onCrash(error: unknown): void;
  /** The sound of the game, if any. */
  sound?: GameAudio | null;
  /** Whether this page gives the lessons of the first battle at all (the developer's pages do not, unless asked). */
  lessons?: boolean;
  /** What a player is told once; none where nothing of the kind is told (the tests). */
  hints?: Hints | null;
  /** The lands that can be played; the others are shown as coming soon. Left out: every land (the developer's pages, the tests). */
  openLands?: readonly string[];
  /** Whether a land must be earned: the first is open, each of the others opens with a victory on the one before it (`unlocks.ts`). Left out: no land is closed for that (the developer's pages, the tests). */
  landsByVictory?: boolean;
  /** Whether the loadouts are open on this page. Left out: closed — a new battle is played with the empty loadout, and the last loadout is neither read nor written. */
  loadouts?: 'open' | 'closed';
  /** The loadout named in the address; the developer's pages only. */
  urlLoadout?: Loadout | null;
  /** The recorder of battles for the author; none where nothing is sent. */
  replays?: ReplayRecorder | null;
  /** False on a page that sends nothing whatever the player says: the switch is not shown there. */
  replaysOffered?: boolean;
}

export class Game implements MenuModel {
  readonly battle: Battle;
  screen: 'lands' | 'loadout' | 'battle' = 'lands';
  /** The screen of the loadout, while it is open. */
  choosing: LoadoutModel | null = null;
  /** The record kept with the battle being taken up from a save, until the battle has begun. */
  private resumed: StoredReplay | null = null;

  /** The settings of the records of battles, as the first screen shows them; null where nothing is ever sent. */
  get replays(): UiReplays | null {
    if (!this.opts.replays || this.opts.replaysOffered === false) return null;
    const nick = this.storage.setting(NICK_SETTING);
    return {
      on: this.storage.setting(REPLAYS_SETTING) !== false,
      nick: typeof nick === 'string' ? nick : '',
      setOn: (on) => { this.storage.setSetting(REPLAYS_SETTING, on); this.battle.store.bump(); },
      setNick: (text) => { this.storage.setSetting(NICK_SETTING, text.slice(0, 24)); this.battle.store.bump(); },
    };
  }
  /** The lands won in this visit: the storage may keep nothing. */
  private readonly wonHere = new Set<string>();
  /** The loadout last chosen on the screen in this visit: the storage may keep nothing. */
  private picked: Loadout | null = null;
  notices: string[] = [];
  dev: DevModel | null = null;
  private waiting: Extract<LoadedBattle, { kind: 'ok' }> | null = null;
  private readonly storage: GameStorage;
  private saveFailed = false;
  /** The game's data as each land has it (a land may have numbers of its own): worked out once a land. */
  private readonly landData = new Map<string, Content>();
  /** The lessons were over in this visit, even if that could not be written down. */
  private lessonsOver = false;
  /** The arrows held when the keys last spoke outside a battle. */
  private menuKeys = { x: 0, y: 0 };

  constructor(private readonly opts: GameOptions) {
    this.storage = opts.storage;
    if (!this.storage.available) this.notices.push(UI.noStorage);
    const loaded = this.storage.loadBattle(opts.content);
    if (loaded.kind === 'broken') this.notices.push(UI.saveBroken);
    if (loaded.kind === 'outdated') this.notices.push(loaded.gone === 'level' ? UI.saveLevelGone : UI.saveOutdated);
    if (loaded.kind === 'ok' && this.isOpen(loaded.state.landId)) this.waiting = loaded;

    const stored = this.storage.setting('quality');
    this.battle = new Battle({
      content: opts.content,
      landId: opts.landId,
      stage: opts.stage,
      view: opts.view,
      touch: opts.touch,
      canResume: () => this.storage.available,
      onPlayKey: () => {
        // On the screen of the loadout Enter takes the perk under the cursor; with no cursor, or with it on the button, it is «В бой».
        if (this.screen === 'loadout' && this.choosing) {
          const at = this.choosing.pick.cursor;
          if (at === null || at === 'start') this.choosing.start();
          else this.choosing.act({ kind: 'toggle', id: at });
        }
        if (this.screen !== 'lands') return;
        const land = this.waiting?.state.landId ?? opts.landId;
        if (this.waiting) this.play(land, 'continue');
        else this.choose(land);
      },
      loadoutsOpen: this.open,
      onMenuEscape: () => { if (this.screen === 'loadout') this.choosing?.back(); },
      onMenuMove: (x, y) => {
        // A step for every arrow that went down since the last word of the keys.
        const was = this.menuKeys;
        this.menuKeys = { x, y };
        if (this.screen !== 'loadout' || !this.choosing) return;
        const dx = Math.sign(x) !== Math.sign(was.x) ? Math.sign(x) : 0;
        const dy = Math.sign(y) !== Math.sign(was.y) ? Math.sign(y) : 0;
        if (dx !== 0) this.choosing.act({ kind: 'move', dx: dx as -1 | 1, dy: 0 });
        if (dy !== 0) this.choosing.act({ kind: 'move', dx: 0, dy: dy as -1 | 1 });
      },
      onAgain: () => this.again(),
      willTeach: (landId) => this.willTeach(landId),
      hints: opts.hints ?? null,
      everWon: () => this.won.length > 0,
      onCrash: opts.onCrash,
      newSeed: opts.newSeed,
      art: opts.art,
      onSave: (battle) => this.save(battle),
      onEnd: (battle) => this.finish(battle),
      onLeave: (battle, surrendered) => { this.opts.replays?.left(surrendered); this.leave(battle, surrendered); },
      onBegin: (battle, loaded) => {
        // A battle read from a save goes on with the record kept with it; the developer's tools load one without.
        const kept = loaded ? this.resumed : null;
        this.resumed = null;
        this.opts.replays?.begin(battle.session, () => battle.devBattle, kept);
      },
      onMark: (kind, value) => this.opts.replays?.mark(kind, value),
      toggleFullscreen: () => this.toggleFullscreen(),
      quality: stored === 'full' || stored === 'reduced' ? stored : null,
      onQuality: (quality) => { this.storage.setSetting('quality', quality); },
      sound: opts.sound ?? null,
      setting: (key) => this.storage.setting(key),
      setSetting: (key, value) => { this.storage.setSetting(key, value); },
      onLessonsDone: () => {
        this.lessonsOver = true;
        this.storage.setSetting(TUTORIAL_SETTING, true);
      },
    });
  }

  subscribe(fn: () => void): () => void {
    return this.battle.store.subscribe(fn);
  }

  get art(): UiArt {
    return this.opts.art;
  }

  /** Pictures have come, or failed to: the panels look again. */
  artChanged(): void {
    this.battle.store.bump();
  }

  /**
   * The lands the player has won: what opens the next land of the ladder and the mutations
   * (`landOpen`, `mutationsOpen` of `unlocks.ts` take this list).
   */
  get won(): string[] {
    return [...new Set([...this.storage.wonLands(), ...this.wonHere])];
  }

  get lands(): readonly UiLand[] {
    const won = this.won, opened = this.storage.openedLands();
    const order = ladder(this.opts.content);
    return Object.values(this.opts.content.lands).map((land) => ({
      id: land.id,
      lockedBy: this.opts.landsByVictory ? lockedBy(this.opts.content, won, land.id, opened) : null,
      step: order.indexOf(land.id) + 1,
      steps: order.length,
      march: land.march === true,
      holding: land.pinning === true,
      record: this.storage.record(recordKey(land.id)),
      recordPerks: this.storage.recordPerks(recordKey(land.id)),
      recordMutations: this.storage.recordMutations(recordKey(land.id)),
      soon: !this.isOpen(land.id),
      castleAt: {
        x: (land.castle.x + land.castle.w / 2) / land.width,
        y: (land.castle.y + land.castle.h / 2) / land.height,
        // Cells are wider than they are tall: 64 by 48 points.
        aspect: (land.width * 4) / (land.height * 3),
      },
    }));
  }

  /** Whether a land can be played on this page. */
  private isOpen(landId: string): boolean {
    if (this.opts.openLands && !this.opts.openLands.includes(landId)) return false;
    return !this.opts.landsByVictory || landOpen(this.opts.content, this.won, landId, this.storage.openedLands());
  }

  /** The game's data as it is written, before any land's own numbers. */
  get content(): Content {
    return this.opts.content;
  }

  get saved(): { landId: string; day: number } | null {
    const w = this.waiting;
    return w ? { landId: w.state.landId, day: w.state.day } : null;
  }

  /** The game's data for a land: with the land's own numbers where it has them. */
  private contentOf(landId: string): Content {
    let data = this.landData.get(landId);
    if (!data) {
      data = Object.hasOwn(this.opts.content.lands, landId) ? createWorld(this.opts.content, landId).content : this.opts.content;
      this.landData.set(landId, data);
    }
    return data;
  }

  /** Whether the loadouts are open on this page. */
  get open(): boolean {
    return this.opts.loadouts === 'open';
  }

  /** Whether a new battle on this land will be given the lessons: the first land, a page that gives them, and they are not over. */
  willTeach(landId: string): boolean {
    const first = Object.keys(this.opts.content.lands)[0];
    return landId === first && (this.opts.lessons ?? true) && !this.lessonsOver && this.storage.setting(TUTORIAL_SETTING) !== true;
  }

  get loadoutsOpen(): boolean {
    return this.open;
  }

  /**
   * The way to a new battle: the screen of the loadout where the loadouts are open; the empty
   * loadout, with no screen, for the battle that gives the lessons; elsewhere the battle at once, as
   * before there were loadouts. A stored battle is not touched until the battle really begins.
   */
  choose(landId: string): void {
    if (!this.isOpen(landId)) return;
    const what = onNewBattle({ open: this.open, fromUrl: this.opts.urlLoadout ?? null, willTeach: this.willTeach(landId) });
    // The battle with the lessons is played without perks: a beginner is not shown what he never chose.
    if (what === 'default') this.play(landId, 'new', EMPTY_LOADOUT);
    else if (what === 'screen') this.openChoice(landId);
    else this.play(landId, 'new');
  }

  /** Opens the screen of the loadout with the last loadout chosen, or the default one. */
  private openChoice(landId: string, picked: Loadout | null = null): void {
    const content = this.contentOf(landId);
    const order = Object.keys(content.mods);
    const all = offered(content, landId);
    // The mutations are the player's after a victory on any land; the developer's pages have them at once.
    const rules: PickRules = rulesOf(content, all.perks, defaultLoadout(content).perks, { ids: all.mutations, open: this.mutationsAreOpen(content), landId }, content.lands[landId]?.perksOff ?? []);
    let state: Pick = startPick(rules, storedOrDefault(content, picked ?? this.lastLoadout(), landId));
    const game = this;
    // Told once: the screen opens with a loadout ready to be played.
    const intro = this.opts.hints?.fresh('perks') ?? false;
    this.choosing = {
      landId,
      idle: idleOn(content, landId),
      marchForms: content.lands[landId]?.march === true ? Object.keys(content.mods).filter((id) => content.mods[id].march !== undefined) : [],
      rules,
      intro,
      get pick() { return state; },
      act(input: PickInput) {
        state = pick(state, input, rules);
        game.battle.store.bump();
      },
      start() {
        game.opts.hints?.seen('perks');
        const loadout = loadoutOf(state, order);
        // A choice that could not be written down is still played.
        game.picked = loadout;
        game.storage.setLastLoadout(loadout);
        game.choosing = null;
        game.play(landId, 'new', loadout);
      },
      back() {
        game.choosing = null;
        game.screen = 'lands';
        game.battle.store.bump();
      },
    };
    this.screen = 'loadout';
    // The phone takes the whole screen already here: the press is the player's, and the choice needs the room.
    if (this.battle.touch) this.enterFullscreen();
    this.battle.store.bump();
  }

  private mutationsAreOpen(content: Content): boolean {
    return this.opts.landsByVictory !== true || mutationsOpen(content, this.won);
  }

  /** The loadout last chosen on the screen: remembered here too, for a browser that keeps nothing. */
  private lastLoadout(): { perks: string[]; mutations: string[] } | null {
    return this.picked ? { perks: [...this.picked.perks], mutations: [...this.picked.mutations] } : this.storage.lastLoadout();
  }

  /** «Ещё раз» on the result: a player who has never seen the choice is shown it; true then. */
  private again(): boolean {
    const what = onAgain({ open: this.open, fromUrl: this.opts.urlLoadout ?? null });
    if (what !== 'screen') return false;
    const landId = this.battle.landId;
    // The perks of the battle just played are the ones picked; after the battle of the lessons, played without perks, the game's own first choice.
    const played = this.battle.session.state.loadout;
    this.battle.standDown();
    this.openChoice(landId, isEmpty(played) && this.lastLoadout() === null ? null : played);
    return true;
  }

  /** `loadout` is the loadout of a new battle; left out, it is the one of the address, of the last battle, or the empty one. Not read for 'continue'. */
  play(landId: string, how: 'new' | 'continue', loadout?: Loadout): void {
    this.tryPlay(landId, how, loadout);
  }

  /** The same, saying what is wrong with the loadout when the game refuses it; null when the battle began. */
  tryPlay(landId: string, how: 'new' | 'continue', loadout?: Loadout): string | null {
    if (!this.isOpen(landId)) return 'the land is not open';
    const content = this.contentOf(landId);
    const set = how === 'new'
      ? loadout ?? newBattleLoadout({ content, open: this.open, fromUrl: this.opts.urlLoadout ?? null, stored: this.open ? this.lastLoadout() : null, landId, mutationsOpen: this.mutationsAreOpen(content) })
      : undefined;
    // A loadout the game would refuse touches nothing: the stored battle stays.
    const problem = set ? loadoutProblem(content, set) : null;
    if (problem !== null) return problem;
    // On a phone the game takes the whole screen and turns it on its side; a browser that refuses is no obstacle.
    if (this.battle.touch) this.enterFullscreen();
    const loaded = how === 'continue' ? this.waiting : null;
    this.resumed = loaded?.replay ?? null;
    this.waiting = null;
    if (!loaded) this.storage.clearBattle();
    this.choosing = null;
    this.screen = 'battle';
    this.battle.begin(loaded ?? undefined, landId, set);
    this.battle.awaitArt();
    return null;
  }

  /** Writes the battle down. Only a day can be written: the caller asks at the right moments. */
  private save(battle: Battle): void {
    const { state, world } = battle.session;
    if (state.phase !== 'day') return;
    const ok = this.storage.saveBattle(toSave(state, world), battle.devBattle, battle.stats, this.opts.replays?.stored ?? null);
    if (!ok && !this.saveFailed && this.storage.available === false) {
      // Said once: the battle goes on without saves.
      this.saveFailed = true;
      battle.toast(UI.noStorage);
    }
  }

  /** Called by the developer's tools after they have changed the battle: the save must show the change. */
  saveNow(): void {
    this.save(this.battle);
  }

  private scoreOf(battle: Battle): number {
    return battle.session.state.nightScores.reduce((a, b) => a + b, 0);
  }

  private finish(battle: Battle): UiRecord {
    this.storage.clearBattle();
    const landId = battle.session.state.landId;
    const key = recordKey(landId);
    // The land a victory here would open, if it is still closed: told on the result when this victory opens it.
    const next = nextLand(this.opts.content, landId);
    const closed = next !== null && this.opts.landsByVictory === true && !landOpen(this.opts.content, this.won, next, this.storage.openedLands());
    // A victory is written down: it opens the next land. Not the developer's.
    if (battle.session.state.phase === 'won' && !battle.devBattle) {
      this.wonHere.add(landId);
      this.storage.markWon(landId);
    }
    const landOpened = closed && next !== null && landOpen(this.opts.content, this.won, next, this.storage.openedLands()) ? next : null;
    // A battle the developer's tools have touched sets no record.
    const isNew = !battle.devBattle && this.storage.offerRecord(key, this.scoreOf(battle), battle.session.state.loadout.perks, battle.session.state.loadout.mutations);
    return { best: this.storage.record(key), isNew, perks: this.storage.recordPerks(key), mutations: this.storage.recordMutations(key), landOpened };
  }

  private leave(battle: Battle, surrendered: boolean): void {
    if (surrendered) {
      // The nights survived count: giving up is no worse than losing the next night.
      this.storage.clearBattle();
      if (!battle.devBattle) this.storage.offerRecord(recordKey(battle.session.state.landId), this.scoreOf(battle), battle.session.state.loadout.perks, battle.session.state.loadout.mutations);
    }
    // A battle left unfinished waits in the storage as it was last written down, and is offered again.
    const kept = this.storage.loadBattle(this.opts.content);
    this.waiting = kept.kind === 'ok' && this.isOpen(kept.state.landId) ? kept : null;
    this.choosing = null;
    this.screen = 'lands';
    this.battle.store.bump();
  }

  /* ---------- the full screen ---------- */

  private enterFullscreen(): void {
    const root = this.opts.root;
    try {
      if (!document.fullscreenElement && root.requestFullscreen) {
        root.requestFullscreen({ navigationUI: 'hide' })
          .then(() => this.lockLandscape())
          .catch(() => { /* The browser said no: the game plays in its window. */ });
      } else this.lockLandscape();
    } catch {
      // A browser without the full screen.
    }
  }

  private lockLandscape(): void {
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      orientation.lock?.('landscape').catch(() => { /* Not a phone, or not allowed. */ });
    } catch {
      // A browser without the orientation lock.
    }
  }

  toggleFullscreen(): void {
    try {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else this.enterFullscreen();
    } catch {
      // Nothing to leave.
    }
  }
}
