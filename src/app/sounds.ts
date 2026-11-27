/**
 * What is heard of what happened: each event of the battle as a sound, placed between the ears
 * by where it happened on the screen and made quieter the farther it is outside it. The sound
 * layer gets only the key, the side and the loudness.
 */
import { footprintOf, KING_ID, TICKS_PER_SECOND, type GameEvent, type GameState, type World } from '../sim';
import type { Cue } from '../audio/engine';
import { activeMods } from '../sim/mods/active';
import { FLIGHT_TICKS, igniters, tarThrowsIn, tarTowers, tarred } from '../view/tar';

/** Where a point of the land is on the screen, in points; and how large the screen is. */
export interface Ear {
  toScreen(x: number, y: number): { x: number; y: number };
  width: number;
  height: number;
}

/** How far to the side a sound at the edge of the screen is heard. */
const PAN_AT_EDGE = 0.7;
/** Just outside the screen a sound is this loud, and it fades to nothing this many screen widths away. */
const AT_EDGE = 0.6;
const FADE_WIDTHS = 0.75;

/** Where a sound at screen point (sx, sy) is heard, or null when it is too far to be heard at all. */
export function heard(sx: number, sy: number, width: number, height: number): { pan: number; gain: number } | null {
  const half = width / 2;
  const pan = Math.max(-1, Math.min(1, ((sx - half) / half) * PAN_AT_EDGE));
  const out = Math.max(0, -sx, sx - width, -sy, sy - height);
  if (out === 0) return { pan, gain: 1 };
  const k = out / (Math.max(width, height) * FADE_WIDTHS);
  if (k >= 1) return null;
  return { pan, gain: AT_EDGE * (1 - k) };
}

/** The sound of a blow, by who deals it. */
export function blowOf(kind: string): string {
  switch (kind) {
    case 'hound':
      return 'bite';
    case 'armored':
    case 'chief':
    case 'brute':
      return 'club.hit';
    case 'ram':
      return 'ram.hit';
    default:
      return 'blade.hit';
  }
}

/** A kind's own blow and its own shot, where the sounds have them; the engine falls back to the old key (`or`) where they have not. */
export const strikeOf = (kind: string): string => `strike.${kind}`;
export const shootOf = (kind: string): string => `shoot.${kind}`;
/** The king shoots only with the bow a perk gives him: the bow has a voice of its own. */
const KING_BOW = 'kingbow';
/** The clerics' mending is heard no more often than this, all of them together; a bleat, no more often than this. */
export const HEAL_EVERY_SEC = 0.4;
export const BLEAT_EVERY_SEC = 1;
/** A pack of those that fly is heard when it comes, no more often than this; a squad's full frenzy, no more often than this. */
export const SWARM_EVERY_SEC = 4;
export const FRENZY_EVERY_SEC = 5;

/** The tar tower's throw, the burst of its glob, and the bed of tar that burns: one for all the towers. */
export const TAR_THROW = 'strike.tar.throw';
export const TAR_SPLASH = 'strike.tar.splash';
export const TAR_BURN = 'ambient.tar.burn';
/** A catapult's stone of fire leaving it, and the tarred catching fire: the second no more often than this, however many catch. */
export const FIRE_STONE = 'strike.catapult.fire';
export const IGNITE = 'strike.catapult.ignite';
export const IGNITE_EVERY_SEC = 0.35;

const NOBODY: ReadonlySet<number> = new Set();

export class SoundCues {
  /** The step of the battle the tar was last listened to on, and the globs then in the air: when and where each lands. */
  private tarTick = -1;
  private tarDay = -1;
  private tarLandings: { tick: number; x: number; y: number }[] = [];
  /** Those a stone of fire had alight when last listened to, and the step the catching was last heard on. */
  private alight = new Set<number>();
  private igniteAt = -1e9;
  /** What each shot in the air is, to know how it lands. */
  private readonly shots = new Map<number, 'arrow' | 'stone' | 'fireball'>();
  /** The step of the battle the last mending and the last bleat were heard on. */
  private healAt = -1e9;
  private bleatAt = -1e9;
  private swarmAt = -1e9;
  /** The stage of the frenzy each soldier was at on the batch before, and when each squad's full frenzy was last heard. */
  private readonly frenzyWas = new Map<number, number>();
  private readonly frenzyAt = new Map<string, number>();
  /** The perks that have sounded this night: each is heard once a night. */
  private readonly firedTonight = new Set<string>();

  /** The sounds of one batch of events. */
  cues(events: readonly GameEvent[], state: GameState, world: World, ear: Ear): Cue[] {
    const out: Cue[] = [];
    const unitAt = (id: number): { x: number; y: number; kind: string } | undefined => state.units.find((u) => u.id === id);
    const spotAt = (spotId: string): { x: number; y: number } | null => {
      const r = footprintOf(world, spotId);
      return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
    };
    /** A sound where something happened on the land. */
    const at = (key: string, p: { x: number; y: number } | null | undefined, opts: Partial<Cue> & { floor?: number } = {}): void => {
      if (!p) return;
      const s = ear.toScreen(p.x, p.y);
      const h = heard(s.x, s.y, ear.width, ear.height);
      const floor = opts.floor ?? 0;
      if (!h && floor === 0) return;
      out.push({ key, pan: h?.pan ?? 0, gain: Math.max(floor, h?.gain ?? 0), vary: opts.vary, bus: opts.bus, ...(opts.or ? { or: opts.or } : {}) });
    };
    // The clock of the battle: a new battle, or one loaded from a save, starts it anew.
    if (state.tick < this.healAt) this.healAt = -1e9;
    if (state.tick < this.bleatAt) this.bleatAt = -1e9;
    if (state.tick < this.swarmAt) {
      this.swarmAt = -1e9;
      this.frenzyAt.clear();
      this.frenzyWas.clear();
    }
    /** A sound that is everyone's: the same wherever the camera is. */
    const everywhere = (key: string, bus: Cue['bus'] = 'sfx'): void => {
      out.push({ key, pan: 0, gain: 1, bus });
    };
    const ending = events.some((e) => e.type === 'battleEnded');
    let coin = false;

    for (const e of events) {
      switch (e.type) {
        case 'unitStruck': {
          const u = unitAt(e.unitId);
          if (u) at(strikeOf(u.kind), u, { vary: true, or: blowOf(u.kind) });
          break;
        }
        case 'unitAttacked': {
          const u = unitAt(e.unitId);
          const b = state.buildings[e.spotId];
          const key = u?.kind === 'ram' ? 'ram.hit' : b?.kind === 'wall' ? 'wall.hit' : 'building.hit';
          // One that flies bites in its own voice, where the sounds have it.
          if (u && world.content.units[u.kind]?.behaviour === 'flyer') at(strikeOf(u.kind), u, { vary: true, or: key });
          else at(key, u ?? spotAt(e.spotId), { vary: true });
          break;
        }
        case 'unitShot': {
          const u = unitAt(e.unitId);
          // A fireball is thrown and lands in its own voice; everything else a soldier looses lands as an arrow.
          const fireball = e.look === 'fireball';
          this.shots.set(e.projectileId, fireball ? 'fireball' : 'arrow');
          if (u && fireball) at('mage.fireball', u, { vary: true, or: shootOf(u.kind) });
          else if (u) at(shootOf(e.unitId === KING_ID ? KING_BOW : u.kind), u, { vary: true, or: u.kind === 'crossbowman' ? 'bolt.loose' : 'arrow.loose' });
          break;
        }
        case 'unitChained':
          at('mage.lightning', unitAt(e.unitId), { vary: true, or: 'arrow.loose' });
          break;
        case 'unitSpawned': {
          // A pack of those that fly is heard coming, wherever the camera is: once for the pack, not for each of it.
          if (world.content.units[e.kind]?.behaviour !== 'flyer' || state.tick - this.swarmAt < SWARM_EVERY_SEC * TICKS_PER_SECOND) break;
          this.swarmAt = state.tick;
          at(`${e.kind}.swarm`, unitAt(e.unitId), { vary: true, floor: 0.6 });
          break;
        }
        case 'buildingShot': {
          const stone = state.buildings[e.spotId]?.variantId === 'catapult';
          this.shots.set(e.projectileId, stone ? 'stone' : 'arrow');
          // A stone of fire has its own voice, where the sounds have it.
          if (stone && igniters(state, world).has(e.spotId)) at(FIRE_STONE, spotAt(e.spotId), { vary: true, or: 'stone.launch' });
          else at(stone ? 'stone.launch' : 'arrow.loose', spotAt(e.spotId), { vary: true });
          break;
        }
        case 'projectileLanded': {
          const what = this.shots.get(e.projectileId);
          this.shots.delete(e.projectileId);
          if (what === 'stone') at('stone.impact', e, { vary: true });
          // The burst is heard whether or not anyone stood in it.
          else if (what === 'fireball') at('fireball.hit', e, { vary: true, or: 'arrow.hit' });
          else if (e.hitIds.length > 0) at('arrow.hit', e, { vary: true });
          break;
        }
        case 'buildingDestroyed':
          // A building that falls is heard wherever the camera is.
          at('building.fall', spotAt(e.spotId), { floor: 0.5 });
          break;
        case 'built':
        case 'upgraded':
        case 'repaired':
          at(e.type === 'built' ? 'build' : e.type === 'upgraded' ? 'upgrade' : 'repair', spotAt(e.spotId), { floor: 1 });
          break;
        case 'income':
          // Gold taken rings no coin.
          if (e.amount > 0) coin = true;
          break;
        case 'nightStarted':
          this.shots.clear();
          this.firedTonight.clear();
          everywhere('night.horn');
          break;
        case 'nightEnded':
          // The battle's own end is not a morning: its music says it.
          if (!ending) everywhere('dawn.bell');
          break;
        case 'kingFell':
          everywhere('king.fall');
          break;
        case 'kingReturned':
          everywhere('king.return');
          break;
        case 'abilityUsed':
          at('ability', unitAt(e.unitId) ?? unitAt(KING_ID), { floor: 1 });
          break;
        case 'unitDied': {
          const side = world.content.units[e.kind]?.side;
          if (e.kind !== 'king') at(side === 'enemy' ? 'enemy.die' : 'ally.die', e, { vary: true });
          break;
        }
        case 'squadOrdered':
          everywhere('squad.order', 'ui');
          break;
        case 'soldierReturned':
          // A soldier of the reserve is back: heard where he stands, in the voice of an order taken.
          at('squad.order', e, { vary: true });
          break;
        case 'unitHealed': {
          // Three clerics mend three times in a second and a half: together they are heard as one, now and then.
          if (state.tick - this.healAt < HEAL_EVERY_SEC * TICKS_PER_SECOND) break;
          const healer = e.source.unitId !== undefined ? unitAt(e.source.unitId) : undefined;
          const before = out.length;
          at('strike.cleric', healer ?? unitAt(e.unitId), { vary: true });
          if (out.length > before) this.healAt = state.tick;
          break;
        }
        case 'unitSheeped': {
          if (state.tick - this.bleatAt < BLEAT_EVERY_SEC * TICKS_PER_SECOND) break;
          const before = out.length;
          at('sheep', unitAt(e.unitId), { vary: true });
          if (out.length > before) this.bleatAt = state.tick;
          break;
        }
        case 'modTriggered':
          // A perk did its work: heard wherever the camera is, the first time in a night only — one
          // that works with every kill would otherwise ring without end. The king who rises is heard
          // as a king who returns; the castle that holds, as its bell; anything else, as an order taken.
          if (this.firedTonight.has(e.modId)) break;
          this.firedTonight.add(e.modId);
          if (e.modId === 'unbreakable') everywhere('king.return');
          else if (e.modId === 'lastStand') out.push({ key: 'dawn.bell', pan: 0, gain: 0.7, bus: 'sfx' });
          else out.push({ key: 'squad.order', pan: 0, gain: 0.6, bus: 'ui' });
          break;
        default:
          break;
      }
    }
    // A soldier who has just reached the top of his frenzy is heard: once for his squad, and not again for a while.
    const seen = new Set<number>();
    for (const u of state.units) {
      const stage = u.soldier?.frenzy;
      if (stage === undefined || u.soldier === null) continue;
      seen.add(u.id);
      const was = this.frenzyWas.get(u.id) ?? 0;
      this.frenzyWas.set(u.id, stage);
      const top = world.content.units[u.kind]?.attack.frenzy?.max;
      if (top === undefined || stage < top || was >= top) continue;
      const squad = u.soldier.squad;
      if (state.tick - (this.frenzyAt.get(squad) ?? -1e9) < FRENZY_EVERY_SEC * TICKS_PER_SECOND) continue;
      const before = out.length;
      at(`${u.kind}.frenzy`, u, { vary: true });
      if (out.length > before) this.frenzyAt.set(squad, state.tick);
    }
    for (const id of this.frenzyWas.keys()) if (!seen.has(id)) this.frenzyWas.delete(id);
    // The gold of a morning comes from every building at once: it rings once.
    if (coin) everywhere('coin', 'ui');
    return out;
  }

  /**
   * The tar towers, listened to every step shown: they make no events of their own, so what they throw
   * is read from the battle as the picture reads it (`tarThrowsIn`). The throw is heard at the tower,
   * the burst where the glob comes down a moment later; and `bed` says how loud the tar at work is now
   * and on which side — the loudest tower with someone in its tar, one voice for all of them.
   */
  tar(state: GameState, world: World, ear: Ear): { cues: Cue[]; bed: { level: number; pan: number } } {
    const cues: Cue[] = [];
    const bed = { level: 0, pan: 0 };
    if (state.tick < this.tarTick || state.day !== this.tarDay) {
      this.tarLandings = [];
      this.tarTick = state.tick;
      this.tarDay = state.day;
    }
    if (state.phase !== 'night') {
      this.tarLandings = [];
      this.tarTick = state.tick;
      this.alight.clear();
      return { cues, bed };
    }
    const towers = tarTowers(state, world, activeMods(state, world));
    const at = (key: string, x: number, y: number): void => {
      const s = ear.toScreen(x, y);
      const h = heard(s.x, s.y, ear.width, ear.height);
      if (h) cues.push({ key, pan: h.pan, gain: h.gain, vary: true });
    };
    if (state.tick > this.tarTick) {
      for (const th of tarThrowsIn(towers, this.tarTick + 1, state.tick)) {
        at(TAR_THROW, th.from.x, th.from.y - th.from.up);
        this.tarLandings.push({ tick: th.tick + FLIGHT_TICKS, x: th.to.x, y: th.to.y });
      }
      const still: typeof this.tarLandings = [];
      for (const l of this.tarLandings) {
        if (l.tick > state.tick) still.push(l);
        // One that came down long ago — the night was run forward unseen — is not heard now.
        else if (state.tick - l.tick <= FLIGHT_TICKS) at(TAR_SPLASH, l.x, l.y);
      }
      this.tarLandings = still;
      this.tarTick = state.tick;
    }
    // The tarred catching fire from a stone: heard where the first of them stands, once for the lot.
    const lit = igniters(state, world);
    const now = lit.size > 0 ? tarred(state, towers, lit).ignited : NOBODY;
    if (state.tick < this.igniteAt) this.igniteAt = -1e9;
    if (now.size > 0 && state.tick - this.igniteAt >= IGNITE_EVERY_SEC * TICKS_PER_SECOND) {
      const first = state.units.find((u) => now.has(u.id) && !this.alight.has(u.id));
      if (first) {
        const before = cues.length;
        at(IGNITE, first.x, first.y);
        if (cues.length > before) this.igniteAt = state.tick;
      }
    }
    this.alight = now as Set<number>;
    for (const t of towers) {
      if (t.tarred.length === 0) continue;
      const s = ear.toScreen(t.x, t.y - t.top);
      const h = heard(s.x, s.y, ear.width, ear.height);
      if (h && h.gain > bed.level) {
        bed.level = h.gain;
        bed.pan = h.pan * 0.5;
      }
    }
    return { cues, bed };
  }

  reset(): void {
    this.tarTick = -1;
    this.tarLandings = [];
    this.alight = new Set();
    this.igniteAt = -1e9;
    this.shots.clear();
    this.healAt = -1e9;
    this.bleatAt = -1e9;
    this.swarmAt = -1e9;
    this.frenzyWas.clear();
    this.frenzyAt.clear();
  }
}
