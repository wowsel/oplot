/**
 * The sound of the game, tied to the rest: the engine of `src/audio`, the music chosen by where the
 * game is, the sounds of the events, the player's volumes kept with his other settings, and the
 * gestures that let the browser sound at all.
 */
import { AudioEngine, DEFAULT_VOLUMES, type Volumes } from '../audio/engine';
import { MusicDirector, type MusicMoment } from '../audio/music';
import type { GameEvent, GameState, World } from '../sim';
import { SoundCues, TAR_BURN, type Ear } from './sounds';
import type { GameStorage } from './storage';

const MUSIC = 'music';
const SFX = 'sfx';
const MUTED = 'muted';

export class GameAudio {
  readonly engine: AudioEngine;
  private readonly director = new MusicDirector();
  private readonly table = new SoundCues();
  private volumes: Volumes;

  constructor(private readonly storage: GameStorage, engine?: AudioEngine) {
    this.engine = engine ?? new AudioEngine({ onThemeEnded: (theme) => this.director.ended(theme) });
    const num = (key: string, fallback: number): number => {
      const v = storage.setting(key);
      return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
    };
    this.volumes = {
      music: num(MUSIC, DEFAULT_VOLUMES.music),
      sfx: num(SFX, DEFAULT_VOLUMES.sfx),
      muted: storage.setting(MUTED) === true,
    };
    this.engine.setVolumes(this.volumes);
  }

  get music(): number {
    return this.volumes.music;
  }

  get sfx(): number {
    return this.volumes.sfx;
  }

  get muted(): boolean {
    return this.volumes.muted;
  }

  setVolume(which: 'music' | 'sfx', value: number): void {
    const v = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
    this.volumes = { ...this.volumes, [which]: v };
    this.engine.setVolumes(this.volumes);
    this.storage.setSetting(which === 'music' ? MUSIC : SFX, v);
  }

  toggleMute(): void {
    this.volumes = { ...this.volumes, muted: !this.volumes.muted };
    this.engine.setVolumes(this.volumes);
    this.storage.setSetting(MUTED, this.volumes.muted);
  }

  /**
   * Starts listening for the gestures that let the browser sound, and for the tab being hidden.
   * A press is not enough on some phones: the sound is let out when the finger or the key comes up.
   */
  listen(target: Window): () => void {
    const unlock = (): void => this.engine.unlock();
    const kinds = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    for (const k of kinds) target.addEventListener(k, unlock, true);
    const hidden = (): void => this.engine.sleep(target.document.hidden);
    target.document.addEventListener('visibilitychange', hidden);
    return () => {
      for (const k of kinds) target.removeEventListener(k, unlock, true);
      target.document.removeEventListener('visibilitychange', hidden);
    };
  }

  /** Every frame: the music for where the game is, softer in the pause. */
  frame(moment: MusicMoment, paused: boolean): void {
    this.engine.setDucked(paused);
    // The director speaks of themes by their plain names; the engine, which knows the list, finds the land's own.
    this.engine.music(this.director.update(moment), moment.screen === 'battle' ? moment.landId ?? null : null);
    // Outside a battle nothing burns.
    if (moment.screen !== 'battle') this.engine.ambient(TAR_BURN, 0);
  }

  /** The sounds of a batch of events, heard from where the camera is. */
  events(events: readonly GameEvent[], state: GameState, world: World, ear: Ear): void {
    if (events.some((e) => e.type === 'nightStarted' || e.type === 'battleEnded')) this.engine.reset();
    this.engine.play(this.table.cues(events, state, world, ear));
  }

  /**
   * What is heard of the battle as it stands, without any event: every frame of a battle. The tar
   * towers' throws and bursts, and the one bed of burning tar — silent in the pause.
   */
  standing(state: GameState, world: World, ear: Ear, paused: boolean): void {
    const tar = this.table.tar(state, world, ear);
    this.engine.play(tar.cues);
    this.engine.ambient(TAR_BURN, paused ? 0 : tar.bed.level, tar.bed.pan);
  }

  /** A sound of the interface. */
  ui(key: 'ui.click' | 'ui.deny' | 'ui.open'): void {
    this.engine.play([{ key, pan: 0, gain: 1, bus: 'ui' }]);
  }

  /** A new battle: the shots of the old one are forgotten. */
  reset(): void {
    this.table.reset();
    this.engine.reset();
  }
}
