/**
 * The air of the scene: the light of the hour with its pools of fire at night, the shade round the
 * land, the shadows of clouds by day and the mist by night, glints on the river, smoke over the
 * roofs, embers over what burns, sparks where a blow lands, pollen in the sun and fireflies in the
 * dark. A few large layers and small pools of particles; everything here is decoration and nothing
 * of it is needed to play. Nothing here has a straight edge: every shape is soft and drifts.
 */
import Phaser from 'phaser';
import { viewNow } from './clock';
import type { LandDef } from '../sim/defs';
import { CELL_H, CELL_W, type CameraRig } from './camera';
import { scatter } from './ground';
import { fogBanks, shadeAt, type FogBank } from './haze';
import type { Quality, Rgb } from './mood';

/** A pool of light on the night's ground, in world points. */
export interface Light {
  x: number;
  y: number;
  r: number;
  /** 0…1. */
  a: number;
}

export interface AirFrame {
  now: number;
  dt: number;
  /** How far the night is in, 0…1, and the colour the scene is multiplied by. */
  night: number;
  light: Rgb;
  /** The gold of the sunrise, 0…1. */
  sunrise: number;
  /** Pools of light, smoking chimneys and fires: the first `…Count` of each list count, the rest are left from frames before. */
  lights: readonly Light[];
  lightCount: number;
  chimneys: readonly { x: number; y: number }[];
  chimneyCount: number;
  fires: readonly { x: number; y: number }[];
  fireCount: number;
  quality: Quality;
  /** Where men are fighting now, in points of the land: there the air is kept still, so that nothing in it is taken for a blow. */
  fights?: readonly { x: number; y: number }[];
  fightCount?: number;
}

export interface AirDepths {
  /** On the ground, under everything that stands. */
  low: number;
  /** Over everything that stands, under the night. */
  mid: number;
  /** The layer the scene is darkened by. */
  night: number;
  /** Over the night: what glows. */
  high: number;
}

const BLOB = 'air.blob';
const CLOUD = 'air.cloud';
const LIGHTMAP = 'air.light';
const SURROUND = 'air.surround';
/** World points to a pixel of the picture of the shade round the land. */
const SURROUND_STEP = 8;

interface Puff { x: number; y: number; t0: number; dur: number; drift: number }
interface Ember { x: number; y: number; t0: number; dur: number; sway: number }
interface Spark { x: number; y: number; dx: number; dy: number; t0: number; dur: number; color: number }
interface Cloud { img: Phaser.GameObjects.Image; x: number; y: number; w: number; h: number; speed: number; phase: number }
interface Mist { img: Phaser.GameObjects.Image; bank: FogBank; calm: number }

/** How far round a fight the air is kept clear, in points of the land. */
const FIGHT_CLEAR = 190;

/** Whether a point is by a fight. */
function byFight(f: AirFrame, x: number, y: number): boolean {
  const n = f.fightCount ?? 0;
  for (let i = 0; i < n; i += 1) {
    const p = f.fights![i];
    if (Math.abs(x - p.x) < FIGHT_CLEAR && Math.abs(y - p.y) < FIGHT_CLEAR * 0.8) return true;
  }
  return false;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Drops what has run its time from a list, in place and in order. */
function prune<T extends { t0: number; dur: number }>(list: T[], now: number): void {
  let kept = 0;
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (now - item.t0 < item.dur) {
      list[kept] = item;
      kept += 1;
    }
  }
  list.length = kept;
}

export class Atmosphere {
  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D;
  private readonly lightTex: Phaser.Textures.CanvasTexture;
  private readonly lightImg: Phaser.GameObjects.Image;
  private readonly warmBlob: HTMLCanvasElement;
  private readonly wash: Phaser.GameObjects.Rectangle;
  private readonly low: Phaser.GameObjects.Graphics;
  private readonly mid: Phaser.GameObjects.Graphics;
  private readonly high: Phaser.GameObjects.Graphics;
  private readonly clouds: Cloud[] = [];
  private readonly mist: Mist[] = [];
  private readonly smoke: Phaser.GameObjects.Image[] = [];
  private readonly puffs: Puff[] = [];
  private readonly embers: Ember[] = [];
  private readonly sparks: Spark[] = [];
  private lastPuff = 0;
  private lastEmber = 0;
  /** Points of the river where the water glints, in world points. */
  private readonly glints: { x: number; y: number; len: number; phase: number }[] = [];
  /** The four pieces of the shade round the land. */
  private readonly surround: Phaser.GameObjects.Image[] = [];
  private readonly w: number;
  private readonly h: number;

  /** Takes everything of the air off the scene, its pictures included: for another land. */
  destroy(): void {
    for (const o of [...this.surround, this.lightImg, this.wash, this.low, this.mid, this.high, ...this.smoke,
      ...this.clouds.map((c) => c.img), ...this.mist.map((m) => m.img)]) o.destroy();
    this.surround.length = 0;
    this.smoke.length = 0;
    this.clouds.length = 0;
    this.mist.length = 0;
    for (const key of [BLOB, CLOUD, SURROUND, LIGHTMAP]) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
  }

  constructor(private readonly scene: Phaser.Scene, land: LandDef, private readonly depths: AirDepths) {
    this.w = land.width * CELL_W;
    this.h = land.height * CELL_H;

    // A soft round blob: smoke. A ragged soft shape: a cloud's shadow, a bank of mist.
    scene.textures.addCanvas(BLOB, blob(96, [255, 255, 255], [[0, 0.9], [0.4, 0.55], [1, 0]]));
    scene.textures.addCanvas(CLOUD, cloud());
    this.warmBlob = blob(96, [255, 228, 180], [[0, 1], [0.22, 0.7], [0.55, 0.22], [1, 0]]);

    // The shade round the land: nothing at its edge, deepening away from it along a wavering line.
    scene.textures.addCanvas(SURROUND, surround(this.w, this.h));
    // Four pieces of the one picture, round the land and not over it: there it is clear, and a clear
    // picture over the whole screen is still work for a weak video card.
    const tex = scene.textures.get(SURROUND).getSourceImage();
    const x0 = Math.ceil(this.w / SURROUND_STEP), x1 = Math.floor((2 * this.w) / SURROUND_STEP);
    const y0 = Math.ceil(this.h / SURROUND_STEP), y1 = Math.floor((2 * this.h) / SURROUND_STEP);
    for (const [cx, cy, cw, ch] of [
      [0, 0, tex.width, y0], [0, y1, tex.width, tex.height - y1], [0, y0, x0, y1 - y0], [x1, y0, tex.width - x1, y1 - y0],
    ]) {
      this.surround.push(scene.add.image(-this.w, -this.h, SURROUND).setOrigin(0, 0).setDisplaySize(3 * this.w, 3 * this.h)
        .setCrop(cx, cy, cw, ch).setDepth(depths.low + 1));
    }

    // The light of the hour: a small picture of the screen, dark where the night is and bright where
    // a fire burns, that the whole scene is multiplied by.
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = 320;
    this.lightCanvas.height = 180;
    this.lightCtx = this.lightCanvas.getContext('2d')!;
    this.lightTex = scene.textures.addCanvas(LIGHTMAP, this.lightCanvas)!;
    this.lightImg = scene.add.image(0, 0, LIGHTMAP).setOrigin(0, 0).setDepth(depths.night)
      .setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    this.wash = scene.add.rectangle(0, 0, 10, 10, 0xffb866).setOrigin(0, 0).setDepth(depths.high)
      .setBlendMode(Phaser.BlendModes.ADD).setVisible(false);

    this.low = scene.add.graphics().setDepth(depths.low + 2);
    this.mid = scene.add.graphics().setDepth(depths.mid);
    this.high = scene.add.graphics().setDepth(depths.high + 2);

    // Shadows of clouds, drifting with the wind from the west.
    for (let i = 0; i < 5; i += 1) {
      const w = 640 + scatter(i, 3, 5) * 420;
      const img = scene.add.image(0, 0, CLOUD).setDepth(depths.mid + 1).setTint(0x10200a).setVisible(false);
      this.clouds.push({
        img, x: scatter(i, 1, 5) * this.w * 1.8 - this.w * 0.4, y: (0.08 + 0.21 * i) * this.h, w, h: w * (0.5 + scatter(i, 4, 5) * 0.2),
        speed: 9 + scatter(i, 2, 5) * 7, phase: i * 1.9,
      });
    }
    // Mist: thick where the enemy comes from and along the river, thin inside the walls.
    for (const bank of fogBanks(land)) {
      const img = scene.add.image(0, 0, CLOUD).setDepth(depths.high + 1).setTint(0xc4d2ff).setVisible(false);
      if (bank.turn) img.setFlipX(true);
      this.mist.push({ img, bank, calm: 1 });
    }

    for (let y = 0; y < land.height; y += 1) {
      for (let x = 0; x < land.width; x += 1) {
        if (land.cells[y][x] !== '~') continue;
        for (let k = 0; k < 3; k += 1) {
          this.glints.push({
            x: (x + scatter(x, y, 11 + k)) * CELL_W, y: (y + 0.2 + 0.7 * scatter(x, y, 21 + k)) * CELL_H,
            len: 5 + scatter(x, y, 31 + k) * 10, phase: scatter(x, y, 41 + k) * Math.PI * 2,
          });
        }
      }
    }
  }

  /** A blow landed at a point of the land (in world points): sparks fly. */
  spark(x: number, y: number, color: number, count: number): void {
    const now = viewNow();
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = 16 + Math.random() * 22;
      this.sparks.push({ x, y, dx: Math.cos(a) * v, dy: Math.sin(a) * v * 0.7 - 8, t0: now, dur: 170 + Math.random() * 110, color });
    }
    if (this.sparks.length > 120) this.sparks.splice(0, this.sparks.length - 120);
  }

  /** Something `w` points wide came down at a point of the land: a shower of sparks, and embers that rise after it. */
  burst(x: number, y: number, w: number): void {
    const now = viewNow();
    for (let i = 0; i < 26; i += 1) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random());
      const v = 40 + Math.random() * 90;
      this.sparks.push({
        x: x + (Math.random() - 0.5) * w * 0.7, y: y - Math.random() * 12, dx: Math.cos(a) * v, dy: Math.sin(a) * v,
        t0: now, dur: 420 + Math.random() * 380, color: i % 3 === 0 ? 0xfff0b0 : 0xffa040,
      });
    }
    for (let i = 0; i < 16 && this.embers.length < 110; i += 1) {
      this.embers.push({ x: x + (Math.random() - 0.5) * w, y: y - Math.random() * 14, t0: now + Math.random() * 500, dur: 1300 + Math.random() * 1100, sway: Math.random() * 6.3 });
    }
  }

  frame(f: AirFrame, rig: CameraRig): void {
    const full = f.quality === 'full';
    const { now } = f;
    const day = 1 - f.night;
    this.low.clear();
    this.mid.clear();
    this.high.clear();

    // What part of the land is on the screen, in world points.
    const a = rig.screenToWorld(0, 0), b = rig.screenToWorld(rig.viewport.w, rig.viewport.h);
    const vx = a.x * CELL_W, vy = a.y * CELL_H, vw = (b.x - a.x) * CELL_W, vh = (b.y - a.y) * CELL_H;

    this.drawLight(f, vx, vy, vw, vh);

    this.wash.setVisible(f.sunrise > 0.01);
    if (f.sunrise > 0.01) this.wash.setPosition(vx, vy).setSize(vw, vh).setAlpha(0.2 * f.sunrise);

    // Clouds by day, mist by night.
    for (const c of this.clouds) {
      const on = full && day > 0.02;
      c.img.setVisible(on);
      if (!on) continue;
      c.x += c.speed * f.dt;
      if (c.x - c.w / 2 > this.w * 1.4) c.x = -this.w * 0.4 - c.w / 2;
      const breathe = 1 + 0.06 * Math.sin(now / 13000 + c.phase);
      c.img.setPosition(c.x, c.y + Math.sin(now / 9000 + c.phase) * 18).setDisplaySize(c.w * breathe, c.h / breathe).setAlpha(0.5 * day);
    }
    for (const m of this.mist) {
      const { bank } = m;
      // A slow machine keeps the mist at the edges only, and still.
      const on = f.night > 0.02 && (full || bank.edge);
      m.img.setVisible(on);
      if (!on) continue;
      const t = full ? now : 0;
      const sway = Math.sin(t / bank.period + bank.phase);
      const breathe = 1 + 0.1 * Math.sin(t / (bank.period * 1.7) + bank.phase * 2);
      // A bank that lies over a fight thins, and comes back when the fight is over.
      let over = false;
      for (let i = 0; i < (f.fightCount ?? 0) && !over; i += 1) {
        const p = f.fights![i];
        over = Math.abs(p.x - bank.x) < bank.w * 0.5 && Math.abs(p.y - bank.y) < bank.h * 0.5;
      }
      m.calm += ((over ? 0.4 : 1) - m.calm) * Math.min(1, f.dt * 2.5);
      m.img.setPosition(bank.x + sway * bank.drift, bank.y + Math.cos(t / (bank.period * 1.3) + bank.phase) * 9)
        .setDisplaySize(bank.w * breathe, bank.h / breathe)
        .setAlpha(bank.alpha * (0.85 + 0.15 * Math.sin(t / 4300 + bank.phase * 3)) * f.night * m.calm);
    }

    this.drawWater(f, full);
    this.drawSmoke(f, full);
    this.drawEmbers(f, full);
    this.drawSparks(now);
    if (full && day > 0.05) this.drawPollen(f, vx, vy, vw, vh, day);
    if (full && f.night > 0.4) this.drawFireflies(f, vx, vy, vw, vh);
  }

  /** The picture the scene is multiplied by: the colour of the hour, and the fires of the night as bright pools in it. */
  private drawLight(f: AirFrame, vx: number, vy: number, vw: number, vh: number): void {
    const { r, g, b } = f.light;
    const lit = r < 252 || g < 252 || b < 252;
    this.lightImg.setVisible(lit);
    if (!lit) return;
    const ctx = this.lightCtx;
    const W = this.lightCanvas.width, H = this.lightCanvas.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, W, H);
    // The fires come up with the dark.
    const up = clamp01((f.night - 0.25) / 0.6);
    if (up > 0) {
      ctx.globalCompositeOperation = 'lighter';
      const kx = W / vw, ky = H / vh;
      for (let i = 0; i < f.lightCount; i += 1) {
        const l = f.lights[i];
        const rx = l.r * kx, ry = l.r * ky * 0.86;
        const x = (l.x - vx) * kx, y = (l.y - vy) * ky;
        if (x + rx < 0 || y + ry < 0 || x - rx > W || y - ry > H) continue;
        ctx.globalAlpha = clamp01(l.a * up);
        ctx.drawImage(this.warmBlob, x - rx, y - ry, rx * 2, ry * 2);
      }
    }
    this.lightTex.refresh();
    this.lightImg.setPosition(vx, vy).setDisplaySize(vw, vh);
  }

  /** Glints on the river: of the sun by day, of the moon by night. */
  private drawWater(f: AirFrame, full: boolean): void {
    const step = full ? 1 : 3;
    for (let i = 0; i < this.glints.length; i += step) {
      const p = this.glints[i];
      const k = Math.sin(f.now / 700 + p.phase);
      if (k <= 0.35) continue;
      const a = ((k - 0.35) / 0.65) ** 2;
      const x = p.x + Math.sin(f.now / 2600 + p.phase) * 5;
      if (f.night < 0.5) {
        this.low.lineStyle(1.6, 0xffffff, 0.75 * a * (1 - f.night));
        this.low.lineBetween(x - p.len / 2, p.y, x + p.len / 2, p.y);
      } else if (i % 2 === 0) {
        this.high.lineStyle(1.6, 0xcfe0ff, 0.5 * a * f.night);
        this.high.lineBetween(x - p.len / 2, p.y, x + p.len / 2, p.y);
      }
    }
  }

  /** Smoke over the roofs where a fire is kept. */
  private drawSmoke(f: AirFrame, full: boolean): void {
    const { now } = f;
    if (full && now - this.lastPuff > 520 && f.chimneyCount > 0) {
      this.lastPuff = now;
      for (let i = 0; i < f.chimneyCount && this.puffs.length < 64; i += 1) {
        const c = f.chimneys[i];
        this.puffs.push({ x: c.x + (Math.random() - 0.5) * 4, y: c.y, t0: now, dur: 2600 + Math.random() * 900, drift: 12 + Math.random() * 14 });
      }
    }
    if (this.puffs.length > 0) prune(this.puffs, now);
    while (this.smoke.length < this.puffs.length) this.smoke.push(this.scene.add.image(0, 0, BLOB).setDepth(this.depths.mid + 2));
    for (let i = 0; i < this.smoke.length; i += 1) {
      const img = this.smoke[i];
      const p = this.puffs[i];
      if (!p) {
        if (img.visible) img.setVisible(false);
        continue;
      }
      const t = (now - p.t0) / p.dur;
      const size = 9 + t * 26;
      img.setVisible(true).setPosition(p.x + p.drift * t * (0.6 + 0.4 * t), p.y - 48 * t).setDisplaySize(size, size)
        .setAlpha(0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - 0.35 * t));
    }
  }

  /** Embers rising from what burns and from what has been broken. */
  private drawEmbers(f: AirFrame, full: boolean): void {
    const { now } = f;
    if (full && now - this.lastEmber > 130 && f.fireCount > 0) {
      this.lastEmber = now;
      for (let i = 0; i < f.fireCount && this.embers.length < 90; i += 1) {
        const c = f.fires[i];
        this.embers.push({ x: c.x + (Math.random() - 0.5) * 34, y: c.y - Math.random() * 10, t0: now, dur: 1100 + Math.random() * 900, sway: Math.random() * 6.3 });
      }
    }
    if (this.embers.length === 0) return;
    prune(this.embers, now);
    for (const e of this.embers) {
      const t = (now - e.t0) / e.dur;
      if (t < 0) continue;
      const x = e.x + Math.sin(t * 5 + e.sway) * 7, y = e.y - 62 * t;
      this.high.fillStyle(t < 0.5 ? 0xffc04a : 0xff7a2a, 0.9 * (1 - t));
      this.high.fillCircle(x, y, 1.8 - t * 0.9);
    }
  }

  private drawSparks(now: number): void {
    if (this.sparks.length === 0) return;
    prune(this.sparks, now);
    for (const s of this.sparks) {
      const t = (now - s.t0) / s.dur;
      const k = t * (s.dur / 1000);
      const x = s.x + s.dx * k, y = s.y + s.dy * k + 60 * k * k;
      this.high.lineStyle(1.8, s.color, 1 - t);
      this.high.lineBetween(x, y, x - s.dx * 0.035, y - s.dy * 0.035);
    }
  }

  /** Motes in the sunlight, drifting with the wind across what is on the screen. */
  private drawPollen(f: AirFrame, vx: number, vy: number, vw: number, vh: number, day: number): void {
    const now = f.now;
    const t = now / 1000;
    for (let i = 0; i < 34; i += 1) {
      const sx = scatter(i, 1, 77), sy = scatter(i, 2, 77);
      // Each mote keeps to its own track across the land and comes round again.
      const x = ((sx * this.w + t * (7 + sx * 9)) % (this.w * 1.1)) - this.w * 0.05 + Math.sin(t * 0.7 + i) * 12;
      const y = sy * this.h * 0.92 + Math.sin(t * 0.5 + i * 1.7) * 16;
      if (x < vx || y < vy || x > vx + vw || y > vy + vh || byFight(f, x, y)) continue;
      const a = (0.35 + 0.3 * Math.sin(t * 1.3 + i * 2.1)) * day;
      this.mid.fillStyle(0xfff3b0, a);
      this.mid.fillCircle(x, y, 1.5);
    }
  }

  /** Fireflies: small lights that wander and wink in the dark parts of the land, away from every fire. */
  private drawFireflies(f: AirFrame, vx: number, vy: number, vw: number, vh: number): void {
    const t = f.now / 1000;
    const k = clamp01((f.night - 0.4) / 0.5);
    for (let i = 0; i < 26; i += 1) {
      const wink = Math.sin(t * (0.9 + scatter(i, 5, 91) * 0.8) + i * 2.3);
      if (wink <= 0.1) continue;
      const x = scatter(i, 1, 91) * this.w + Math.sin(t * 0.31 + i) * 30 + Math.sin(t * 0.83 + i * 1.7) * 9;
      const y = (0.06 + 0.84 * scatter(i, 2, 91)) * this.h + Math.cos(t * 0.27 + i * 2.1) * 20 + Math.sin(t * 1.1 + i) * 5;
      if (x < vx || y < vy || x > vx + vw || y > vy + vh) continue;
      // Where a fire lights the ground there are none to be seen.
      let dark = true;
      for (let j = 0; j < f.lightCount && dark; j += 1) {
        const l = f.lights[j];
        if (Math.abs(x - l.x) < l.r * 0.7 && Math.abs(y - l.y) < l.r * 0.6) dark = false;
      }
      if (!dark || byFight(f, x, y)) continue;
      const a = ((wink - 0.1) / 0.9) * k;
      this.high.fillStyle(0xd8ff7a, 0.16 * a);
      this.high.fillCircle(x, y, 5);
      this.high.fillStyle(0xeaffa0, 0.95 * a);
      this.high.fillCircle(x, y, 1.5);
    }
  }
}

/** A round soft spot of one colour, opaque in the middle and gone at the rim. */
function blob(size: number, rgb: [number, number, number], stops: [number, number][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, a] of stops) g.addColorStop(at, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/**
 * A ragged soft shape made of a handful of blobs: a cloud's shadow, a bank of mist. Every blob lies
 * whole inside the picture, so that the shape fades to nothing before any of its edges.
 */
function cloud(): HTMLCanvasElement {
  const W = 512, H = 320;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 12; i += 1) {
    const r = 58 + scatter(i, 3, 13) * 46;
    const x = r + 8 + scatter(i, 1, 13) * (W - 2 * r - 16);
    const y = r + 8 + scatter(i, 2, 13) * (H - 2 * r - 16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

/** The shade round a land `w` by `h` world points, as a picture of three lands by three with the land in the middle. */
function surround(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil((3 * w) / SURROUND_STEP);
  c.height = Math.ceil((3 * h) / SURROUND_STEP);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(c.width, c.height);
  for (let py = 0; py < c.height; py += 1) {
    for (let px = 0; px < c.width; px += 1) {
      const a = shadeAt((px + 0.5) * SURROUND_STEP - w, (py + 0.5) * SURROUND_STEP - h, w, h);
      const i = (py * c.width + px) * 4;
      img.data[i] = 8;
      img.data[i + 1] = 16;
      img.data[i + 2] = 6;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
