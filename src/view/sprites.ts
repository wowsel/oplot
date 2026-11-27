/**
 * What stands in for a sprite. The names of sprites are fixed here (`building.<variant>.<level>`,
 * `unit.<kind>` and so on), together with the order in which a sprite is looked for; when the art
 * has none under any of the names, the object is painted as a stand-in figure: a shaded block with
 * a letter for a building, a disc in the colour of its side with a mark for a unit.
 *
 * The painters draw on a plain 2D canvas context and know nothing about the engine.
 */
import { CASTLE_SPOT, type BuildingKind, type Content, type Level, type Side } from '../sim/defs';
import { CELL_H, CELL_W } from './camera';

/* ---------- names of sprites ---------- */

export interface BuildingFace {
  spotId: string;
  kind: BuildingKind;
  variantId: string | null;
  level: Level;
  /** Fallen: a ruin, or knocked down tonight. */
  fallen: boolean;
  /** Footprint in cells. */
  w: number;
  h: number;
}

/** Names to look a building's sprite up by, the most exact first. */
export function buildingSpriteKeys(b: BuildingFace): string[] {
  if (b.fallen) {
    // A wall falls along its whole length: a picture of the broken wall, if the art has one, before the heap of any ruin.
    return b.kind === 'wall' ? [`building.wall.${b.h > b.w ? 'v' : 'h'}.ruin`, 'building.ruin'] : ['building.ruin'];
  }
  if (b.spotId === CASTLE_SPOT || b.kind === 'castle') return [`building.castle.${b.level}`, 'building.castle'];
  if (b.kind === 'wall') {
    // A wall across a pass to the west or east stands upright on the screen; one across the northern pass lies flat.
    const dir = b.h > b.w ? 'v' : 'h';
    return [`building.wall.${dir}.${b.level}`, `building.wall.${dir}`];
  }
  const name = b.variantId ?? b.kind;
  return [`building.${name}.${b.level}`, `building.${name}`];
}

/**
 * The variant whose picture a variant borrows while it has none of its own: the first variant of
 * the same building. Null for the first variant itself, for a building without variants and for the
 * castle, whose picture does not depend on its variant.
 */
export function baseVariant(content: Content, kind: BuildingKind, variantId: string | null): string | null {
  if (variantId === null || kind === 'castle') return null;
  const first = content.buildings[kind]?.variants[0]?.id;
  return first === undefined || first === variantId ? null : first;
}

/** The names of the borrowed picture: the base variant's, at the same level. Empty when there is nothing to borrow from. */
export function borrowedSpriteKeys(b: BuildingFace, base: string | null): string[] {
  return base === null || b.fallen ? [] : [`building.${base}.${b.level}`, `building.${base}`];
}

/** The badge that tells a building with a borrowed picture from the one it borrowed from: a colour of its own and a letter. */
export function variantBadge(variantId: string): { color: string; letter: string } {
  let h = 0;
  for (let i = 0; i < variantId.length; i += 1) h = (h * 31 + variantId.charCodeAt(i)) >>> 0;
  const letter = Object.hasOwn(VARIANT_LOOK, variantId) && VARIANT_LOOK[variantId].letter ? VARIANT_LOOK[variantId].letter! : variantId.charAt(0).toUpperCase();
  return { color: `hsl(${h % 360} 70% 45%)`, letter };
}

/**
 * The picture a broken wall is cut from when the art has none of its own: the whole wall of the
 * same direction. Null for anything that is not a fallen wall.
 */
export function brokenWallSource(b: BuildingFace): string | null {
  if (!b.fallen || b.kind !== 'wall') return null;
  return `building.wall.${b.h > b.w ? 'v' : 'h'}`;
}

export const unitSpriteKeys = (kind: string): string[] => [`unit.${kind}`];

/** The kind whose picture and manner a unit borrows while it has no picture of its own: the `base` of its entry, or itself. */
export function baseKind(content: Content, kind: string): string {
  const base = Object.hasOwn(content.units, kind) ? content.units[kind].base : undefined;
  return base !== undefined && Object.hasOwn(content.units, base) ? base : kind;
}

/** The first of the names the art has, or null when the stand-in is to be drawn. */
export function pickSprite(keys: readonly string[], has: (key: string) => boolean): string | null {
  for (const key of keys) if (has(key)) return key;
  return null;
}

/* ---------- how the stand-ins look ---------- */

export type RoofStyle = 'battlements' | 'gable' | 'flat' | 'wall';

export interface BuildingLook {
  letter: string;
  /** Colour of the walls and of the roof. */
  body: string;
  roof: string;
  style: RoofStyle;
  /** Height of the block, in cells down the screen. */
  tall: number;
  /** A banner over the roof. */
  flag?: boolean;
}

const KIND_LOOK: Record<BuildingKind, BuildingLook> = {
  castle: { letter: 'З', body: '#c9b796', roof: '#a8987b', style: 'battlements', tall: 1.25, flag: true },
  mill: { letter: 'М', body: '#ead9ae', roof: '#b9603a', style: 'gable', tall: 0.8 },
  mine: { letter: 'Р', body: '#8a7358', roof: '#5d4a3a', style: 'flat', tall: 0.6 },
  archers: { letter: 'Л', body: '#d8c9a3', roof: '#4f8a4a', style: 'gable', tall: 0.75 },
  infantry: { letter: 'П', body: '#d8c9a3', roof: '#3f6fa8', style: 'gable', tall: 0.75 },
  tower: { letter: 'Б', body: '#b7b0a6', roof: '#99918a', style: 'battlements', tall: 1.2 },
  wall: { letter: '', body: '#a59c90', roof: '#b3aa9c', style: 'wall', tall: 0.5 },
};

const VARIANT_LOOK: Record<string, Partial<BuildingLook>> = {
  citadel: { letter: 'Ц', roof: '#8f8a86' },
  court: { letter: 'Д', roof: '#b0473a', style: 'gable' },
  windmill: { letter: 'М' },
  granary: { letter: 'А', roof: '#c9973b' },
  goldmine: { letter: 'П', roof: '#d7a92d' },
  quarry: { letter: 'К', roof: '#8f9297' },
  bowmen: { letter: 'Л' },
  crossbowmen: { letter: 'А', roof: '#2f6d5f' },
  spearmen: { letter: 'К' },
  shieldbearers: { letter: 'Щ', roof: '#34518c' },
  arrowtower: { letter: 'С' },
  catapult: { letter: 'К', roof: '#7d6a5c' },
  wall: {},
  bakery: { letter: 'Х', roof: '#b5651d' },
  infiltrators: { letter: 'Л', roof: '#3b2f4a' },
  knights: { letter: 'Р', roof: '#8c8f99' },
  tartower: { letter: 'С', roof: '#2a2420' },
  arsenal: { letter: 'А', roof: '#5a4632' },
  deepmine: { letter: 'Ш', roof: '#4b4f5a' },
  // The houses of the order: not towers to the eye, a pitched roof each.
  mages: { letter: 'М', roof: '#5b3f8f', style: 'gable', tall: 0.9 },
  clerics: { letter: 'К', roof: '#d9c36a', style: 'gable', tall: 0.9 },
  berserkers: { letter: 'Б', roof: '#2f5fb0', style: 'gable', tall: 0.85 },
};

export function buildingLook(kind: BuildingKind, variantId: string | null): BuildingLook {
  const extra = variantId !== null && Object.hasOwn(VARIANT_LOOK, variantId) ? VARIANT_LOOK[variantId] : {};
  return { ...KIND_LOOK[kind], ...extra };
}

export interface UnitLook {
  fill: string;
  rim: string;
  /** A letter on the disc, or the crown of the king. */
  mark: string;
  crown?: boolean;
  /** Radius of the disc, in cells across. */
  radius: number;
}

const UNIT_LOOK: Record<string, UnitLook> = {
  king: { fill: '#7b3fa0', rim: '#f1c84b', mark: '', crown: true, radius: 0.36 },
  bowman: { fill: '#3d9a5c', rim: '#1e5a33', mark: 'Л', radius: 0.27 },
  crossbowman: { fill: '#2f8f86', rim: '#17524c', mark: 'А', radius: 0.27 },
  spearman: { fill: '#3f79c4', rim: '#1f4379', mark: 'К', radius: 0.28 },
  shieldbearer: { fill: '#4a5fb5', rim: '#c9d2e8', mark: 'Щ', radius: 0.31 },
  marauder: { fill: '#c9483b', rim: '#6e1f18', mark: 'М', radius: 0.29 },
  hound: { fill: '#dd7a2f', rim: '#7a3a10', mark: 'Г', radius: 0.24 },
  armored: { fill: '#9a2f3a', rim: '#c8ccd2', mark: 'Л', radius: 0.34 },
  ram: { fill: '#7a4a2c', rim: '#2e1a0e', mark: 'Т', radius: 0.42 },
  chief: { fill: '#6b1f4f', rim: '#f0b03a', mark: 'В', radius: 0.46 },
  brute: { fill: '#5a2a2a', rim: '#d8a03a', mark: 'Г', radius: 0.42 },
  infiltrator: { fill: '#4a3a66', rim: '#c9b8ff', mark: 'Л', radius: 0.26 },
  knight: { fill: '#8c93a8', rim: '#f1c84b', mark: 'Р', radius: 0.33 },
  mage: { fill: '#6a45b0', rim: '#d9c8ff', mark: 'М', radius: 0.27 },
  cleric: { fill: '#e6dcb8', rim: '#b8902a', mark: 'К', radius: 0.27 },
  berserker: { fill: '#2f5fb0', rim: '#e8a23a', mark: 'Б', radius: 0.29 },
  bat: { fill: '#3a1418', rim: '#d0433a', mark: 'Н', radius: 0.22 },
};

export function unitLook(kind: string, side: Side): UnitLook {
  if (Object.hasOwn(UNIT_LOOK, kind)) return UNIT_LOOK[kind];
  const mark = kind.slice(0, 1).toUpperCase();
  return side === 'enemy'
    ? { fill: '#c9483b', rim: '#6e1f18', mark, radius: 0.3 }
    : { fill: '#3f79c4', rim: '#1f4379', mark, radius: 0.28 };
}

/* ---------- painting the stand-ins ---------- */

/** Where a painted figure sits on its canvas: the size of the canvas in world points and the point that stands on the ground. */
export interface FigureBox {
  w: number;
  h: number;
  /** The anchor, as a share of the width and of the height. */
  anchorX: number;
  anchorY: number;
}

const PAD = 6;
/** The block is a little smaller than its footprint, so that neighbours do not merge. */
const INSET = 5;
const OUTLINE = '#3a2a1c';
const FONT = '"Trebuchet MS", "Segoe UI", "DejaVu Sans", "Liberation Sans", Arial, sans-serif';

/** Mixes a `#rrggbb` colour with white (amount above 0) or black (below 0). */
export function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const to = amount >= 0 ? 255 : 0;
  const k = Math.min(1, Math.abs(amount));
  const mix = (c: number): number => Math.round(c + (to - c) * k);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** The canvas a building's block needs. The anchor is the middle of the footprint's bottom edge. */
export function buildingBox(look: BuildingLook, w: number, h: number): FigureBox {
  const height = Math.round(look.tall * CELL_H);
  const cw = w * CELL_W + PAD * 2;
  // Room above the block for battlements and a banner.
  const ch = h * CELL_H + height + PAD * 2 + (look.flag ? 30 : 12);
  return { w: cw, h: ch, anchorX: 0.5, anchorY: (ch - PAD) / ch };
}

/** A shaded block seen from the front and above: a roof, a front wall, a letter, a mark for every level. */
export function paintBuilding(ctx: CanvasRenderingContext2D, look: BuildingLook, w: number, h: number, level: Level): void {
  const box = buildingBox(look, w, h);
  const height = Math.round(look.tall * CELL_H);
  const x0 = PAD + INSET;
  const bw = w * CELL_W - INSET * 2;
  const bh = h * CELL_H - INSET * 2;
  const baseBottom = box.h - PAD - INSET;
  const topY = baseBottom - bh - height;
  const frontY = topY + bh;

  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = OUTLINE;

  // The front wall: lit from the upper left, darker to the right and towards the ground.
  const wall = ctx.createLinearGradient(x0, frontY, x0 + bw, frontY + height);
  wall.addColorStop(0, shade(look.body, 0.08));
  wall.addColorStop(1, shade(look.body, -0.28));
  ctx.fillStyle = wall;
  ctx.fillRect(x0, frontY, bw, height);
  ctx.strokeRect(x0, frontY, bw, height);

  // Courses of stone or boards on the wall.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 1;
  for (let y = frontY + 9; y < frontY + height - 2; y += 9) {
    ctx.beginPath();
    ctx.moveTo(x0 + 2, y);
    ctx.lineTo(x0 + bw - 2, y);
    ctx.stroke();
  }
  ctx.restore();

  // The roof.
  const roof = ctx.createLinearGradient(x0, topY, x0 + bw, topY + bh);
  roof.addColorStop(0, shade(look.roof, 0.3));
  roof.addColorStop(1, shade(look.roof, -0.08));
  ctx.fillStyle = roof;
  ctx.fillRect(x0, topY, bw, bh);
  ctx.strokeRect(x0, topY, bw, bh);

  if (look.style === 'gable') {
    // The far slope is in shade, and a ridge runs across.
    ctx.fillStyle = shade(look.roof, -0.22);
    ctx.fillRect(x0 + 1.5, topY + 1.5, bw - 3, bh * 0.42);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, topY + bh * 0.42 + 1.5);
    ctx.lineTo(x0 + bw, topY + bh * 0.42 + 1.5);
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    for (let x = x0 + 9; x < x0 + bw - 3; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, topY + 2);
      ctx.lineTo(x, topY + bh - 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (look.style === 'battlements') {
    // Teeth along the near and the far edge of the roof.
    const tooth = 9;
    const gap = 7;
    const count = Math.max(2, Math.floor((bw + gap) / (tooth + gap)));
    const span = count * tooth + (count - 1) * gap;
    const start = x0 + (bw - span) / 2;
    ctx.lineWidth = 2;
    for (const [y, tint] of [[topY - 6, 0.22], [frontY - 6, 0.05]] as const) {
      ctx.fillStyle = shade(look.body, tint);
      for (let i = 0; i < count; i += 1) {
        const x = start + i * (tooth + gap);
        ctx.fillRect(x, y, tooth, 8);
        ctx.strokeRect(x, y, tooth, 8);
      }
    }
    if (look.flag) {
      // A keep in the middle with the letter on its roof, and a banner at its corner.
      const kx = x0 + bw * 0.28, ky = topY + bh * 0.24, kw = bw * 0.44, kh = bh * 0.52;
      ctx.fillStyle = shade(look.roof, -0.2);
      ctx.fillRect(kx, ky, kw, kh);
      ctx.strokeRect(kx, ky, kw, kh);
      ctx.font = `bold ${Math.round(kh * 0.78)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff4d6';
      ctx.fillText(look.letter, kx + kw / 2, ky + kh / 2 + 2);
      const fx = kx + kw;
      const fy = ky + 2;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx, fy - 38);
      ctx.stroke();
      ctx.fillStyle = '#c23b2e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(fx + 1, fy - 38);
      ctx.lineTo(fx + 24, fy - 31);
      ctx.lineTo(fx + 1, fy - 23);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // The gate in the front wall.
      const gw = 26, gh = Math.min(34, height - 10);
      const gx = x0 + bw / 2 - gw / 2, gy = frontY + height - gh;
      ctx.fillStyle = '#3a2a1c';
      ctx.beginPath();
      ctx.moveTo(gx, gy + gh);
      ctx.lineTo(gx, gy + gw / 2);
      ctx.arc(gx + gw / 2, gy + gw / 2, gw / 2, Math.PI, 0);
      ctx.lineTo(gx + gw, gy + gh);
      ctx.closePath();
      ctx.fill();
    }
  } else if (look.style === 'wall') {
    // A walk along the top with joints across it, and teeth on both of its long sides.
    const upright = h > w;
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    if (upright) {
      for (let y = topY + 14; y < topY + bh - 4; y += 14) {
        ctx.beginPath();
        ctx.moveTo(x0 + 10, y);
        ctx.lineTo(x0 + bw - 10, y);
        ctx.stroke();
      }
    } else {
      for (let x = x0 + 14; x < x0 + bw - 4; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, topY + 8);
        ctx.lineTo(x, topY + bh - 8);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.lineWidth = 1.8;
    const tooth = 9;
    const gap = 8;
    if (upright) {
      const count = Math.max(2, Math.floor((bh + gap) / (tooth + gap)));
      const start = topY + (bh - (count * tooth + (count - 1) * gap)) / 2;
      for (const [x, tint] of [[x0 - 1, 0.25], [x0 + bw - 8, 0.02]] as const) {
        ctx.fillStyle = shade(look.body, tint);
        for (let i = 0; i < count; i += 1) {
          ctx.fillRect(x, start + i * (tooth + gap), 9, tooth);
          ctx.strokeRect(x, start + i * (tooth + gap), 9, tooth);
        }
      }
    } else {
      const count = Math.max(2, Math.floor((bw + gap) / (tooth + gap)));
      const start = x0 + (bw - (count * tooth + (count - 1) * gap)) / 2;
      for (const [y, tint] of [[topY - 5, 0.25], [frontY - 7, 0.05]] as const) {
        ctx.fillStyle = shade(look.body, tint);
        for (let i = 0; i < count; i += 1) {
          ctx.fillRect(start + i * (tooth + gap), y, tooth, 8);
          ctx.strokeRect(start + i * (tooth + gap), y, tooth, 8);
        }
      }
    }
  } else {
    // A dark opening in a flat roof: the shaft of a mine.
    ctx.fillStyle = shade(look.roof, -0.45);
    ctx.fillRect(x0 + bw * 0.3, topY + bh * 0.28, bw * 0.4, bh * 0.44);
  }

  // The letter, on a plaque on the front wall. The castle carries its letter on the keep.
  if (look.letter && !look.flag) {
    const size = Math.min(height - 8, 26);
    const cx = x0 + bw / 2;
    const cy = frontY + height / 2 + 1;
    ctx.fillStyle = 'rgba(40, 26, 14, 0.55)';
    roundRect(ctx, cx - size * 0.62, cy - size * 0.6, size * 1.24, size * 1.2, 5);
    ctx.fill();
    ctx.font = `bold ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff4d6';
    ctx.fillText(look.letter, cx, cy + 1);
  }

  // One gold stud per level, in the upper right corner of the roof.
  for (let i = 0; i < level; i += 1) {
    const cx = x0 + bw - 8 - i * 10;
    const cy = topY + 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd24a';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#6b4a10';
    ctx.stroke();
  }
}

/** The canvas of a ruin: a low heap on the footprint. */
export function ruinBox(w: number, h: number): FigureBox {
  const cw = w * CELL_W + PAD * 2;
  const ch = h * CELL_H + PAD * 2 + 10;
  return { w: cw, h: ch, anchorX: 0.5, anchorY: (ch - PAD) / ch };
}

export function paintRuin(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const box = ruinBox(w, h);
  const x0 = PAD + INSET;
  const bw = w * CELL_W - INSET * 2;
  const bh = h * CELL_H - INSET * 2;
  const y0 = box.h - PAD - INSET - bh;
  ctx.fillStyle = 'rgba(40, 32, 26, 0.35)';
  ctx.fillRect(x0, y0, bw, bh);
  ctx.lineWidth = 2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = 'round';
  // Stones, placed by a fixed pattern so that every ruin of one size looks the same.
  const stones = Math.max(5, Math.round((bw * bh) / 420));
  for (let i = 0; i < stones; i += 1) {
    const fx = ((i * 37) % 100) / 100;
    const fy = ((i * 61 + 17) % 100) / 100;
    const sw = 12 + ((i * 13) % 9);
    const sh = 8 + ((i * 7) % 6);
    const x = x0 + 3 + fx * (bw - sw - 6);
    const y = y0 + 1 + fy * (bh - sh - 4);
    ctx.fillStyle = shade('#8d877f', (((i * 29) % 40) - 20) / 100);
    ctx.beginPath();
    ctx.moveTo(x, y + sh);
    ctx.lineTo(x + sw * 0.15, y + sh * 0.2);
    ctx.lineTo(x + sw * 0.6, y);
    ctx.lineTo(x + sw, y + sh * 0.45);
    ctx.lineTo(x + sw * 0.9, y + sh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** The canvas of an empty building spot: a plate lying on the ground. Anchored like a building. */
export function spotBox(w: number, h: number): FigureBox {
  const cw = w * CELL_W + PAD * 2;
  const ch = h * CELL_H + PAD * 2;
  return { w: cw, h: ch, anchorX: 0.5, anchorY: (ch - PAD) / ch };
}

export function paintSpot(ctx: CanvasRenderingContext2D, kind: BuildingKind, w: number, h: number): void {
  const look = KIND_LOOK[kind];
  const x0 = PAD + 4;
  const y0 = PAD + 4;
  const bw = w * CELL_W - 8;
  const bh = h * CELL_H - 8;
  roundRect(ctx, x0, y0, bw, bh, 8);
  ctx.fillStyle = 'rgba(255, 240, 200, 0.26)';
  ctx.fill();
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 246, 214, 0.95)';
  ctx.stroke();
  ctx.setLineDash([]);
  const letter = look.letter || 'С';
  const size = Math.min(bw, bh) * 0.56;
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(52, 38, 20, 0.55)';
  ctx.strokeText(letter, x0 + bw / 2, y0 + bh / 2 + 1);
  ctx.fillStyle = 'rgba(255, 248, 224, 0.95)';
  ctx.fillText(letter, x0 + bw / 2, y0 + bh / 2 + 1);
}

/** The canvas of a unit's disc. The anchor is the point under its feet. */
export function unitBox(look: UnitLook): FigureBox {
  const r = look.radius * CELL_W;
  const top = look.crown ? 14 : 4;
  const w = Math.ceil(r * 2 + 10);
  const h = Math.ceil(r * 2 + top + 6);
  return { w, h, anchorX: 0.5, anchorY: (top + r * 2) / h };
}

/** A disc lit from the upper left, with a rim in the colour of its kind and a letter or a crown. */
export function paintUnit(ctx: CanvasRenderingContext2D, look: UnitLook): void {
  const box = unitBox(look);
  const r = look.radius * CELL_W;
  const cx = box.w / 2;
  const top = look.crown ? 14 : 4;
  const cy = top + r;

  const body = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  body.addColorStop(0, shade(look.fill, 0.45));
  body.addColorStop(0.55, look.fill);
  body.addColorStop(1, shade(look.fill, -0.35));
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = look.rim;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(20, 12, 8, 0.75)';
  ctx.stroke();

  if (look.crown) {
    const cw = r * 1.15;
    const base = cy - r * 0.62;
    ctx.beginPath();
    ctx.moveTo(cx - cw / 2, base);
    ctx.lineTo(cx - cw / 2, base - 13);
    ctx.lineTo(cx - cw / 4, base - 6);
    ctx.lineTo(cx, base - 16);
    ctx.lineTo(cx + cw / 4, base - 6);
    ctx.lineTo(cx + cw / 2, base - 13);
    ctx.lineTo(cx + cw / 2, base);
    ctx.closePath();
    ctx.fillStyle = '#ffd24a';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#6b4a10';
    ctx.stroke();
    // The king's face: two eyes, so that the disc reads as someone.
    ctx.fillStyle = '#fff4d6';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy + r * 0.05, 2.6, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.3, cy + r * 0.05, 2.6, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const size = Math.round(r * 1.15);
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 12, 8, 0.7)';
  ctx.strokeText(look.mark, cx, cy + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(look.mark, cx, cy + 1);
}

/* ---------- a wall that has fallen ---------- */

/** A fixed scatter for the breaking of a wall: the same wall always breaks the same way. */
function chance(i: number, salt: number): number {
  let h = Math.imul(i * 374761393 + salt * 668265263, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * A broken wall, made of the picture of the whole one (`w` by `h` pixels): its upper works are
 * knocked off along a ragged line, pieces are bitten out of what is left, and stones of the same
 * masonry lie along its whole length. One picture for the whole footprint, so that it reads as a
 * wall that fell, not as a row of heaps.
 */
export function paintBrokenWall(ctx: CanvasRenderingContext2D, img: CanvasImageSource, w: number, h: number, upright: boolean): void {
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  if (upright) {
    // The wall runs away from the eye: the far tower goes, and bites are taken out of both sides all the way down.
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    const steps = 6;
    for (let i = steps; i >= 0; i -= 1) ctx.lineTo((w * i) / steps, h * (0.1 + 0.07 * chance(i, 1)));
    ctx.closePath();
    ctx.fill();
    const bites = 11;
    for (let i = 0; i < bites; i += 1) {
      const left = i % 2 === 0;
      const r = w * (0.26 + 0.2 * chance(i, 2));
      const y = h * (0.16 + (0.8 * (i + chance(i, 3) * 0.6)) / bites);
      ctx.beginPath();
      ctx.ellipse(left ? w * 0.04 : w * 0.96, y, r, r * (0.7 + 0.5 * chance(i, 4)), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // The near tower loses its top and its banner.
    ctx.beginPath();
    ctx.ellipse(w * 0.55, h * 0.74, w * 0.5, h * 0.045, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // The wall stands across the view: everything above a ragged line goes, with two breaches cut nearly to the ground.
    const steps = 16;
    const breach = [3 + Math.floor(chance(1, 5) * 3), 10 + Math.floor(chance(2, 5) * 3)];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    for (let i = steps; i >= 0; i -= 1) {
      const deep = breach.includes(i) ? 0.2 : 0;
      ctx.lineTo((w * i) / steps + (chance(i, 6) - 0.5) * (w / steps) * 0.6, h * (0.56 + 0.14 * chance(i, 7) + deep));
    }
    ctx.closePath();
    ctx.fill();
  }

  // Stones of the wall itself, fallen along its length.
  ctx.globalCompositeOperation = 'source-over';
  const stones = upright ? 26 : 22;
  for (let i = 0; i < stones; i += 1) {
    const s = (upright ? w * 0.13 : h * 0.1) * (0.7 + 0.9 * chance(i, 8));
    // Where the stone is taken from: plain masonry.
    const sx = upright ? w * (0.3 + 0.3 * chance(i, 9)) : w * (0.1 + 0.76 * chance(i, 9));
    const sy = upright ? h * (0.2 + 0.45 * chance(i, 10)) : h * (0.76 + 0.14 * chance(i, 10));
    // Where it lies.
    const dx = upright ? w * (0.1 + 0.72 * chance(i, 11)) : w * (0.03 + 0.9 * ((i + chance(i, 11)) / stones));
    const dy = upright ? h * (0.13 + 0.8 * ((i + chance(i, 12)) / stones)) : h * (0.6 + 0.3 * chance(i, 12));
    ctx.save();
    ctx.translate(dx, dy);
    ctx.fillStyle = 'rgba(20, 14, 8, 0.4)';
    ctx.beginPath();
    ctx.ellipse(s * 0.12, s * 0.42, s * 0.62, s * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate((chance(i, 13) - 0.5) * 1.6);
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, -s * (0.2 + 0.25 * chance(i, 14)));
    ctx.lineTo(s * (0.1 + 0.3 * chance(i, 15)), -s * 0.5);
    ctx.lineTo(s * 0.5, -s * 0.05);
    ctx.lineTo(s * (0.25 + 0.2 * chance(i, 16)), s * 0.45);
    ctx.lineTo(-s * 0.4, s * 0.4);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, sx, sy, s, s, -s / 2, -s / 2, s, s);
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.strokeStyle = 'rgba(40, 28, 18, 0.55)';
    ctx.stroke();
    ctx.restore();
  }

  // Dust and soot over all of it.
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(34, 24, 16, 0.24)';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- the badge over an empty plot ---------- */

/** The side of a badge's canvas, in world points. */
export const badgeSize = (): number => 38;

/**
 * A round wooden badge with a sign of what may be built on the plot: a tower, a stretch of wall, a
 * bow, a shield, a coin, a pick. Gold-rimmed when there is gold to build, dull when there is not.
 */
/** The mark of a spot that takes either house of soldiers: neither a bow nor a shield, a house with a pennant. */
export type BadgeMark = BuildingKind | 'barracks';

export function paintBadge(ctx: CanvasRenderingContext2D, kind: BadgeMark, rich: boolean): void {
  const s = badgeSize();
  const c = s / 2;
  const r = s / 2 - 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const wood = ctx.createLinearGradient(0, c - r, 0, c + r);
  wood.addColorStop(0, rich ? '#6b4a2a' : '#5a5148');
  wood.addColorStop(1, rich ? '#3d2814' : '#38322c');
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = rich ? '#ffcf4a' : '#a39a8c';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, r + 1.6, 0, Math.PI * 2);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(20, 12, 6, 0.85)';
  ctx.stroke();

  const ink = rich ? '#fff3cf' : '#d4ccc0';
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.2;
  switch (kind) {
    case 'tower': {
      // A tower: a shaft with a wider, toothed top.
      ctx.fillRect(c - 4.5, c - 3, 9, 11);
      ctx.fillRect(c - 7, c - 8, 14, 5);
      ctx.clearRect(c - 3.4, c - 8.2, 2.2, 2.4);
      ctx.clearRect(c + 1.2, c - 8.2, 2.2, 2.4);
      ctx.fillStyle = wood;
      ctx.fillRect(c - 3.4, c - 8.2, 2.2, 2.4);
      ctx.fillRect(c + 1.2, c - 8.2, 2.2, 2.4);
      ctx.fillRect(c - 1.3, c + 3, 2.6, 5);
      break;
    }
    case 'wall': {
      // Courses of stone.
      ctx.lineWidth = 1.6;
      for (let row = 0; row < 3; row += 1) {
        const y = c - 7 + row * 5;
        const shift = row % 2 === 0 ? 0 : 3.5;
        for (let x = c - 9 + shift - 7; x < c + 9; x += 7) {
          const x0 = Math.max(c - 9, x), x1 = Math.min(c + 9, x + 6);
          if (x1 - x0 > 1.5) ctx.fillRect(x0, y, x1 - x0, 4);
        }
      }
      break;
    }
    case 'archers': {
      // A bow with its string and an arrow on it.
      ctx.beginPath();
      ctx.arc(c - 4, c, 9, -Math.PI / 2.3, Math.PI / 2.3);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(c - 4 + 9 * Math.cos(Math.PI / 2.3), c - 9 * Math.sin(Math.PI / 2.3));
      ctx.lineTo(c - 4 + 9 * Math.cos(Math.PI / 2.3), c + 9 * Math.sin(Math.PI / 2.3));
      ctx.stroke();
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(c - 8, c);
      ctx.lineTo(c + 8, c);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c + 10, c);
      ctx.lineTo(c + 5.5, c - 3);
      ctx.lineTo(c + 5.5, c + 3);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'barracks': {
      // A house under a pitched roof, a door in it, a pennant on the ridge: soldiers live here, of whichever kind.
      ctx.beginPath();
      ctx.moveTo(c - 9.5, c - 0.5);
      ctx.lineTo(c, c - 7.5);
      ctx.lineTo(c + 9.5, c - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(c - 7.5, c + 0.5, 15, 8);
      ctx.fillStyle = wood;
      ctx.fillRect(c - 2, c + 3, 4, 5.5);
      ctx.fillStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(c, c - 7.5);
      ctx.lineTo(c, c - 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c, c - 12);
      ctx.lineTo(c + 5, c - 10.4);
      ctx.lineTo(c, c - 8.8);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'infantry': {
      // A shield.
      ctx.beginPath();
      ctx.moveTo(c - 7, c - 8);
      ctx.lineTo(c + 7, c - 8);
      ctx.lineTo(c + 7, c);
      ctx.quadraticCurveTo(c + 6, c + 7, c, c + 10);
      ctx.quadraticCurveTo(c - 6, c + 7, c - 7, c);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rich ? '#3d2814' : '#38322c';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(c, c - 6);
      ctx.lineTo(c, c + 7);
      ctx.moveTo(c - 5, c - 1.5);
      ctx.lineTo(c + 5, c - 1.5);
      ctx.stroke();
      break;
    }
    case 'mine': {
      // A pick.
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(c - 6, c + 8);
      ctx.lineTo(c + 4, c - 5);
      ctx.stroke();
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(c - 5, c - 7);
      ctx.quadraticCurveTo(c + 5, c - 10, c + 10, c + 1);
      ctx.stroke();
      break;
    }
    default: {
      // A coin: what a mill and the castle bring.
      ctx.fillStyle = rich ? '#ffd24a' : '#c9c0b2';
      ctx.beginPath();
      ctx.arc(c, c, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rich ? '#7a5510' : '#6b645a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c, c, 5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
