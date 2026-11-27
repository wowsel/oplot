/**
 * The camera of the battle scene as plain arithmetic: cells to screen and back, the limits of
 * panning and zooming, and the rig that follows the king. Nothing here knows about the engine that
 * draws, so all of it is tested without a browser.
 *
 * Units: the world is measured in cells; the screen in CSS points. A cell is CELL_W × CELL_H points
 * at scale 1.
 */
export const CELL_W = 64;
export const CELL_H = 48;

export interface Point {
  x: number;
  y: number;
}

/** The size of the window the scene is shown in, in points. */
export interface Viewport {
  w: number;
  h: number;
}

/** The size of the land, in cells. */
export interface MapSize {
  width: number;
  height: number;
}

/** Strips along the edges of the screen taken by the panels of the interface, in points. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Where the camera looks: the cell point in the middle of the screen, and how many points a world point takes. */
export interface Camera {
  x: number;
  y: number;
  scale: number;
}

/** Rows of cells seen from top to bottom at the normal scale: a phone shows 11, a taller window 14. */
export const rowsVisible = (vp: Viewport): number => (vp.h > 700 ? 14 : 11);

/** The scale of the night and of an untouched day. */
export const normalScale = (vp: Viewport): number => vp.h / (rowsVisible(vp) * CELL_H);

/** The scale at which the whole land is on the screen. */
export const wholeMapScale = (vp: Viewport, map: MapSize, insets: Insets = NO_INSETS): number =>
  Math.min((vp.w - insets.left - insets.right) / (map.width * CELL_W), (vp.h - insets.top - insets.bottom) / (map.height * CELL_H));

/** The player zooms between "the whole land" and the normal scale; on a window that already shows it all, there is nothing to zoom. */
export const scaleLimits = (vp: Viewport, map: MapSize, insets: Insets = NO_INSETS): { min: number; max: number } => {
  const max = normalScale(vp);
  // The whole land is the whole of it clear of the panels: a tall land is not left with its last rows under them.
  return { min: Math.min(max, wholeMapScale(vp, map, insets)), max };
};

/** No more than two device pixels per point are drawn, whatever the screen has. */
export const pixelRatio = (devicePixelRatio: number): number =>
  Math.min(2, Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1));

export function cellToScreen(cam: Camera, vp: Viewport, x: number, y: number): Point {
  return {
    x: (x - cam.x) * CELL_W * cam.scale + vp.w / 2,
    y: (y - cam.y) * CELL_H * cam.scale + vp.h / 2,
  };
}

export function screenToCell(cam: Camera, vp: Viewport, sx: number, sy: number): Point {
  return {
    x: (sx - vp.w / 2) / (CELL_W * cam.scale) + cam.x,
    y: (sy - vp.h / 2) / (CELL_H * cam.scale) + cam.y,
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Along one axis: the view stays inside the land, except that the land may be pulled out from under
 * the panels at the edges of the screen (`padLo`, `padHi`, in cells). When the part of the screen
 * free of panels is wider than the land, the land is centred in it.
 */
function clampAxis(centre: number, viewCells: number, mapCells: number, padLo: number, padHi: number): number {
  if (viewCells - padLo - padHi >= mapCells) return mapCells / 2 - (padLo - padHi) / 2;
  return clamp(centre, viewCells / 2 - padLo, mapCells - viewCells / 2 + padHi);
}

/** The nearest camera that is allowed: scale within its limits, the view inside the land. */
export function clampCamera(cam: Camera, vp: Viewport, map: MapSize, insets: Insets = NO_INSETS): Camera {
  const { min, max } = scaleLimits(vp, map, insets);
  const scale = clamp(cam.scale, min, max);
  const cw = CELL_W * scale;
  const ch = CELL_H * scale;
  return {
    x: clampAxis(cam.x, vp.w / cw, map.width, insets.left / cw, insets.right / cw),
    y: clampAxis(cam.y, vp.h / ch, map.height, insets.top / ch, insets.bottom / ch),
    scale,
  };
}

/** Dragging: the land moves with the finger by (dx, dy) points. */
export function panBy(cam: Camera, vp: Viewport, map: MapSize, dx: number, dy: number, insets: Insets = NO_INSETS): Camera {
  return clampCamera({ x: cam.x - dx / (CELL_W * cam.scale), y: cam.y - dy / (CELL_H * cam.scale), scale: cam.scale }, vp, map, insets);
}

/** Zooming by `factor` about the screen point (sx, sy): the cell under that point stays under it while the limits allow. */
export function zoomAt(
  cam: Camera, vp: Viewport, map: MapSize, factor: number, sx: number, sy: number, insets: Insets = NO_INSETS,
): Camera {
  const { min, max } = scaleLimits(vp, map, insets);
  const scale = clamp(cam.scale * factor, min, max);
  const anchor = screenToCell(cam, vp, sx, sy);
  const moved: Camera = {
    x: anchor.x - (sx - vp.w / 2) / (CELL_W * scale),
    y: anchor.y - (sy - vp.h / 2) / (CELL_H * scale),
    scale,
  };
  return clampCamera(moved, vp, map, insets);
}

/** One smoothing step towards a target: after `1 / rate` seconds about two thirds of the way are covered. */
export function approach(from: number, to: number, dtSec: number, rate: number): number {
  const k = 1 - Math.exp(-rate * Math.max(0, dtSec));
  const next = from + (to - from) * k;
  return Math.abs(to - next) < 1e-4 ? to : next;
}

/** What the rest of the game may do with the camera. */
export interface CameraControl {
  /** Keep the given point (the king) in the middle, at the normal scale. */
  follow(): void;
  /** Leave the camera where the player put it. */
  free(): void;
  readonly following: boolean;
  /** Glide out to the whole land and stay there: the look of a day on a small screen. */
  overview(): void;
  /** Drag by (dx, dy) points; the camera stops following. */
  pan(dx: number, dy: number): void;
  /** Zoom by `factor` about a screen point; the camera stops following. */
  zoom(factor: number, sx: number, sy: number): void;
  worldToScreen(x: number, y: number): Point;
  screenToWorld(sx: number, sy: number): Point;
  /** Points per cell across and down, at the present scale. */
  cellSize(): { w: number; h: number };
}

const FOLLOW_RATE = 6;
const SCALE_RATE = 5;

/** The camera with its two modes. The view moves it every frame with `update`. */
export class CameraRig implements CameraControl {
  cam: Camera;
  private vp: Viewport;
  private mode: 'follow' | 'free' = 'follow';
  private settled = false;
  /** Where a free camera is gliding to, if anywhere. */
  private goal: Camera | null = null;

  /** `insets` are the strips of the screen under the panels: the edge of the land may be pulled out from under them. */
  constructor(private map: MapSize, vp: Viewport, private insets: Insets = NO_INSETS) {
    this.vp = vp;
    this.cam = clampCamera({ x: map.width / 2, y: map.height / 2, scale: normalScale(vp) }, vp, map, insets);
  }

  get viewport(): Viewport {
    return this.vp;
  }

  /** Another land: the camera starts over on it, in the middle at the normal scale, following. */
  setMap(map: MapSize): void {
    this.map = map;
    this.mode = 'follow';
    this.goal = null;
    this.settled = false;
    this.cam = clampCamera({ x: map.width / 2, y: map.height / 2, scale: normalScale(this.vp) }, this.vp, map, this.insets);
  }

  get following(): boolean {
    return this.mode === 'follow';
  }

  setViewport(vp: Viewport, insets: Insets = this.insets): void {
    this.vp = vp;
    this.insets = insets;
    this.goal = null;
    this.cam = clampCamera(this.following ? { ...this.cam, scale: normalScale(vp) } : this.cam, vp, this.map, insets);
  }

  follow(): void {
    this.mode = 'follow';
    this.goal = null;
  }

  free(): void {
    this.mode = 'free';
  }

  overview(): void {
    this.mode = 'free';
    const whole = { x: this.map.width / 2, y: this.map.height / 2, scale: scaleLimits(this.vp, this.map, this.insets).min };
    // Pulled down from under the top panel as far as the limits allow.
    this.goal = clampCamera({ ...whole, y: -1e6 }, this.vp, this.map, this.insets);
    if (!this.settled) {
      this.settled = true;
      this.cam = this.goal;
    }
  }

  pan(dx: number, dy: number): void {
    this.mode = 'free';
    this.goal = null;
    this.cam = panBy(this.cam, this.vp, this.map, dx, dy, this.insets);
  }

  zoom(factor: number, sx: number, sy: number): void {
    this.mode = 'free';
    this.goal = null;
    this.cam = zoomAt(this.cam, this.vp, this.map, factor, sx, sy, this.insets);
  }

  /**
   * Moves the camera for one frame. While following, it glides to `target` and back to the normal
   * scale; the first time it is simply put there, so that a battle does not open with a sweep.
   */
  update(target: Point | null, dtSec: number): void {
    if (this.mode === 'free' && this.goal) {
      const g = this.goal;
      const scale = approach(this.cam.scale, g.scale, dtSec, SCALE_RATE);
      this.cam = clampCamera({
        x: approach(this.cam.x, g.x, dtSec, FOLLOW_RATE), y: approach(this.cam.y, g.y, dtSec, FOLLOW_RATE), scale,
      }, this.vp, this.map, this.insets);
      if (this.cam.scale === g.scale && Math.abs(this.cam.x - g.x) < 1e-3 && Math.abs(this.cam.y - g.y) < 1e-3) this.goal = null;
      return;
    }
    if (this.mode !== 'follow' || !target) return;
    const scaleTo = normalScale(this.vp);
    if (!this.settled) {
      this.settled = true;
      this.cam = clampCamera({ x: target.x, y: target.y, scale: scaleTo }, this.vp, this.map, this.insets);
      return;
    }
    const scale = approach(this.cam.scale, scaleTo, dtSec, SCALE_RATE);
    // The goal is the place the camera could rest at, so that it does not push against the edge of the land.
    const goal = clampCamera({ x: target.x, y: target.y, scale }, this.vp, this.map, this.insets);
    this.cam = clampCamera({
      x: approach(this.cam.x, goal.x, dtSec, FOLLOW_RATE),
      y: approach(this.cam.y, goal.y, dtSec, FOLLOW_RATE),
      scale,
    }, this.vp, this.map, this.insets);
  }

  worldToScreen(x: number, y: number): Point {
    return cellToScreen(this.cam, this.vp, x, y);
  }

  screenToWorld(sx: number, sy: number): Point {
    return screenToCell(this.cam, this.vp, sx, sy);
  }

  cellSize(): { w: number; h: number } {
    return { w: CELL_W * this.cam.scale, h: CELL_H * this.cam.scale };
  }
}
