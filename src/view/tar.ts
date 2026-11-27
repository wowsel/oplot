/**
 * The tar tower seen at work. In the battle's rules it only has an aura — those within it are slowed
 * and burn — and nothing of that changes here. What is added is for the eye and the ear, and it speaks
 * of the slowing first: on a steady beat the tower throws a glob of tar at one of those its tar holds;
 * the glob bursts, a puddle is left for a few seconds, the tarred are dark, stand in tar and leave
 * footprints of it; those who also burn have a small flame at their feet; the cauldron glows while
 * anyone is within its reach.
 *
 * Whom a tower throws at, and on which step of the battle, is read from the battle's state alone
 * (`tarThrowsIn`): the picture and the sound ask the same question and get the same answer, and a
 * replay shows the same throws. Nothing here is random.
 */
import {
  TICKS_PER_SECOND, buildingAura, footprintOf, isStanding, shotOf, type BuildingState, type GameState, type UnitState, type World,
} from '../sim';
import type { ActiveMod } from '../sim/mods/active';

/** A tower with someone in its tar throws this often, and its glob flies this long. */
export const THROW_EVERY_TICKS = Math.round(1.2 * TICKS_PER_SECOND);
export const FLIGHT_TICKS = Math.round(0.45 * TICKS_PER_SECOND);
export const FLIGHT_MS = (FLIGHT_TICKS / TICKS_PER_SECOND) * 1000;
/** How high the glob rises at the middle of its way, in cells; where on the tower it leaves from, above the ground of its spot. */
export const ARC_CELLS = 1.3;
export const CAULDRON_UP = 1.15;
/** A puddle burns this long; no more than this many lie at once, the oldest gives way. */
export const PUDDLE_MS = 3000;
export const PUDDLES_MAX = 12;
/** The burst where the glob lands. */
export const SPLASH_MS = 430;
/** One in the tar leaves a footprint of it this often, and a footprint lies this long; no more than this many. */
export const DRIP_EVERY_MS = 320;
export const DRIP_MS = 1500;
export const DRIPS_MAX = 28;
/** A throw is shown and heard only if its step was no longer ago than this: a night run forward unseen throws nothing into the past. */
export const THROW_LATE_TICKS = 8;
/** One whom the tar slowed is the tower's while he is no farther than this beyond its reach, in cells: the tar lingers on him as he walks out. */
const TARRED_BEYOND = 0.9;

export interface TarTower {
  spotId: string;
  /** The middle of its spot on the ground, and where the cauldron is, in cells. */
  x: number;
  y: number;
  top: number;
  radius: number;
  /** Those in its tar — slowed by it, or alight from it — alive, in the order of their ids: the ones it throws at. */
  tarred: UnitState[];
  /** Those of them it has set alight. */
  burning: UnitState[];
  /** Someone of the enemy is within its reach: the cauldron is at work. */
  active: boolean;
  /** Its tar burns by itself (the tower of the lands with walls). Where it does not — on a land of the march — nothing of its picture is fire: the fire there is a catapult's. */
  fire: boolean;
}

export interface TarThrow {
  spotId: string;
  unitId: number;
  /** The step of the battle the glob leaves on. */
  tick: number;
  from: { x: number; y: number; up: number };
  to: { x: number; y: number };
}

/** Each tower throws on its own beat: towers side by side do not throw as one. */
function phaseOf(spotId: string): number {
  let h = 0;
  for (let i = 0; i < spotId.length; i += 1) h = (h * 31 + spotId.charCodeAt(i)) >>> 0;
  return h % THROW_EVERY_TICKS;
}

/** How far a point is from a rectangle of cells; nought inside it. */
function gap(r: { x: number; y: number; w: number; h: number }, x: number, y: number): number {
  return Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));
}

/**
 * The buildings that slow or burn those near them, as they stand now: the tar towers and whatever else
 * the game gives such an aura. The slowing itself does not say whose it is: one slowed and within a
 * tower's reach (or a step beyond it, while the tar lingers) is taken for that tower's.
 */
export function tarTowers(state: GameState, world: World, mods?: readonly ActiveMod[]): TarTower[] {
  const out: TarTower[] = [];
  for (const b of Object.values(state.buildings) as BuildingState[]) {
    if (!isStanding(b)) continue;
    const aura = buildingAura(state, world, b, mods);
    const r = footprintOf(world, b.spotId);
    if (!aura || (aura.dps <= 0 && aura.slowMul >= 1) || !r) continue;
    const burning: UnitState[] = [], held: UnitState[] = [];
    let active = false;
    for (const u of state.units) {
      if (u.side !== 'enemy' || u.hp <= 0) continue;
      const far = gap(r, u.x, u.y);
      if (far <= aura.radius) active = true;
      const alight = u.effects.some((e) => e.kind === 'burn' && e.source?.spotId === b.spotId);
      if (alight) burning.push(u);
      // Covered in tar is a state of its own where the game has it (`tarred`); else the slowing stands for it.
      const covered = u.effects.some((e) => e.kind === (aura.tarTicks !== undefined ? 'tarred' : 'slow'));
      if (alight || (far <= aura.radius + TARRED_BEYOND && covered)) held.push(u);
    }
    burning.sort((p, q) => p.id - q.id);
    held.sort((p, q) => p.id - q.id);
    out.push({ spotId: b.spotId, x: r.x + r.w / 2, y: r.y + r.h, top: CAULDRON_UP, radius: aura.radius, tarred: held, burning, active: active || held.length > 0, fire: aura.dps > 0 });
  }
  return out.sort((p, q) => (p.spotId < q.spotId ? -1 : p.spotId > q.spotId ? 1 : 0));
}

/**
 * The throws of the steps `from`…`to` (both counted), with the battle as it stands at `to`: a tower
 * with someone in its tar throws on every beat of its own, at each of them in turn. Of a long gap — a
 * night run forward without drawing — only the last few steps count.
 */
export function tarThrowsIn(towers: readonly TarTower[], from: number, to: number): TarThrow[] {
  const out: TarThrow[] = [];
  const first = Math.max(from, to - THROW_LATE_TICKS + 1);
  for (const t of towers) {
    if (t.tarred.length === 0) continue;
    const phase = phaseOf(t.spotId);
    for (let tick = first; tick <= to; tick += 1) {
      if ((tick + phase) % THROW_EVERY_TICKS !== 0) continue;
      const turn = Math.floor((tick + phase) / THROW_EVERY_TICKS);
      const u = t.tarred[turn % t.tarred.length];
      out.push({ spotId: t.spotId, unitId: u.id, tick, from: { x: t.x, y: t.y, up: t.top }, to: { x: u.x, y: u.y } });
    }
  }
  return out;
}

/** The buildings whose shot sets the tarred alight, as they stand now (a catapult of the second level on a land of the march): by spot. */
export function igniters(state: GameState, world: World): Set<string> {
  const out = new Set<string>();
  for (const b of Object.values(state.buildings) as BuildingState[]) {
    if (!isStanding(b)) continue;
    const ignite = shotOf(world, b)?.ignite;
    if (ignite && ignite.dps[b.level - 1] > 0) out.add(b.spotId);
  }
  return out;
}

/**
 * Those covered in tar, those of them alight, and those set alight by a stone of fire: by id. One
 * covered in tar stays so for a while after he has left the tower (`tarred`), wherever he has gone.
 */
export function tarred(state: GameState, towers: readonly TarTower[], lit: ReadonlySet<string> = new Set()): { tarred: Set<number>; burning: Set<number>; ignited: Set<number> } {
  const held = new Set<number>(), burning = new Set<number>(), ignited = new Set<number>();
  for (const t of towers) {
    for (const u of t.tarred) held.add(u.id);
    for (const u of t.burning) burning.add(u.id);
  }
  if (towers.length > 0 || lit.size > 0) {
    for (const u of state.units) {
      if (u.side !== 'enemy' || u.hp <= 0) continue;
      let covered = false, alight = false;
      for (const e of u.effects) {
        if (e.kind === 'tarred') covered = true;
        else if (e.kind === 'burn' && e.source?.spotId !== undefined && lit.has(e.source.spotId)) alight = true;
      }
      if (covered || alight) held.add(u.id);
      if (alight) { burning.add(u.id); ignited.add(u.id); }
    }
  }
  return { tarred: held, burning, ignited };
}

/** A flash of fire running from one alight to the next, in cells, begun at `t0`. */
export interface FireRun { x0: number; y0: number; x1: number; y1: number; t0: number }
/** The flash runs this long; no more than this many are kept. */
export const RUN_MS = 320;
export const RUNS_MAX = 24;
/** One just set alight is shown catching fire for this long. */
export const CATCH_MS = 420;

export interface Glob { x0: number; y0: number; up: number; x1: number; y1: number; t0: number; unitId: number; fire?: boolean }
export interface Puddle { x: number; y: number; t0: number; turn: number; fire?: boolean }
interface Splash { x: number; y: number; t0: number; fire?: boolean }
interface Drip { x: number; y: number; t0: number; turn: number }

/**
 * What of the tar is on the screen, kept from frame to frame: the globs in the air, the puddles, the
 * bursts, the drops; and what the towers and the enemies are at, read anew each frame.
 */
export class TarShow {
  towers: TarTower[] = [];
  /** Those in the tar, and those of them alight. */
  tarred = new Set<number>();
  burning = new Set<number>();
  /** Those a stone of fire set alight; when each caught fire, by the view's clock; the flashes running between them; how many have caught and how many flashes have run. */
  ignited = new Set<number>();
  readonly caughtAt = new Map<number, number>();
  readonly runs: FireRun[] = [];
  caught = 0;
  ran = 0;
  readonly globs: Glob[] = [];
  readonly puddles: Puddle[] = [];
  readonly splashes: Splash[] = [];
  readonly drips: Drip[] = [];
  /** When each tower last threw, by the view's clock. */
  readonly kickAt = new Map<string, number>();
  /** Globs thrown and puddles made since the battle began: for the checks. */
  thrown = 0;
  landed = 0;
  private lastTick = -1;
  private readonly dripAt = new Map<number, number>();
  private night = -1;
  private steps = 0;
  private lastNow = -Infinity;

  reset(): void {
    this.towers = [];
    this.tarred.clear();
    this.burning.clear();
    this.ignited.clear();
    this.caughtAt.clear();
    this.runs.length = 0;
    this.caught = 0;
    this.ran = 0;
    this.globs.length = 0;
    this.puddles.length = 0;
    this.splashes.length = 0;
    this.drips.length = 0;
    this.kickAt.clear();
    this.dripAt.clear();
    this.thrown = 0;
    this.landed = 0;
    this.lastTick = -1;
    this.night = -1;
    this.lastNow = -Infinity;
  }

  /**
   * One frame: reads the towers, starts the globs of the steps since the last frame, lands those that
   * have flown. `full` is the full picture; the reduced one keeps the glob and the tint and nothing that lies or drips.
   */
  update(state: GameState, world: World, mods: readonly ActiveMod[] | undefined, now: number, full: boolean): void {
    // A battle begun anew, a save loaded, a day jumped to: nothing of the old night is carried over.
    // (And a clock that has gone back — a check lets go of the one it held — takes what was in the air with it.)
    if (state.tick < this.lastTick || state.day !== this.night || now < this.lastNow) {
      const thrown = now < this.lastNow && state.day === this.night ? [this.thrown, this.landed] : [0, 0];
      this.reset();
      [this.thrown, this.landed] = thrown;
      this.night = state.day;
    }
    this.towers = state.phase === 'night' ? tarTowers(state, world, mods) : [];
    const who = state.phase === 'night' ? tarred(state, this.towers, igniters(state, world)) : tarred(state, []);
    this.tarred = who.tarred;
    this.burning = who.burning;
    // Those a stone of fire has just set alight: the first of a frame catch it from the stone, the rest
    // from the nearest one alight — the fire is seen to run through the pack.
    const fresh: UnitState[] = [];
    for (const u of state.units) if (who.ignited.has(u.id) && !this.ignited.has(u.id) && !this.caughtAt.has(u.id)) fresh.push(u);
    if (fresh.length > 0) {
      const lit: UnitState[] = state.units.filter((u) => this.ignited.has(u.id) && who.ignited.has(u.id));
      fresh.sort((p, q) => p.id - q.id);
      for (const u of fresh) {
        this.caughtAt.set(u.id, now);
        this.caught += 1;
        let from: UnitState | null = null, best = Infinity;
        for (const v of lit) { const d = Math.hypot(v.x - u.x, v.y - u.y); if (d < best) { best = d; from = v; } }
        if (from && best <= 2.5) {
          this.runs.push({ x0: from.x, y0: from.y, x1: u.x, y1: u.y, t0: now });
          this.ran += 1;
          if (this.runs.length > RUNS_MAX) this.runs.splice(0, this.runs.length - RUNS_MAX);
        }
        lit.push(u);
      }
    }
    this.ignited = who.ignited;
    for (const [id, t0] of this.caughtAt) if (now - t0 >= CATCH_MS && !who.ignited.has(id)) this.caughtAt.delete(id);
    for (let i = this.runs.length - 1; i >= 0; i -= 1) if (now - this.runs[i].t0 >= RUN_MS) this.runs.splice(i, 1);
    if (this.lastTick >= 0 && state.tick > this.lastTick) {
      for (const th of tarThrowsIn(this.towers, this.lastTick + 1, state.tick)) {
        this.globs.push({ x0: th.from.x, y0: th.from.y, up: th.from.up, x1: th.to.x, y1: th.to.y, t0: now, unitId: th.unitId, fire: this.towers.find((t) => t.spotId === th.spotId)?.fire === true });
        this.kickAt.set(th.spotId, now);
        this.thrown += 1;
      }
    }
    this.lastTick = state.tick;
    this.lastNow = now;
    // The glob follows the one it was thrown at while it flies: it lands where he is, not where he was.
    for (let i = this.globs.length - 1; i >= 0; i -= 1) {
      const g = this.globs[i];
      const u = state.units.find((v) => v.id === g.unitId && v.hp > 0);
      if (u) { g.x1 = u.x; g.y1 = u.y; }
      if (now - g.t0 < FLIGHT_MS) continue;
      this.globs.splice(i, 1);
      this.landed += 1;
      this.splashes.push({ x: g.x1, y: g.y1, t0: now, fire: g.fire });
      if (full) {
        this.puddles.push({ x: g.x1, y: g.y1, t0: now, turn: this.landed, fire: g.fire });
        if (this.puddles.length > PUDDLES_MAX) this.puddles.splice(0, this.puddles.length - PUDDLES_MAX);
      }
    }
    for (let i = this.puddles.length - 1; i >= 0; i -= 1) if (now - this.puddles[i].t0 >= PUDDLE_MS) this.puddles.splice(i, 1);
    for (let i = this.splashes.length - 1; i >= 0; i -= 1) if (now - this.splashes[i].t0 >= SPLASH_MS) this.splashes.splice(i, 1);
    for (let i = this.drips.length - 1; i >= 0; i -= 1) if (now - this.drips[i].t0 >= DRIP_MS) this.drips.splice(i, 1);
    if (!full) { this.drips.length = 0; this.puddles.length = 0; return; }
    // Those in the tar leave footprints of it: one where each of them is, now and then.
    for (const u of state.units) {
      if (!this.tarred.has(u.id)) continue;
      const last = this.dripAt.get(u.id) ?? -1e9;
      if (now - last < DRIP_EVERY_MS) continue;
      this.dripAt.set(u.id, now);
      this.steps += 1;
      this.drips.push({ x: u.x, y: u.y, t0: now, turn: this.steps });
      if (this.drips.length > DRIPS_MAX) this.drips.splice(0, this.drips.length - DRIPS_MAX);
    }
    if (this.dripAt.size > 64) for (const id of [...this.dripAt.keys()]) if (!this.tarred.has(id)) this.dripAt.delete(id);
  }
}

/* ---------- the pictures drawn where the art has none ---------- */

/** A dark glob with a gleam on it. */
export function paintTarGlob(ctx: CanvasRenderingContext2D, s: number): void {
  const c = s / 2;
  const g = ctx.createRadialGradient(c - s * 0.12, c - s * 0.14, s * 0.05, c, c, s * 0.46);
  g.addColorStop(0, '#5a4636');
  g.addColorStop(0.45, '#241a14');
  g.addColorStop(1, '#0c0907');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(c, c, s * 0.42, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 196, 120, 0.55)';
  ctx.beginPath();
  ctx.ellipse(c - s * 0.14, c - s * 0.14, s * 0.1, s * 0.06, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // A lick of fire at its tail.
  ctx.fillStyle = 'rgba(255, 140, 40, 0.7)';
  ctx.beginPath();
  ctx.ellipse(c + s * 0.24, c + s * 0.18, s * 0.12, s * 0.08, 0.6, 0, Math.PI * 2);
  ctx.fill();
}

/** The burst: dark spatters thrown out from the middle, a hot heart. */
export function paintTarSplash(ctx: CanvasRenderingContext2D, s: number): void {
  const c = s / 2;
  const heart = ctx.createRadialGradient(c, c, 0, c, c, s * 0.3);
  heart.addColorStop(0, 'rgba(255, 226, 150, 0.95)');
  heart.addColorStop(0.5, 'rgba(255, 130, 40, 0.75)');
  heart.addColorStop(1, 'rgba(255, 90, 20, 0)');
  ctx.fillStyle = heart;
  ctx.beginPath();
  ctx.arc(c, c, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#17110d';
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.22;
    const d = s * (0.26 + 0.1 * ((i * 7) % 3) / 2);
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d * 0.62, s * (0.07 - 0.012 * (i % 3)), s * 0.035, a, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A puddle of tar on the ground, seen from the side: dark, with a rim of embers. */
export function paintTarPuddle(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2, cy = h / 2;
  ctx.fillStyle = 'rgba(255, 120, 30, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.48, h * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.44);
  g.addColorStop(0, '#0d0a08');
  g.addColorStop(0.75, '#1c1410');
  g.addColorStop(1, 'rgba(40, 24, 14, 0.85)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.44, h * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.3, cy + h * 0.16, w * 0.14, h * 0.16, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + w * 0.28, cy - h * 0.12, w * 0.12, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 210, 150, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.1, cy - h * 0.1, w * 0.16, h * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** A small flame: a hot tongue, pale at the root. Its foot is the bottom middle of the box. */
export function paintTarFlame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  const tongue = (k: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, h * (1 - 0.96 * k));
    ctx.bezierCurveTo(cx + w * 0.5 * k, h * (1 - 0.5 * k), cx + w * 0.42 * k, h * 0.98, cx, h);
    ctx.bezierCurveTo(cx - w * 0.42 * k, h * 0.98, cx - w * 0.5 * k, h * (1 - 0.5 * k), cx, h * (1 - 0.96 * k));
    ctx.fill();
  };
  tongue(1, 'rgba(255, 96, 24, 0.9)');
  tongue(0.68, 'rgba(255, 170, 50, 0.95)');
  tongue(0.38, 'rgba(255, 240, 180, 0.95)');
}
