/**
 * The list of the art: which sprites there are, how large each is and where it stands on the ground.
 * The list is a file made by the art pipeline (`assets/manifest.json`); here it is read, checked and
 * turned into the numbers the scene places a picture by. Nothing here loads anything or knows about
 * the engine that draws.
 */
import { CELL_W } from './camera';

export interface SpriteEntry {
  key: string;
  /** Path of the picture, relative to the folder of the list. */
  file: string;
  /** Size of the whole picture, in its own pixels. */
  w: number;
  h: number;
  /** The point that stands on the ground, as a share of the width and of the height (of one frame, for a strip). */
  anchorX: number;
  anchorY: number;
  /** A strip of frames in one row: how many, how wide each, how fast they follow. Null for a single picture. */
  strip: { frames: number; frameW: number; fps: number; cellsPerCycle?: number } | null;
  /** Of a sheet of a blow: the frame the blow lands on. Of a sheet of a shot: the frame the shot leaves on. Null when not given. */
  hitFrame: number | null;
  releaseFrame: number | null;
}

export interface Art {
  /** The size of a cell the pictures were made for, in points, and how many pixels of a picture make a point. */
  cell: { w: number; h: number };
  density: number;
  /** The painted ground of the whole land, or null when the scene is to draw its own. */
  ground: { file: string; w: number; h: number } | null;
  /** The painted ground of each land, by land id. */
  grounds: ReadonlyMap<string, { file: string; w: number; h: number }>;
  sprites: ReadonlyMap<string, SpriteEntry>;
  /** A word that changes whenever the list does: it is put into the address of every picture. Empty when unknown. */
  version: string;
}

export const NO_ART: Art = { cell: { w: 64, h: 48 }, density: 1, ground: null, grounds: new Map(), sprites: new Map(), version: '' };

/**
 * The painted ground of a land: its own entry in `grounds`, or for the first land the old single
 * `ground`; null when there is none and the scene paints the land itself.
 */
export function groundOf(art: Art, landId: string, first = 'greenford'): { file: string; w: number; h: number } | null {
  return art.grounds.get(landId) ?? (landId === first ? art.ground : null);
}

/**
 * The address of a picture of the art. It carries the version of the list: pictures are kept by the
 * browser for a long time, and one that was repainted must not come from that store.
 */
export const artUrl = (base: string, file: string, version: string): string =>
  (version ? `${base}${file}?v=${encodeURIComponent(version)}` : base + file);

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const size = (v: unknown): v is number => num(v) && v > 0;
const share = (v: unknown): v is number => num(v) && v >= 0 && v <= 1;
/** A path inside the folder of the art: no way up out of it, no address of another site. */
const path = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]+(\/[\w.-]+)*$/.test(v) && !v.split('/').includes('..');
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads one entry of the list; null when it cannot be drawn by. */
function entry(key: string, v: unknown): SpriteEntry | null {
  if (!record(v) || !path(v.file) || !size(v.w) || !size(v.h)) return null;
  const anchorX = share(v.anchorX) ? v.anchorX : 0.5;
  const anchorY = share(v.anchorY) ? v.anchorY : 1;
  let strip: SpriteEntry['strip'] = null;
  if (v.frames !== undefined) {
    if (!size(v.frames) || !Number.isInteger(v.frames)) return null;
    const frameW = size(v.frameW) ? v.frameW : v.w / v.frames;
    if (frameW * v.frames > v.w + 0.5) return null;
    // A walk may say how many cells of ground one round of its frames covers: the feet then keep to the ground.
    strip = { frames: v.frames, frameW, fps: size(v.fps) ? v.fps : 12, ...(size(v.cellsPerCycle) ? { cellsPerCycle: v.cellsPerCycle } : {}) };
  }
  // A frame of the sheet: a whole number within it, or nothing.
  const frameOf = (f: unknown): number | null => (strip && num(f) && Number.isInteger(f) && f >= 0 && f < strip.frames ? f : null);
  return { key, file: v.file, w: v.w, h: v.h, anchorX, anchorY, strip, hitFrame: frameOf(v.hitFrame), releaseFrame: frameOf(v.releaseFrame) };
}

/**
 * The list of the art from the text of its file, already parsed. Whatever in it makes no sense is
 * left out, entry by entry: the scene draws a stand-in for what is missing.
 */
export function readArt(raw: unknown, version = ''): Art {
  if (!record(raw)) return NO_ART;
  const cell = record(raw.cell) && size(raw.cell.w) && size(raw.cell.h) ? { w: raw.cell.w, h: raw.cell.h } : NO_ART.cell;
  const density = size(raw.density) ? raw.density : 1;
  const g = raw.ground;
  const ground = record(g) && path(g.file) && size(g.w) && size(g.h) ? { file: g.file, w: g.w, h: g.h } : null;
  const grounds = new Map<string, { file: string; w: number; h: number }>();
  if (record(raw.grounds)) {
    for (const [land, e] of Object.entries(raw.grounds)) {
      if (record(e) && path(e.file) && size(e.w) && size(e.h)) grounds.set(land, { file: e.file, w: e.w, h: e.h });
    }
  }
  const sprites = new Map<string, SpriteEntry>();
  if (record(raw.sprites)) {
    for (const key of Object.keys(raw.sprites)) {
      const e = entry(key, raw.sprites[key]);
      if (e) sprites.set(key, e);
    }
  }
  return { cell, density, ground, grounds, sprites, version };
}

/** How a picture is put on the field. */
export interface Placement {
  /** World points per pixel of the picture. */
  scale: number;
  /** The size it takes on the field, in world points (of one frame, for a strip). */
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

/** World points per pixel of the art: its pictures are `density` times finer than its cell, and its cell may differ from the scene's. */
export const artScale = (art: Art): number => CELL_W / (art.cell.w * art.density);

export function placementOf(art: Art, e: SpriteEntry): Placement {
  const scale = artScale(art);
  return { scale, w: (e.strip ? e.strip.frameW : e.w) * scale, h: e.h * scale, anchorX: e.anchorX, anchorY: e.anchorY };
}

/** The anchor across of a picture that is shown mirrored. */
export const mirrored = (anchorX: number): number => 1 - anchorX;

/** Which frame of a strip is shown at a moment, given in milliseconds. */
export function frameAt(strip: { frames: number; fps: number }, ms: number): number {
  const i = Math.floor((Math.max(0, ms) / 1000) * strip.fps) % strip.frames;
  return i;
}

/** A walk is never shown slower or faster than these shares of its sheet's own pace: slower it stutters, faster it strobes. */
export const WALK_SLOWEST = 0.5;
export const WALK_FASTEST = 1.8;

/**
 * The cells of ground one round of a walk's frames covers: what the sheet says (`cellsPerCycle`), or —
 * where it does not — as many as the unit covers at its own speed while the sheet plays once at its own
 * pace. By the second the walk of an unslowed unit is then what it always was.
 */
export function cellsPerCycle(strip: { frames: number; fps: number; cellsPerCycle?: number }, baseSpeed: number): number {
  if (strip.cellsPerCycle !== undefined && strip.cellsPerCycle > 0) return strip.cellsPerCycle;
  return Math.max(0.01, (baseSpeed * strip.frames) / strip.fps);
}

/**
 * How many frames a walk moves on in one frame of the screen: by the ground the figure has covered on
 * it (`cells`), not by the clock — one slowed walks slower in his legs too. Kept within the paces a
 * sheet bears (`WALK_SLOWEST`…`WALK_FASTEST` of its own). `dtSec` is the screen frame's length.
 */
export function walkAdvance(strip: { frames: number; fps: number; cellsPerCycle?: number }, baseSpeed: number, cells: number, dtSec: number): number {
  if (!(dtSec > 0) || !(cells >= 0)) return 0;
  const own = strip.fps * dtSec;
  const byGround = (cells / cellsPerCycle(strip, baseSpeed)) * strip.frames;
  return Math.max(own * WALK_SLOWEST, Math.min(own * WALK_FASTEST, byGround));
}

/** The name of the strip of a unit's walk. */
export const walkKey = (kind: string): string => `unit.${kind}.walk`;
/** The names of the sheets of a unit's blow and of its shot. */
export const strikeKey = (kind: string): string => `unit.${kind}.strike`;
export const shootKey = (kind: string): string => `unit.${kind}.shoot`;

/**
 * The ground is kept in several formats; the game asks for the lightest first. Given the name in
 * the list, the names to try in order.
 */
export function groundFiles(file: string): string[] {
  const stem = file.replace(/\.[a-z0-9]+$/i, '');
  return [...new Set([`${stem}.webp`, `${stem}.jpg`, file])];
}

/**
 * Levels of one building are painted separately and may come out of step: a higher level must not
 * look smaller than the one below it. Given the heights of the pictures by level (null where a level
 * has no picture of its own), the factor to draw each level by, so that heights never go down.
 */
export function levelFactors(heights: readonly (number | null)[]): number[] {
  const out: number[] = [];
  let tallest = 0;
  for (const h of heights) {
    if (h === null || h <= 0) {
      out.push(1);
      continue;
    }
    // A level at least as tall as all below it is left as painted; a shorter one is raised to a little above them.
    const want = tallest > 0 && h < tallest * 1.04 ? tallest * 1.04 : h;
    // Never by more than a quarter: beyond that the picture would outgrow its plot.
    const k = Math.min(1.25, want / h);
    out.push(k);
    tallest = Math.max(tallest, h * k);
  }
  return out;
}

/**
 * When a picture is sent for. The game does not fetch its eighteen megabytes of pictures before the
 * first screen: 0 — what the first screen shows (the castle of the title); 1 — what a battle cannot
 * begin without (every building, every figure standing still, the marks and the lights); 2 — the
 * sheets of walking and striking of those met on the first nights; 3 — the signs of the perks and of
 * the mutations, which the panels ask for by themselves when they show them; 4 — the other sheets.
 */
export type ArtTier = 0 | 1 | 2 | 3 | 4;
export const BATTLE_TIER: ArtTier = 1;

export function artTier(e: SpriteEntry, early: ReadonlySet<string>): ArtTier {
  const [group, name] = e.key.split('.');
  if (e.key === 'building.castle' || e.key.startsWith('building.castle.')) return 0;
  if (group === 'perk' || group === 'group' || group === 'mutation') return 3;
  if (group === 'unit' && e.strip) return early.has(name) ? 2 : 4;
  return 1;
}

/** The pictures in the order they are sent for: by their tier, and within a tier as the list has them. */
export function artOrder(sprites: Iterable<SpriteEntry>, early: ReadonlySet<string>): { entry: SpriteEntry; tier: ArtTier }[] {
  return [...sprites].map((entry, i) => ({ entry, tier: artTier(entry, early), i })).sort((a, b) => a.tier - b.tier || a.i - b.i).map(({ entry, tier }) => ({ entry, tier }));
}
