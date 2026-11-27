import { HIDDEN_PERKS } from './loadout';
/**
 * The developer's tools, switched on by `?dev=1` in the address: a panel (jump to a day, gold,
 * speed, a castle that cannot fall, the readout, the journal) and the hooks the browser check and
 * the console use. The game has no commands for any of this: a day and gold are changed by
 * editing a save and loading it; the castle is kept whole by healing it after every step. A battle
 * so touched is marked: its journal does not play back, and it sets no record.
 */
import { OWNERMIXED, STRATEGIES, lead, newHand, nextPurchase, postSquads, strategyOf, takeStation, walkToStation } from '../balance';
import { REPLAY_LEVEL, unpackLog, type PackedLog } from './replays';
import { TICKS_PER_SECOND, footprintOf, fromSave, kingOf, replay, toSave, type Command, type GameState, type Loadout } from '../sim';
import type { DevModel } from '../ui/model';
import { UI } from '../ui/strings';
import { AudioEngine, type Cue } from '../audio/engine';
import type { ArtStatus, BattleView } from '../view/battleView';
import { holdViewClock } from '../view/clock';
import { DRIPS_MAX, FLIGHT_TICKS, PUDDLES_MAX, THROW_EVERY_TICKS } from '../view/tar';
import type { GameAudio } from './audio';
import { TAR_BURN, TAR_SPLASH, TAR_THROW } from './sounds';
import type { Game } from './game';
import { editSave } from './storage';

export interface DevHooks extends DevModel {
  readonly game: Game;
  readonly state: GameState;
  /** Plays on without drawing until `done` says so or the battle ends; ends every day it meets. Returns the steps made. */
  runUntil(done: (state: GameState) => boolean, maxSteps?: number): number;
  /** Where the middle of a building spot, a point of the land, or the king is on the page, in points. */
  screenOfSpot(spotId: string): { x: number; y: number } | null;
  screenOfCell(x: number, y: number): { x: number; y: number };
  screenOfKing(): { x: number; y: number } | null;
  timings(): { stepMs: number; frameMs: number; fps: number };
  /** The tar tower's picture in numbers: its beat and the flight of a glob in steps, and how many puddles and drops may lie at once. */
  tarLimits(): { everyTicks: number; flightTicks: number; puddles: number; drips: number };
  /** How the loading of the pictures went. */
  art(): ArtStatus;
  /** The perks the game keeps from the player for now: the checks leave them out too. */
  hiddenPerks: readonly string[];
  /** Sets how much of the air is drawn, as the player would in the pause. */
  setQuality(quality: 'full' | 'reduced'): void;
  /** Makes the next frame throw: to see what the player is shown when the game breaks. */
  crash(): void;
  /**
   * Makes `steps` steps of the battle that are shown as in play (blows, falls, flashes), and holds the
   * scene's clock at `clockMs` — null lets it run. With the battle's speed at nought, this is how the
   * check looks at a fight a tenth of a second at a time.
   */
  stepShown(steps: number, clockMs: number | null): void;
  readonly quality: 'full' | 'reduced';
  /** The sound of the game, for the browser check. */
  readonly sound: GameAudio | null;
  /**
   * Mixes a crowded moment offline, the way the game would sound it: a loud theme and as many loud
   * blows as the limit lets through. Returns the highest sample, 1 being the top of the scale.
   */
  /** A crowded moment mixed offline: a loud theme and forty loud blows at once; with `tarTowers`, as many tar towers throwing and bursting at the same moment and the bed of their tar at its loudest on top. */
  mixPeak(tarTowers?: number): Promise<{ peak: number; voices: number; tar: number }>;
  /** Plays `steps` steps of the battle and writes down every sound the game asks for, and when (ms of the battle). */
  recordSteps(steps: number): { t: number; cue: Cue }[];
  /**
   * Measures the sounds of the game offline: each sound alone (its peak, its loudest moment), and a
   * mix of the late-night theme with the sounds of a recorded stretch of battle.
   */
  audioReport(timeline: { t: number; cue: Cue }[]): Promise<AudioReport>;
  /**
   * Lets a bot of the balance run play the battle on, without drawing, to its end or until `done`
   * says so: it buys by day, walks the king to his station and leads him by night. The battle is
   * marked as the developer's. Returns the steps made.
   */
  playBot(strategyId?: string, done?: (state: GameState) => boolean, maxSteps?: number): number;
  /** Starts a new battle on the land with the loadout, as if a player had chosen it. Returns what is wrong with the loadout, or null. */
  playWith(landId: string, loadout: Loadout): string | null;
  /** Plays a record of a battle (an envelope as it is sent) in the game's own rules: whether it arrives at its sealed digest, and the nights' scores it ends with. */
  checkReplay(envelope: { difficulty: string; log: PackedLog | null }): { ok: boolean; nights: number[]; error?: string };
  /** How many things the scene and the page hold now. */
  census(): Record<string, number>;
  /**
   * A bot of the balance run for a battle played in the open, at the game's own pace: `buy` makes the
   * day's purchases and posts the squads (what it did, as text), `post` only posts them; `step` gives the king's commands for
   * this moment, by day (the walk to his station) and by night. The record is a strategy's id with
   * probes (`sensible+knights`), or `ownermixed`.
   */
  bot(record: string): { buy(): string[]; post(): void; step(): void };
}

export interface AudioReport {
  keys: Record<string, { peak: number; loudest: number; seconds: number }>;
  mix: { seconds: number; peak: number; shortTerm: number; integrated: number; aboveKnee: number; music: number; sfx: number; voices: number };
}

/** Decibels of a level, 1 being the top of the scale. */
const db = (v: number): number => (v > 0 ? 20 * Math.log10(v) : -120);

/**
 * Loudness of a sound the way broadcast meters judge it (ITU-R BS.1770, K-weighting): its loudest
 * stretch of `windowSec`, and its mean over the whole, in LUFS. Measured offline.
 */
async function loudness(buffer: AudioBuffer, windowSec: number): Promise<{ max: number; mean: number }> {
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const shelf = ctx.createBiquadFilter();
  shelf.type = 'highshelf';
  shelf.frequency.value = 1681;
  shelf.gain.value = 4;
  const high = ctx.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 38;
  high.Q.value = 0.5;
  src.connect(shelf).connect(high).connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  const rate = out.sampleRate;
  const win = Math.max(1, Math.floor(windowSec * rate));
  const step = Math.max(1, Math.floor(0.1 * rate));
  const chans = Array.from({ length: out.numberOfChannels }, (_, c) => out.getChannelData(c));
  const msOf = (from: number, to: number): number => {
    let sum = 0;
    for (const d of chans) for (let i = from; i < to; i += 1) sum += d[i] * d[i];
    return sum / Math.max(1, to - from);
  };
  let max = -120;
  for (let i = 0; i + win <= out.length || i === 0; i += step) {
    const ms = msOf(i, Math.min(out.length, i + win));
    max = Math.max(max, -0.691 + 10 * Math.log10(ms || 1e-12));
    if (i + win > out.length) break;
  }
  const mean = -0.691 + 10 * Math.log10(msOf(0, out.length) || 1e-12);
  return { max, mean };
}

/** Seconds of a day the bot's king gets to walk to his station. */
const BOT_WALK_SEC = 20;

export const devEnabled = (search: string): boolean => new URLSearchParams(search).get('dev') === '1';

export function installDevHooks(game: Game, view: BattleView, stage: HTMLElement, sound: GameAudio | null = null): DevHooks {
  const battle = game.battle;
  const onPage = (x: number, y: number): { x: number; y: number } => {
    const r = stage.getBoundingClientRect();
    const p = view.camera.worldToScreen(x, y);
    return { x: r.left + p.x, y: r.top + p.y };
  };

  /** Changes the battle by way of its save. Only by day: a night is not saved. */
  const edit = (change: { day?: number; gold?: number }): boolean => {
    const { state, world } = battle.session;
    if (!battle.active || state.phase !== 'day') {
      battle.toast(UI.devDayOnly);
      return false;
    }
    const loaded = fromSave(editSave(toSave(state, world), change), world.content);
    if (!loaded) {
      battle.toast(UI.devRefused);
      return false;
    }
    battle.begin({ state: loaded, dev: true, stats: battle.stats });
    game.saveNow();
    return true;
  };

  const hooks: DevHooks = {
    game,
    get state() {
      return battle.state;
    },
    get speed() {
      return battle.speed;
    },
    get invulnerable() {
      return battle.invulnerable;
    },
    runUntil: (done, maxSteps = 400_000) => battle.runUntil(done, maxSteps),
    screenOfSpot(spotId) {
      const r = footprintOf(battle.world, spotId);
      return r ? onPage(r.x + r.w / 2, r.y + r.h / 2) : null;
    },
    screenOfCell: (x, y) => onPage(x, y),
    screenOfKing() {
      const king = kingOf(battle.state);
      return king ? onPage(king.x, king.y - 0.4) : null;
    },
    setSpeed(times) {
      battle.speed = Math.max(1, Math.min(16, Math.round(times)));
      battle.store.bump();
    },
    setInvulnerable(on) {
      battle.invulnerable = on;
      if (on) battle.devBattle = true;
      battle.store.bump();
    },
    jumpToDay: (day) => edit({ day }),
    giveGold: (amount) => edit({ gold: battle.state.gold + amount }),
    readout: () => ({ fps: battle.fps, stepMs: battle.stepMs }),
    timings: () => ({ stepMs: battle.stepMs, frameMs: battle.frameMs, fps: battle.fps }),
    tarLimits: () => ({ everyTicks: THROW_EVERY_TICKS, flightTicks: FLIGHT_TICKS, puddles: PUDDLES_MAX, drips: DRIPS_MAX }),
    art: () => view.artStatus(),
    hiddenPerks: HIDDEN_PERKS,
    setQuality: (quality) => battle.setQuality(quality, true),
    crash: () => { battle.failNextFrame = true; },
    stepShown(steps, clockMs) {
      holdViewClock(clockMs);
      battle.stepShown(steps);
    },
    recordSteps(steps) {
      // The battle is played on step by step, as fast as it goes, with the sounds asked for at the
      // time of the battle: thirty steps to a second, whatever the machine.
      const engine = sound?.engine;
      if (!engine || !sound) return [];
      const play = engine.play.bind(engine);
      const out: { t: number; cue: Cue }[] = [];
      let t = 0;
      engine.play = (cues) => {
        for (const cue of cues) out.push({ t, cue: { ...cue } });
      };
      const ear = {
        toScreen: (x: number, y: number) => view.camera.worldToScreen(x, y),
        width: stage.clientWidth,
        height: stage.clientHeight,
      };
      const session = battle.session;
      const stop = session.onEvents((events) => sound.events(events, session.state, session.world, ear));
      try {
        for (let i = 0; i < steps && !session.over; i += 1) {
          t = (i * 1000) / TICKS_PER_SECOND;
          session.tick();
          // What is heard without an event: the tar towers.
          sound.standing(session.state, session.world, ear, false);
        }
      } finally {
        stop();
        engine.play = play;
      }
      return out;
    },
    async audioReport(timeline) {
      const rate = 44100;
      const report: AudioReport = { keys: {}, mix: { seconds: 0, peak: 0, shortTerm: 0, integrated: 0, aboveKnee: 0, music: 0, sfx: 0, voices: 0 } };
      // Each sound alone.
      const list = await (await fetch('./assets/audio/audio.json', { cache: 'no-cache' })).json() as { sfx: Record<string, { files: string[] }> };
      const decoder = new OfflineAudioContext(1, 1, rate);
      for (const [key, e] of Object.entries(list.sfx)) {
        let peak = 0, loudest = -120, seconds = 0;
        for (const f of e.files) {
          const b = await decoder.decodeAudioData(await (await fetch(`./assets/audio/${f}`)).arrayBuffer());
          for (let c = 0; c < b.numberOfChannels; c += 1) for (const v of b.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
          loudest = Math.max(loudest, (await loudness(b, Math.min(0.4, b.duration))).max);
          seconds = Math.max(seconds, b.duration);
        }
        report.keys[key] = { peak: +db(peak).toFixed(1), loudest: +loudest.toFixed(1), seconds: +seconds.toFixed(2) };
      }
      // The mix: the late night's theme and its sounds, with the recorded battle over them.
      const lead = 3;
      const span = timeline.length ? timeline[timeline.length - 1].t / 1000 : 0;
      const seconds = Math.min(20, lead + span + 1.5);
      const render = async (music: number, sfx: number): Promise<{ buffer: AudioBuffer; voices: number }> => {
        const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
        const engine = new AudioEngine({ context: ctx });
        await engine.load();
        await engine.ready(['night.late', 'ambience.night']);
        engine.setVolumes({ music, sfx, muted: false });
        engine.music({ theme: 'night.late', ambience: 'ambience.night' });
        let i = 0;
        while (i < timeline.length) {
          const t = timeline[i].t;
          const batch: Cue[] = [];
          for (; i < timeline.length && timeline[i].t === t; i += 1) batch.push({ ...timeline[i].cue, at: lead + t / 1000 });
          engine.play(batch);
        }
        return { buffer: await ctx.startRendering(), voices: engine.started };
      };
      const tail = (b: AudioBuffer): AudioBuffer => {
        // The measured stretch begins when the theme has faded in.
        const from = Math.floor(lead * rate);
        const out = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: Math.max(1, b.length - from), sampleRate: rate });
        for (let c = 0; c < b.numberOfChannels; c += 1) out.copyToChannel(b.getChannelData(c).subarray(from), c);
        return out;
      };
      const full = await render(0.6, 0.8);
      const b = tail(full.buffer);
      let peak = 0, above = 0, n = 0;
      for (let c = 0; c < b.numberOfChannels; c += 1) {
        for (const v of b.getChannelData(c)) {
          const a = Math.abs(v);
          peak = Math.max(peak, a);
          if (a > 0.7) above += 1;
          n += 1;
        }
      }
      const whole = await loudness(b, 3);
      const musicOnly = await loudness(tail((await render(0.6, 0)).buffer), 3);
      const sfxOnly = await loudness(tail((await render(0, 0.8)).buffer), 3);
      report.mix = {
        seconds: +(seconds - lead).toFixed(1), peak: +db(peak).toFixed(2), shortTerm: +whole.max.toFixed(1), integrated: +whole.mean.toFixed(1),
        aboveKnee: +(above / n).toFixed(5), music: +musicOnly.mean.toFixed(1), sfx: +sfxOnly.mean.toFixed(1), voices: full.voices,
      };
      return report;
    },
    async mixPeak(tarTowers = 0) {
      const rate = 44100;
      const ctx = new OfflineAudioContext(2, rate * 2, rate);
      const tone = (sec: number, hz: number): AudioBuffer => {
        const b = ctx.createBuffer(2, Math.floor(rate * sec), rate);
        for (let c = 0; c < 2; c += 1) {
          const d = b.getChannelData(c);
          for (let i = 0; i < d.length; i += 1) d[i] = Math.sin((2 * Math.PI * hz * i) / rate) * (i % 997 < 3 ? 1 : 0.98);
        }
        return b;
      };
      const engine = new AudioEngine({ context: ctx });
      const blows: Record<string, AudioBuffer> = {};
      for (let i = 0; i < 40; i += 1) blows[`blow${i}`] = tone(0.8, 180 + i * 37);
      engine.useBuffers(blows, { theme: { buffer: tone(2, 110), entry: { loop: true } } });
      engine.setVolumes({ music: 1, sfx: 1, muted: false });
      engine.music({ theme: 'theme', ambience: null });
      // The tar towers with it: every one throws and every glob bursts at the same moment, over their bed.
      // They ask first: the blows after them fill what is left of the voices.
      if (tarTowers > 0) {
        engine.ambient(TAR_BURN, 1);
        engine.play(Array.from({ length: tarTowers }, () => ({ key: TAR_THROW, pan: 0, gain: 1 })));
        engine.play(Array.from({ length: tarTowers }, () => ({ key: TAR_SPLASH, pan: 0, gain: 1 })));
      }
      const tar = engine.started;
      engine.play(Object.keys(blows).map((key) => ({ key, pan: 0, gain: 1 })));
      const voices = engine.started;
      const out = await ctx.startRendering();
      let peak = 0;
      for (let c = 0; c < out.numberOfChannels; c += 1) for (const v of out.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
      return { peak, voices, tar };
    },
    sound,
    get quality() {
      return battle.quality;
    },
    playWith: (landId, loadout) => game.tryPlay(landId, 'new', loadout),
    checkReplay(envelope) {
      try {
        if (!envelope.log) return { ok: false, nights: [], error: 'no journal' };
        // A record of the game with levels, made on a level that is no more, cannot be played over.
        if (envelope.difficulty !== REPLAY_LEVEL) return { ok: false, nights: [], error: 'the level was removed' };
        const { state } = replay(game.content, unpackLog(envelope.log));
        return { ok: true, nights: [...state.nightScores] };
      } catch (e) {
        return { ok: false, nights: [], error: e instanceof Error ? e.message : String(e) };
      }
    },
    census: () => ({ ...view.census(), dom: document.getElementsByTagName('*').length }),
    bot(record) {
      const strategy = record === OWNERMIXED.id ? OWNERMIXED : strategyOf(record);
      const hand = newHand(strategy.king, battle.session.state.seed);
      return {
        buy() {
          const { session } = battle;
          const { state, world } = session;
          const made: string[] = [];
          for (let cmd = nextPurchase(state, world, strategy); cmd && session.dispatch(cmd).ok; cmd = nextPurchase(state, world, strategy)) {
            made.push(cmd.type === 'build' ? `${cmd.spotId}=${cmd.variantId}` : cmd.type === 'upgrade' ? `${cmd.spotId}+` : cmd.type);
          }
          this.post();
          return made;
        },
        post() {
          const { session } = battle;
          const { state, world } = session;
          for (const cmd of postSquads(state, world, hand, strategy.posts?.(state, world))) session.dispatch(cmd);
          takeStation(state, world, hand);
        },
        step() {
          const { session } = battle;
          const { state, world } = session;
          if (state.phase !== 'day' && state.phase !== 'night') return;
          const cmds = state.phase === 'night' ? lead(state, world, hand) : walkToStation(state, world, hand);
          if (cmds.length === 0 && state.phase === 'day') session.dispatch({ type: 'move', x: 0, y: 0 });
          for (const cmd of cmds) session.dispatch(cmd);
        },
      };
    },
    playBot(strategyId = 'sensible', done = () => false, maxSteps = 400_000) {
      // A row of the general list plays as it always has; any other record (`towers-mix`, `sensible+order`) is
      // read as the balance run reads it, and such a row's squads are posted where the row wants them.
      const listed = STRATEGIES.find((x) => x.id === strategyId);
      let strategy = listed;
      if (!strategy) {
        try {
          strategy = strategyOf(strategyId);
        } catch {
          return 0;
        }
      }
      if (!battle.active) return 0;
      battle.devBattle = true;
      const { session } = battle;
      const world = session.world;
      const hand = newHand(strategy.king, session.state.seed);
      let day = 0;
      let walk = 0;
      return battle.runWith((state): readonly Command[] | null => {
        if (done(state)) return null;
        if (state.phase !== 'day') return lead(state, world, hand);
        if (day !== state.day) {
          // A new day: the buying, then the way to where the king waits for the night.
          day = state.day;
          for (let cmd = nextPurchase(state, world, strategy); cmd && session.dispatch(cmd).ok; cmd = nextPurchase(state, world, strategy));
          if (!listed) for (const cmd of postSquads(state, world, hand, strategy.posts?.(state, world))) session.dispatch(cmd);
          takeStation(state, world, hand);
          walk = BOT_WALK_SEC * TICKS_PER_SECOND;
        }
        const steps = walk > 0 ? walkToStation(state, world, hand) : [];
        walk -= 1;
        return steps.length > 0 ? steps : [{ type: 'move', x: 0, y: 0 }, { type: 'startNight' }];
      }, maxSteps);
    },
    exportLog() {
      const { session } = battle;
      const text = JSON.stringify({ dev: battle.devBattle, difficulty: REPLAY_LEVEL, sealed: session.sealed, current: session.log });
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `oplot-journal-day${session.state.day}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
  game.dev = hooks;
  (window as unknown as { __oplot: DevHooks }).__oplot = hooks;
  return hooks;
}
