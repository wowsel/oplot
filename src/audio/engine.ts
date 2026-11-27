/**
 * The sound of the game on the Web Audio of the browser: one context, three buses (music, sounds,
 * the interface) into one volume and a limiter. Everything is fetched and decoded by the game
 * itself, never played through `<audio>`. Until the player has touched the game the browser keeps
 * the context silent: until then nothing sounds, and nothing fails.
 */
import { NO_SOUNDS, readAudioList, type AudioList, type MusicEntry } from './list';
import { VoiceLimiter } from './limiter';
import { mixOf } from './mix';
import { SYNTH } from './synth';
import type { MusicChoice } from './music';

/** One sound to play: what, where between the ears (−1…1), how loud (0…1). */
export interface Cue {
  key: string;
  pan: number;
  gain: number;
  /** The interface's own sounds go on their bus, the rest on that of the sounds. */
  bus?: 'sfx' | 'ui';
  /** The sound to play when the list has none under `key`: the older, plainer one. */
  or?: string;
  /** A sound heard often: its pitch wanders a little, so that it does not sound like a machine. */
  vary?: boolean;
  /** When to sound, in the time of the context; now when not given. For a check that mixes ahead. */
  at?: number;
}

export interface Volumes {
  /** 0…1 each. */
  music: number;
  sfx: number;
  muted: boolean;
}

export const DEFAULT_VOLUMES: Volumes = { music: 0.6, sfx: 0.8, muted: false };

/** The folder of the sounds, next to the page. */
export const AUDIO_BASE = './assets/audio/';
/** How long a theme takes to give way to the next. */
export const FADE_SEC = 2.5;
/** How loud the music is while the game waits in the pause. */
const DUCKED = 0.3;
/** The sounds of the place, under the music. */
const AMBIENCE_GAIN = 0.45;
/** A bed of sound under a fight (tar that burns) follows its loudness this slowly, and is put away after this long silent. */
const BED_FOLLOW_SEC = 0.35;
const BED_REST_SEC = 2.5;
/** A theme that is missing is replaced by this one. */
const STAND_INS: Record<string, string> = { 'night.late': 'night' };
/** After this theme this one is likely: it is decoded ahead, so that it starts on time. */
const NEXT: Record<string, string> = { title: 'day', day: 'night', dawn: 'day', night: 'dawn', 'night.late': 'dawn' };

function digest(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

interface Track {
  /** The theme as the game asks for it (`day`), and the name in the list it is played under (`day.stonepass`). */
  key: string;
  name: string;
  entry: MusicEntry;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** When, in the time of the context, it began; and when it next comes round, for a loop. */
  startedAt: number;
  lapAt: number;
  lap: number;
  done: boolean;
}

export interface EngineOptions {
  base?: string;
  fetch?: typeof fetch;
  /** The context to play into: by default the browser's own, made at the first touch. A check renders into an offline one. */
  context?: BaseAudioContext;
  /** A theme has played through, or a looping one has gone round once. */
  onThemeEnded?: (theme: string) => void;
}

/** The themes heard outside a battle: fetched with the game. Everything else is a battle's, fetched when one begins. */
const OUTSIDE_BATTLE: readonly string[] = ['title'];

export class AudioEngine {
  private ctx: BaseAudioContext | null;
  private list: AudioList = NO_SOUNDS;
  private version = '';
  /** What has been fetched, not yet decoded: music is decoded only when it is near. */
  private readonly raw = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly decoded = new Map<string, AudioBuffer>();
  private readonly decoding = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failed = new Set<string>();
  private readonly limiter = new VoiceLimiter();
  /** How many times each sound has been asked for: its takes are played in turn. */
  private readonly turns = new Map<string, number>();
  private master: GainNode | null = null;
  private buses: { music: GainNode; sfx: GainNode; ui: GainNode } | null = null;
  private volumes: Volumes = { ...DEFAULT_VOLUMES };
  private ducked = false;
  private theme: Track | null = null;
  private ambience: Track | null = null;
  /** The one bed of sound under the fight: a loop whose loudness the game leads. */
  private bed: { key: string; source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; top: number; level: number; quietAt: number | null } | null = null;
  private bedLevel = 0;
  private wantTheme: string | null = null;
  private wantAmbience: string | null = null;
  /** What is wanted and cannot be played at all: not asked for again until something else is wanted. */
  private readonly skipped = new Set<'theme' | 'ambience'>();
  /** The land the music is chosen for: its own themes come first, under `<theme>.<land>`. Null on the lands. */
  private land: string | null = null;
  /** The lands there are: a theme named `<theme>.<land>` is a land's own, fetched when a battle on that land begins. */
  private lands: readonly string[] = [];
  /** How many themes the list had when it was last looked through for what to decode. */
  private listedMusic = -1;
  private readonly onThemeEnded: (theme: string) => void;
  private readonly fetchFn: typeof fetch;
  private readonly base: string;
  /** A context handed in, for a check: it plays whatever its state, an offline one waits for its rendering. */
  private readonly given: boolean;
  /** Voices started, for the developer's readout. */
  started = 0;

  constructor(opts: EngineOptions = {}) {
    this.ctx = opts.context ?? null;
    this.given = opts.context !== undefined;
    this.base = opts.base ?? AUDIO_BASE;
    this.fetchFn = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    this.onThemeEnded = opts.onThemeEnded ?? (() => {});
    if (this.ctx) this.wire(this.ctx);
  }

  get context(): BaseAudioContext | null {
    return this.ctx;
  }

  /** Whether the browser lets the game sound. */
  get running(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /* ---------- the list and the files ---------- */

  /** Reads the list of the sounds and starts fetching the files. Without a list the game is silent. */
  async load(): Promise<void> {
    let text: string;
    try {
      const res = await this.fetchFn(`${this.base}audio.json`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      text = await res.text();
      this.useList(readAudioList(JSON.parse(text)), digest(text));
    } catch (e) {
      console.warn(`Оплот: список звуков не прочитан (${e instanceof Error ? e.message : String(e)}) — игра идёт без звука.`);
    }
  }

  /** Takes a list read elsewhere: the files are fetched now, decoded when the context is there. */
  useList(list: AudioList, version: string): void {
    this.list = list;
    this.version = version;
    for (const e of list.sfx.values()) for (const f of e.files) this.fetchFile(f);
    // The themes are megabytes each. With the game only what the lands themselves play is fetched; the music
    // of a battle is fetched when a battle begins — and of that, only what the battle's land will play.
    for (const [key, e] of list.music) if (OUTSIDE_BATTLE.includes(key)) this.fetchFile(e.file);
    if (this.land !== null) this.fetchLand(this.land);
    if (this.ctx) void this.decodeSounds();
  }

  /** Names the lands of the game: what tells a land's own theme (`day.stonepass`) from the others (`night.late`). */
  setLands(ids: readonly string[]): void {
    this.lands = [...ids];
  }

  /** The land a theme of the list belongs to, by its name; null for a theme of every land. */
  private landOf(key: string): string | null {
    return this.lands.find((id) => key.endsWith(`.${id}`)) ?? null;
  }

  /**
   * Fetches the music of a battle on a land: called when the battle begins. The land's own themes, and
   * of the themes of every land those the land has none of its own for. (A theme left out here is still
   * fetched the moment it is asked to play: a land's file that did not come falls back on it.)
   */
  private fetchLand(land: string): void {
    for (const [key, e] of this.list.music) {
      const of = this.landOf(key);
      if (of === land || (of === null && !this.list.music.has(`${key}.${land}`))) this.fetchFile(e.file);
    }
  }

  /** For checks: sounds already made, under their keys, in place of files. */
  useBuffers(sfx: Record<string, AudioBuffer>, music: Record<string, { buffer: AudioBuffer; entry: Partial<MusicEntry> }> = {}): void {
    const list: AudioList = { music: new Map(), sfx: new Map() };
    for (const [key, buffer] of Object.entries(sfx)) {
      list.sfx.set(key, { files: [`made:${key}`], gain: 1 });
      this.decoded.set(`made:${key}`, buffer);
    }
    for (const [key, m] of Object.entries(music)) {
      const entry: MusicEntry = { file: `made:${key}`, loop: true, gain: 1, loopStart: null, loopEnd: null, ...m.entry };
      list.music.set(key, entry);
      this.decoded.set(entry.file, m.buffer);
    }
    this.list = list;
  }

  private url(file: string): string {
    return `${this.base}${file}${this.version ? `?v=${this.version}` : ''}`;
  }

  private fetchFile(file: string): void {
    if (this.raw.has(file) || file.startsWith('made:')) return;
    this.raw.set(file, this.fetchFn(this.url(file)).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.arrayBuffer();
    }).catch((e: unknown) => {
      console.warn(`Оплот: звук ${file} не загрузился (${e instanceof Error ? e.message : String(e)}) — он не прозвучит.`);
      this.failed.add(file);
      return null;
    }));
  }

  private decode(file: string): Promise<AudioBuffer | null> {
    const have = this.decoded.get(file);
    if (have) return Promise.resolve(have);
    const busy = this.decoding.get(file);
    if (busy) return busy;
    const ctx = this.ctx;
    const raw = this.raw.get(file);
    if (!ctx || !raw) return Promise.resolve(null);
    const job = raw.then(async (bytes) => {
      if (!bytes) return null;
      // Decoding takes the bytes away: a copy is decoded, the fetched ones stay for the next time.
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      this.decoded.set(file, buffer);
      return buffer;
    }).catch((e: unknown) => {
      console.warn(`Оплот: звук ${file} не читается (${e instanceof Error ? e.message : String(e)}) — он не прозвучит.`);
      this.failed.add(file);
      return null;
    }).finally(() => this.decoding.delete(file));
    this.decoding.set(file, job);
    return job;
  }

  private async decodeSounds(): Promise<void> {
    for (const e of this.list.sfx.values()) for (const f of e.files) await this.decode(f);
  }

  /* ---------- the context ---------- */

  /**
   * Called from a gesture of the player's: the browser lets a page sound only after one. Makes the
   * context if there is none, wakes it, and plays a moment of silence, which some phones want.
   */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        // On a phone the game's sound mixes with the player's own music instead of stopping it.
        try {
          const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
          if (session) session.type = 'ambient';
        } catch {
          // A browser without it.
        }
        this.ctx = new Ctx({ latencyHint: 'interactive' });
        this.wire(this.ctx);
        void this.decodeSounds();
      }
      const ctx = this.ctx;
      if (ctx instanceof AudioContext && ctx.state !== 'running' && ctx.state !== 'closed') {
        void ctx.resume().catch(() => {});
        const silence = ctx.createBuffer(1, 1, ctx.sampleRate);
        const s = ctx.createBufferSource();
        s.buffer = silence;
        s.connect(ctx.destination);
        s.start();
      }
    } catch {
      // No sound on this browser: the game is played without it.
    }
  }

  /** The tab is hidden: the context sleeps. And wakes when the tab is back, if the player had let it sound. */
  sleep(asleep: boolean): void {
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext) || ctx.state === 'closed') return;
    if (asleep) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  }

  private wire(ctx: BaseAudioContext): void {
    // A crowded moment is held down twice: a compressor takes the peaks of many blows together, and
    // whatever still comes through is rounded off below the top of the scale, where it would crack.
    const squeeze = ctx.createDynamicsCompressor();
    squeeze.threshold.value = -12;
    squeeze.knee.value = 6;
    squeeze.ratio.value = 12;
    squeeze.attack.value = 0.003;
    squeeze.release.value = 0.25;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = ceilingCurve();
    ceiling.oversample = '2x';
    const master = ctx.createGain();
    master.connect(squeeze).connect(ceiling).connect(ctx.destination);
    const bus = (): GainNode => {
      const g = ctx.createGain();
      g.connect(master);
      return g;
    };
    this.master = master;
    this.buses = { music: bus(), sfx: bus(), ui: bus() };
    this.applyVolumes(true);
  }

  /* ---------- the volumes ---------- */

  setVolumes(v: Volumes): void {
    this.volumes = { music: clamp01(v.music), sfx: clamp01(v.sfx), muted: v.muted };
    this.applyVolumes(false);
  }

  /** The pause: the music steps back. */
  setDucked(ducked: boolean): void {
    if (ducked === this.ducked) return;
    this.ducked = ducked;
    this.applyVolumes(false);
  }

  private applyVolumes(now: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.buses) return;
    const t = ctx.currentTime;
    const set = (p: AudioParam, v: number): void => {
      if (now) p.value = v;
      else {
        p.cancelScheduledValues(t);
        p.setTargetAtTime(v, t, 0.08);
      }
    };
    // A slider is heard as it is moved: the square makes its middle sound like the middle.
    set(this.master.gain, this.volumes.muted ? 0 : 1);
    set(this.buses.music.gain, this.volumes.music ** 2 * (this.ducked ? DUCKED : 1));
    set(this.buses.sfx.gain, this.volumes.sfx ** 2);
    set(this.buses.ui.gain, this.volumes.sfx ** 2);
  }

  /* ---------- the music ---------- */

  /**
   * What should play now: called every frame. A change fades one theme out; whatever is wanted and
   * not yet playing is started as soon as it can be — when the context is there, the list of the
   * sounds has come and the theme is decoded, in whatever order those happen. Nothing is asked for
   * once and then forgotten: a press that comes before the list of the sounds still gets its music.
   */
  music(choice: MusicChoice, land: string | null = null): void {
    // A battle on another land: its themes are sent for at once, context or no context.
    const moved = land !== this.land;
    if (moved) {
      this.land = land;
      if (land !== null) this.fetchLand(land);
    }
    // Until there is a context nothing is chosen: the first frame after the player's touch chooses.
    if (!this.ctx) {
      // What plays when it comes is chosen then, for the land of then.
      if (moved) this.wantTheme = this.wantAmbience = null;
      return;
    }
    let changed = false;
    // The same theme on another land is another piece of music, where the land has its own.
    const other = moved && this.wantTheme !== null && this.theme !== null && this.resolve(this.wantTheme) !== this.theme.name;
    if (choice.theme !== this.wantTheme || other) {
      if (this.theme) this.fadeOut(this.theme);
      this.theme = null;
      this.wantTheme = choice.theme;
      this.skipped.delete('theme');
      changed = true;
    }
    if (choice.ambience !== this.wantAmbience) {
      if (this.ambience) this.fadeOut(this.ambience);
      this.ambience = null;
      this.wantAmbience = choice.ambience;
      this.skipped.delete('ambience');
      changed = true;
    }
    // Decode what is wanted and what is likely to come next, and forget what is not.
    const listed = this.list.music.size;
    if (changed || listed !== this.listedMusic) {
      this.listedMusic = listed;
      this.keepMusic([this.wantTheme ?? '', this.wantAmbience ?? '', this.wantTheme ? NEXT[this.wantTheme] ?? '' : '']);
    }
    if (this.theme === null && this.wantTheme !== null) this.theme = this.begin('theme', this.wantTheme, 1);
    if (this.ambience === null && this.wantAmbience !== null) this.ambience = this.begin('ambience', this.wantAmbience, AMBIENCE_GAIN);
    this.watchTrack(this.theme);
  }

  /**
   * The name in the list the theme is played under: the land's own (`<theme>.<land>`) where the list
   * has one and its file has not failed, else the theme of every land, else its stand-in; null when
   * the list has nothing for it.
   */
  private resolve(key: string): string | null {
    const usable = (name: string): boolean => {
      const e = this.list.music.get(name);
      return e !== undefined && !this.failed.has(e.file);
    };
    const own = this.land !== null ? `${key}.${this.land}` : null;
    if (own !== null && usable(own)) return own;
    if (this.list.music.has(key)) return key;
    const other = STAND_INS[key];
    if (other && own !== null && usable(`${other}.${this.land}`)) return `${other}.${this.land}`;
    return other && this.list.music.has(other) ? other : null;
  }

  /**
   * Starts what is wanted if it can be started now; null when it cannot yet — it is asked again on
   * the next frame. What can never be played (the list has nothing for it, its file did not load) is
   * given up once: a theme that would have ended has then ended at once, so that the next one comes.
   */
  private begin(slot: 'theme' | 'ambience', key: string, level: number): Track | null {
    if (!this.ctx || !this.buses || this.skipped.has(slot)) return null;
    // No list yet: nothing is known of what there is to play.
    if (this.list.music.size === 0) return null;
    const giveUp = (ended: boolean): null => {
      this.skipped.add(slot);
      if (ended) this.onThemeEnded(key);
      return null;
    };
    const name = this.resolve(key);
    if (name === null) return giveUp(key !== 'day' && key !== 'title' && !key.startsWith('night') && !key.startsWith('ambience'));
    const entry = this.list.music.get(name)!;
    if (this.failed.has(entry.file)) return giveUp(!entry.loop);
    const buffer = this.decoded.get(entry.file);
    if (!buffer) {
      // Not yet decoded: it is being, and the frame after it is done starts it.
      this.fetchFile(entry.file);
      void this.decode(entry.file);
      return null;
    }
    return this.start(key, name, entry, buffer, level);
  }

  private start(key: string, name: string, entry: MusicEntry, buffer: AudioBuffer, level: number): Track | null {
    const ctx = this.ctx;
    if (!ctx || !this.buses) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = entry.loop;
    if (entry.loop && entry.loopStart !== null && entry.loopEnd !== null && entry.loopEnd <= buffer.duration) {
      source.loopStart = entry.loopStart;
      source.loopEnd = entry.loopEnd;
    }
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(entry.gain * level, t + FADE_SEC);
    source.connect(gain).connect(this.buses.music);
    source.start(t);
    const lapLen = entry.loop && entry.loopEnd !== null && entry.loopStart !== null ? entry.loopEnd - entry.loopStart : buffer.duration;
    const track: Track = { key, name, entry, source, gain, startedAt: t, lapAt: t + (entry.loopEnd ?? buffer.duration), lap: lapLen, done: false };
    if (!entry.loop) {
      source.onended = () => {
        if (track.done) return;
        track.done = true;
        this.onThemeEnded(key);
      };
    }
    return track;
  }

  private fadeOut(track: Track): void {
    const ctx = this.ctx;
    track.done = true;
    if (!ctx) return;
    const t = ctx.currentTime;
    track.gain.gain.cancelScheduledValues(t);
    track.gain.gain.setValueAtTime(Math.max(0.0001, track.gain.gain.value), t);
    track.gain.gain.linearRampToValueAtTime(0.0001, t + FADE_SEC);
    try {
      track.source.stop(t + FADE_SEC + 0.05);
    } catch {
      // Already stopped.
    }
  }

  /** A looping theme that has gone round once is told of: the day is not played for ever. */
  private watchTrack(track: Track | null): void {
    const ctx = this.ctx;
    if (!ctx || !track || !track.entry.loop || track.done) return;
    if (ctx.currentTime >= track.lapAt) {
      track.lapAt += Math.max(1, track.lap);
      this.onThemeEnded(track.key);
    }
  }

  /** Keeps decoded only the music now playing and the one likely next. */
  private keepMusic(keys: readonly string[]): void {
    const keep = new Set<string>();
    for (const k of keys) {
      const name = k ? this.resolve(k) : null;
      if (name) keep.add(this.list.music.get(name)!.file);
    }
    for (const e of this.list.music.values()) {
      if (keep.has(e.file)) {
        this.fetchFile(e.file);
        if (!this.decoded.has(e.file) && this.ctx) void this.decode(e.file);
      } else if (!e.file.startsWith('made:')) this.decoded.delete(e.file);
    }
  }

  /* ---------- the sounds ---------- */

  /** Plays what may be played of a batch of sounds: the limit on voices drops the rest. */
  play(cues: readonly Cue[]): void {
    const ctx = this.ctx;
    if (!ctx || !this.buses || cues.length === 0 || (ctx.state !== 'running' && !this.given)) return;
    const asks: (Cue & { ms: number; buffer: AudioBuffer; entryGain: number })[] = [];
    for (const c of cues) {
      const picked = pickSound(this.list, c, this.turns) ?? this.pickMade(c.key);
      if (!picked || c.gain <= 0.001) continue;
      const buffer = this.decoded.get(picked.file);
      if (!buffer) continue;
      // From here on the sound goes by the name it is played under: its place in the mix and its limit of voices are that sound's.
      asks.push({ ...c, key: picked.key, ms: buffer.duration * 1000, buffer, entryGain: picked.gain });
    }
    const t = cues[0].at ?? ctx.currentTime;
    for (const a of this.limiter.admit(asks, t * 1000)) {
      const source = ctx.createBufferSource();
      source.buffer = a.buffer;
      if (a.vary) source.playbackRate.value = 0.95 + Math.random() * 0.1;
      const gain = ctx.createGain();
      gain.gain.value = a.gain * a.entryGain * mixOf(a.key);
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, a.pan));
      source.connect(gain).connect(pan).connect(a.bus === 'ui' ? this.buses.ui : this.buses.sfx);
      source.start(a.at ?? t);
      this.started += 1;
    }
  }

  /** A sound the game makes itself (`synth.ts`), where the list has none under the key: made once, when first asked for. */
  private pickMade(key: string): { key: string; file: string; gain: number } | null {
    const make = SYNTH[key];
    const ctx = this.ctx;
    if (!make || !ctx) return null;
    const file = `synth:${key}`;
    if (!this.decoded.has(file)) {
      const samples = make(ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.decoded.set(file, buffer);
    }
    return { key, file, gain: 1 };
  }

  /**
   * The bed of sound under the fight — one loop, however many things make it: called every frame with
   * how loud it should be now (0…1) and where between the ears. It comes up and goes down slowly, and
   * is put away when it has been silent for a while.
   */
  ambient(key: string, level: number, pan = 0): void {
    const ctx = this.ctx;
    this.bedLevel = level;
    if (!ctx || !this.buses || (ctx.state !== 'running' && !this.given)) return;
    const t = ctx.currentTime;
    let bed = this.bed;
    if (bed && bed.key !== key) {
      this.stopBed();
      bed = null;
    }
    if (!bed) {
      if (level <= 0.001) return;
      const picked = pickSound(this.list, { key }, new Map()) ?? this.pickMade(key);
      const buffer = picked ? this.decoded.get(picked.file) : undefined;
      if (!picked || !buffer) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      const panner = ctx.createStereoPanner();
      source.connect(gain).connect(panner).connect(this.buses.sfx);
      source.start(t);
      bed = this.bed = { key, source, gain, pan: panner, top: picked.gain * mixOf(key), level: -1, quietAt: null };
    }
    if (Math.abs(level - bed.level) > 0.02 || (level <= 0.001) !== (bed.level <= 0.001)) {
      bed.level = level;
      bed.gain.gain.cancelScheduledValues(t);
      bed.gain.gain.setTargetAtTime(Math.max(0, level) * bed.top, t, BED_FOLLOW_SEC);
      bed.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, BED_FOLLOW_SEC);
    }
    if (level > 0.001) bed.quietAt = null;
    else if (bed.quietAt === null) bed.quietAt = t;
    else if (t - bed.quietAt > BED_REST_SEC) this.stopBed();
  }

  private stopBed(): void {
    const bed = this.bed;
    this.bed = null;
    if (!bed) return;
    try {
      bed.source.stop();
    } catch {
      // Already stopped.
    }
    bed.source.disconnect();
  }

  /** For a check: waits until every sound and the named themes are decoded. */
  async ready(themes: readonly string[] = []): Promise<void> {
    for (const e of this.list.sfx.values()) for (const f of e.files) await this.decode(f);
    for (const k of themes) {
      const name = this.resolve(k);
      if (name) await this.decode(this.list.music.get(name)!.file);
    }
  }

  /** What the developer's readout shows. */
  status(): { state: string; sfx: number; music: number; decoded: number; failed: number; theme: string | null; playing: string | null; fetched: string[]; ambience: string | null; voices: number; bed: { key: string | null; level: number; sounding: boolean } } {
    return {
      state: this.ctx?.state ?? 'none',
      sfx: this.list.sfx.size,
      music: this.list.music.size,
      decoded: this.decoded.size,
      failed: this.failed.size,
      theme: this.theme && !this.theme.done ? this.theme.key : null,
      // The name in the list the theme is played under, and the files sent for so far.
      playing: this.theme && !this.theme.done ? this.theme.name : null,
      fetched: [...this.raw.keys()],
      ambience: this.ambience && !this.ambience.done ? this.ambience.key : null,
      voices: this.ctx ? this.limiter.playing(this.ctx.currentTime * 1000) : 0,
      // The bed under the fight: how loud the game last asked it to be, and whether its loop is running.
      bed: { key: this.bed?.key ?? null, level: this.bedLevel, sounding: this.bed !== null },
    };
  }

  /** The loop points the theme now playing was given. */
  loopOf(): { loop: boolean; start: number; end: number } | null {
    const s = this.theme?.source;
    return s ? { loop: s.loop, start: s.loopStart, end: s.loopEnd } : null;
  }

  /** Forgets the voices of a battle that is over: a new one starts quiet. */
  reset(): void {
    this.limiter.reset();
  }
}

/**
 * The file a cue is played from: of the sound under its key, or under the key it falls back to when
 * the list has none. The takes of a sound are played in turn, not by chance: three blows in a row
 * are three different takes. `turns` counts the asks by sound.
 */
export function pickSound(list: AudioList, cue: { key: string; or?: string }, turns: Map<string, number>): { key: string; file: string; gain: number } | null {
  const key = list.sfx.has(cue.key) ? cue.key : cue.or !== undefined && list.sfx.has(cue.or) ? cue.or : null;
  if (key === null) return null;
  const entry = list.sfx.get(key)!;
  const turn = turns.get(key) ?? 0;
  turns.set(key, turn + 1);
  return { key, file: entry.files[turn % entry.files.length], gain: entry.gain };
}

/**
 * The last word on loudness: plain up to 0.7 of the scale, then rounding off towards 0.93; whatever
 * comes in above the top of the scale comes out at that.
 */
export function ceilingCurve(points = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points);
  const knee = 0.7, room = 0.23;
  for (let i = 0; i < points; i += 1) {
    const x = (i / (points - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + room * Math.tanh((a - knee) / room);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
