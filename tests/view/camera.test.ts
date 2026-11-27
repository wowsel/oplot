import { describe, expect, it } from 'vitest';
import {
  CELL_H, CELL_W, CameraRig, approach, cellToScreen, clampCamera, normalScale, panBy, pixelRatio, rowsVisible, scaleLimits,
  screenToCell, wholeMapScale, zoomAt, type Camera, type Viewport,
} from '../../src/view/camera';

const MAP = { width: 26, height: 15 };
const PHONE: Viewport = { w: 844, h: 390 };
const LAPTOP: Viewport = { w: 1440, h: 900 };

describe('scale', () => {
  it('shows 11 rows on a phone and 14 in a window taller than 700 points', () => {
    expect(rowsVisible(PHONE)).toBe(11);
    expect(rowsVisible({ w: 1000, h: 700 })).toBe(11);
    expect(rowsVisible({ w: 1000, h: 701 })).toBe(14);
    expect(rowsVisible(LAPTOP)).toBe(14);
  });

  it('makes a cell about 47 by 35 points on a phone 390 points high', () => {
    const s = normalScale(PHONE);
    expect(CELL_W * s).toBeCloseTo(47.3, 1);
    expect(CELL_H * s).toBeCloseTo(35.5, 1);
    // A wide phone sees about 18 cells across.
    expect(PHONE.w / (CELL_W * s)).toBeCloseTo(17.9, 1);
  });

  it('sees about 16 or 17 cells across on the laptop', () => {
    expect(LAPTOP.w / (CELL_W * normalScale(LAPTOP))).toBeCloseTo(16.8, 1);
  });

  it('zooms between the whole land and the normal scale', () => {
    for (const vp of [PHONE, LAPTOP]) {
      const { min, max } = scaleLimits(vp, MAP);
      expect(max).toBe(normalScale(vp));
      expect(min).toBe(wholeMapScale(vp, MAP));
      expect(min).toBeLessThan(max);
      // At the least scale the land fits both ways.
      expect(MAP.width * CELL_W * min).toBeLessThanOrEqual(vp.w + 1e-9);
      expect(MAP.height * CELL_H * min).toBeLessThanOrEqual(vp.h + 1e-9);
    }
  });

  it('has nothing to zoom on a window that shows the whole land at the normal scale', () => {
    const small = { width: 8, height: 6 };
    const { min, max } = scaleLimits(LAPTOP, small);
    expect(min).toBe(max);
  });

  it('draws no more than two pixels per point', () => {
    expect(pixelRatio(1)).toBe(1);
    expect(pixelRatio(1.5)).toBe(1.5);
    expect(pixelRatio(2)).toBe(2);
    expect(pixelRatio(3.5)).toBe(2);
    expect(pixelRatio(0.5)).toBe(1);
    expect(pixelRatio(Number.NaN)).toBe(1);
  });
});

describe('cells and the screen', () => {
  it('puts the cell the camera looks at in the middle of the screen', () => {
    const cam: Camera = { x: 13, y: 7.5, scale: 1 };
    expect(cellToScreen(cam, LAPTOP, 13, 7.5)).toEqual({ x: 720, y: 450 });
    expect(cellToScreen(cam, LAPTOP, 14, 8.5)).toEqual({ x: 720 + CELL_W, y: 450 + CELL_H });
  });

  it('goes there and back at any window and scale', () => {
    for (const vp of [PHONE, LAPTOP, { w: 1024, h: 768 }]) {
      for (const scale of [0.5, 0.74, 1, 1.34]) {
        const cam: Camera = { x: 9.25, y: 6.5, scale };
        for (const [x, y] of [[0, 0], [12.5, 7.5], [25.9, 14.2]]) {
          const s = cellToScreen(cam, vp, x, y);
          const back = screenToCell(cam, vp, s.x, s.y);
          expect(back.x).toBeCloseTo(x, 9);
          expect(back.y).toBeCloseTo(y, 9);
        }
      }
    }
  });
});

describe('limits of the camera', () => {
  it('keeps the view inside the land', () => {
    const scale = normalScale(LAPTOP);
    const halfW = LAPTOP.w / (CELL_W * scale) / 2;
    const halfH = LAPTOP.h / (CELL_H * scale) / 2;
    const far = clampCamera({ x: -50, y: -50, scale }, LAPTOP, MAP);
    expect(far.x).toBeCloseTo(halfW, 9);
    expect(far.y).toBeCloseTo(halfH, 9);
    const other = clampCamera({ x: 500, y: 500, scale }, LAPTOP, MAP);
    expect(other.x).toBeCloseTo(MAP.width - halfW, 9);
    expect(other.y).toBeCloseTo(MAP.height - halfH, 9);
  });

  it('centres the land along an axis on which the whole of it is seen', () => {
    const scale = wholeMapScale(LAPTOP, MAP);
    const c = clampCamera({ x: 3, y: 1, scale }, LAPTOP, MAP);
    expect(c.x).toBeCloseTo(13, 9);
    expect(c.y).toBeCloseTo(7.5, 9);
  });

  it('brings the scale within its limits', () => {
    const { min, max } = scaleLimits(PHONE, MAP);
    expect(clampCamera({ x: 13, y: 7, scale: 100 }, PHONE, MAP).scale).toBe(max);
    expect(clampCamera({ x: 13, y: 7, scale: 0.001 }, PHONE, MAP).scale).toBe(min);
  });

  it('lets the top of the land be pulled out from under the top panel', () => {
    const scale = normalScale(LAPTOP);
    const insets = { top: 64, right: 0, bottom: 0, left: 0 };
    const c = clampCamera({ x: 13, y: -50, scale }, LAPTOP, MAP, insets);
    // The first row of the land starts right under the panel.
    expect(cellToScreen(c, LAPTOP, 0, 0).y).toBeCloseTo(64, 6);
    // Without the panel it starts at the very top.
    expect(cellToScreen(clampCamera({ x: 13, y: -50, scale }, LAPTOP, MAP), LAPTOP, 0, 0).y).toBeCloseTo(0, 6);
  });

  it('drags the land with the finger, and stops at the edge', () => {
    const cam: Camera = { x: 13, y: 7.5, scale: normalScale(PHONE) };
    const moved = panBy(cam, PHONE, MAP, 100, 0);
    // The cell that was under the finger is 100 points to the right now.
    expect(cellToScreen(moved, PHONE, 13, 7.5).x).toBeCloseTo(PHONE.w / 2 + 100, 6);
    const edge = panBy(cam, PHONE, MAP, 100_000, 0);
    expect(cellToScreen(edge, PHONE, 0, 0).x).toBeCloseTo(0, 6);
  });

  it('zooms about the point under the pointer', () => {
    const cam: Camera = { x: 13, y: 7.5, scale: normalScale(PHONE) };
    const sx = 500, sy = 200;
    const under = screenToCell(cam, PHONE, sx, sy);
    const out = zoomAt(cam, PHONE, MAP, 0.85, sx, sy);
    expect(out.scale).toBeCloseTo(cam.scale * 0.85, 9);
    const still = screenToCell(out, PHONE, sx, sy);
    expect(still.x).toBeCloseTo(under.x, 6);
    expect(still.y).toBeCloseTo(under.y, 6);
  });

  it('does not zoom past the whole land or past the normal scale', () => {
    const cam: Camera = { x: 13, y: 7.5, scale: normalScale(PHONE) };
    expect(zoomAt(cam, PHONE, MAP, 5, 400, 200).scale).toBe(normalScale(PHONE));
    const out = zoomAt(cam, PHONE, MAP, 0.01, 400, 200);
    expect(out.scale).toBe(wholeMapScale(PHONE, MAP));
    expect(out.x).toBeCloseTo(13, 6);
  });
});

describe('the rig', () => {
  it('glides towards its target and arrives', () => {
    let v = 0;
    for (let i = 0; i < 600; i += 1) v = approach(v, 10, 1 / 60, 6);
    expect(v).toBe(10);
    expect(approach(0, 10, 0, 6)).toBe(0);
    expect(approach(0, 10, 1 / 6, 6)).toBeCloseTo(10 * (1 - Math.exp(-1)), 9);
  });

  it('starts on the king without a sweep, then follows him', () => {
    const rig = new CameraRig(MAP, LAPTOP);
    rig.update({ x: 13, y: 7.5 }, 1 / 60);
    expect(rig.cam.x).toBe(13);
    rig.update({ x: 16, y: 7.5 }, 1 / 60);
    expect(rig.cam.x).toBeGreaterThan(13);
    expect(rig.cam.x).toBeLessThan(16);
    for (let i = 0; i < 600; i += 1) rig.update({ x: 16, y: 7.5 }, 1 / 60);
    expect(rig.cam.x).toBeCloseTo(16, 3);
  });

  it('stays where it is while the king is away', () => {
    const rig = new CameraRig(MAP, LAPTOP);
    rig.update({ x: 10, y: 7.5 }, 1 / 60);
    const before = { ...rig.cam };
    rig.update(null, 1);
    expect(rig.cam).toEqual(before);
  });

  it('is the player\'s after a drag or a zoom, until told to follow again', () => {
    const rig = new CameraRig(MAP, PHONE);
    rig.update({ x: 13, y: 7.5 }, 1 / 60);
    rig.pan(-120, 0);
    expect(rig.following).toBe(false);
    const x = rig.cam.x;
    rig.update({ x: 13, y: 7.5 }, 1);
    expect(rig.cam.x).toBe(x);
    rig.zoom(0.5, 400, 200);
    expect(rig.cam.scale).toBe(wholeMapScale(PHONE, MAP));
    rig.follow();
    for (let i = 0; i < 600; i += 1) rig.update({ x: 13, y: 7.5 }, 1 / 60);
    expect(rig.cam.scale).toBe(normalScale(PHONE));
    expect(rig.cam.x).toBeCloseTo(13, 3);
  });

  it('turns screen points into cells and back with the present camera', () => {
    const rig = new CameraRig(MAP, PHONE);
    rig.update({ x: 9, y: 6 }, 0);
    const s = rig.worldToScreen(5.5, 9.5);
    const c = rig.screenToWorld(s.x, s.y);
    expect(c.x).toBeCloseTo(5.5, 9);
    expect(c.y).toBeCloseTo(9.5, 9);
    expect(rig.cellSize().w).toBeCloseTo(CELL_W * normalScale(PHONE), 9);
  });

  it('keeps the normal scale of the new window when the window changes', () => {
    const rig = new CameraRig(MAP, PHONE);
    rig.update({ x: 13, y: 7.5 }, 0);
    rig.setViewport(LAPTOP);
    expect(rig.cam.scale).toBe(normalScale(LAPTOP));
  });
});

describe('the look of a day on a small screen', () => {
  const map = { width: 26, height: 15 };
  const vp = { w: 844, h: 390 };
  const insets = { top: 46, right: 0, bottom: 0, left: 0 };

  it('shows the whole land, pulled down from under the top panel as far as it goes', () => {
    const rig = new CameraRig(map, vp, insets);
    rig.overview();
    rig.update({ x: 13, y: 9.5 }, 0.016);
    expect(rig.following).toBe(false);
    expect(rig.cam.scale).toBeCloseTo(scaleLimits(vp, map, insets).min, 9);
    const left = rig.worldToScreen(0, 0), right = rig.worldToScreen(26, 15);
    expect(left.x).toBeGreaterThanOrEqual(-0.5);
    expect(right.x).toBeLessThanOrEqual(vp.w + 0.5);
    // The whole of it lies clear of the panel: its first row under the panel's edge, its last on the screen.
    expect(left.y).toBeGreaterThanOrEqual(insets.top - 0.5);
    expect(right.y).toBeLessThanOrEqual(vp.h + 0.5);
  });

  it('shows a tall land whole too: its last rows are not left under the screen', () => {
    const tall = { width: 32, height: 19 };
    const rig = new CameraRig(tall, vp, insets);
    rig.overview();
    rig.update(null, 0.016);
    const a = rig.worldToScreen(0, 0), b = rig.worldToScreen(32, 19);
    expect(a.y).toBeGreaterThanOrEqual(insets.top - 0.5);
    expect(b.y).toBeLessThanOrEqual(vp.h + 0.5);
    expect(a.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.x).toBeLessThanOrEqual(vp.w + 0.5);
  });

  it('glides there from a close look, and stops', () => {
    const rig = new CameraRig(map, vp, insets);
    rig.update({ x: 20, y: 9 }, 0.016);
    const close = rig.cam.scale;
    rig.overview();
    rig.update(null, 0.016);
    expect(rig.cam.scale).toBeLessThan(close);
    expect(rig.cam.scale).toBeGreaterThan(scaleLimits(vp, map, insets).min);
    for (let i = 0; i < 600; i += 1) rig.update(null, 0.016);
    expect(rig.cam.scale).toBeCloseTo(scaleLimits(vp, map, insets).min, 6);
    const rest = { ...rig.cam };
    rig.update({ x: 3, y: 3 }, 0.016);
    expect(rig.cam).toEqual(rest);
  });

  it('gives way to the player\'s fingers and to the king', () => {
    const rig = new CameraRig(map, vp, insets);
    rig.update({ x: 13, y: 9 }, 0.016);
    rig.overview();
    rig.update(null, 0.016);
    rig.zoom(3, 400, 200);
    const mine = { ...rig.cam };
    rig.update(null, 0.5);
    expect(rig.cam).toEqual(mine);
    rig.overview();
    rig.follow();
    for (let i = 0; i < 600; i += 1) rig.update({ x: 13, y: 9 }, 0.016);
    expect(rig.cam.scale).toBeCloseTo(normalScale(vp), 6);
    expect(rig.following).toBe(true);
  });
});

describe('another land', () => {
  it('sets the camera anew: the whole of the wider land fits a phone, and its limits are its own', () => {
    const rig = new CameraRig(MAP, PHONE);
    rig.overview();
    rig.setMap({ width: 30, height: 16 });
    expect(rig.following).toBe(true);
    rig.overview();
    for (let i = 0; i < 200; i += 1) rig.update({ x: 15, y: 8 }, 0.05);
    const a = rig.worldToScreen(0, 0);
    const b = rig.worldToScreen(30, 16);
    expect(b.x - a.x).toBeLessThanOrEqual(PHONE.w + 0.5);
    expect(rig.cam.scale).toBeCloseTo(scaleLimits(PHONE, { width: 30, height: 16 }).min, 5);
  });
});
