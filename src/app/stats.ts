/**
 * What a battle is summed up by, besides its score: enemies slain, gold gained, buildings raised
 * and improved, the falls of the king, and the night the castle came closest to falling. Counted
 * by the app from the events, and from the state for the castle; kept with the saved battle, so
 * that a reload by day loses nothing and counts nothing twice.
 */
import { CASTLE_SPOT, maxHp, type GameEvent, type GameState, type World } from '../sim';

export interface BattleStats {
  version: 1;
  slain: number;
  gold: number;
  built: number;
  upgraded: number;
  kingFalls: number;
  /** The night the castle had least left, as a share of its full health. */
  hardest: { night: number; castleLeft: number } | null;
  /** What each night's score was made of, by night (the first is night 1); null for a night that was not seen to its end. */
  nights?: (NightParts | null)[];
  /** The player has been told that purchases for income no longer pay back: said once in a battle. */
  economyWarned?: boolean;
  /** This battle began with the lessons of the first battle: kept with it, so that a reload knows. */
  lessons?: boolean;
  /** Its lessons were told to the end or skipped: a reload does not begin them again. */
  lessonsOver?: boolean;
}

/** The parts of a night's score: what was held, and what the king's falls and the buildings lost took off it. */
export interface NightParts {
  score: number;
  held: number;
  kingFalls: number;
  fallPenalty: number;
  buildingsLost: number;
  buildingPenalty: number;
}

export const emptyStats = (): BattleStats => ({ version: 1, slain: 0, gold: 0, built: 0, upgraded: 0, kingFalls: 0, hardest: null });

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** Statistics as they were stored: what makes sense is kept, the rest is zero. */
export function readStats(raw: unknown): BattleStats {
  const out = emptyStats();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  out.slain = count(r.slain);
  out.gold = count(r.gold);
  out.built = count(r.built);
  out.upgraded = count(r.upgraded);
  out.kingFalls = count(r.kingFalls);
  const h = r.hardest as Record<string, unknown> | null | undefined;
  if (h && typeof h === 'object' && count(h.night) >= 1 && typeof h.castleLeft === 'number' && h.castleLeft >= 0 && h.castleLeft <= 1) {
    out.hardest = { night: count(h.night), castleLeft: h.castleLeft };
  }
  if (r.economyWarned === true) out.economyWarned = true;
  if (r.lessons === true) out.lessons = true;
  if (r.lessonsOver === true) out.lessonsOver = true;
  if (Array.isArray(r.nights)) {
    out.nights = r.nights.slice(0, 100).map((n: unknown) => {
      if (typeof n !== 'object' || n === null) return null;
      const p = n as Record<string, unknown>;
      return {
        score: count(p.score), held: count(p.held), kingFalls: count(p.kingFalls), fallPenalty: count(p.fallPenalty),
        buildingsLost: count(p.buildingsLost), buildingPenalty: count(p.buildingPenalty),
      };
    });
  }
  return out;
}

export class StatsCounter {
  readonly stats: BattleStats;
  /** The least the castle has had tonight, as a share; null by day. */
  private tonight: { night: number; left: number } | null = null;
  /** The night being fought, or the last one fought: how many came through each gate, and what was the first to fall. Not kept with a save: a night is never saved. */
  lastNight: { night: number; byGate: Record<string, number>; firstLost: string | null } | null = null;

  constructor(from?: BattleStats) {
    this.stats = from ? structuredClone(from) : emptyStats();
  }

  onEvents(events: readonly GameEvent[], world: World): void {
    const s = this.stats;
    for (const e of events) {
      switch (e.type) {
        case 'unitDied':
          if (world.content.units[e.kind]?.side === 'enemy') s.slain += 1;
          break;
        case 'income':
          // What a perk takes in the morning is not gold earned.
          if (e.amount > 0) s.gold += e.amount;
          break;
        case 'built':
          s.built += 1;
          break;
        case 'upgraded':
          s.upgraded += 1;
          break;
        case 'kingFell':
          s.kingFalls += 1;
          break;
        case 'nightStarted':
          this.lastNight = { night: e.day, byGate: {}, firstLost: null };
          break;
        case 'unitSpawned':
          if (this.lastNight) this.lastNight.byGate[e.gateId] = (this.lastNight.byGate[e.gateId] ?? 0) + 1;
          break;
        case 'buildingDestroyed':
          if (this.lastNight && this.lastNight.firstLost === null && e.spotId !== CASTLE_SPOT) this.lastNight.firstLost = e.spotId;
          break;
        case 'nightEnded': {
          const nights = s.nights ?? (s.nights = []);
          while (nights.length < e.day - 1) nights.push(null);
          // Fields a build of the rules without penalties does not send read as nothing taken off.
          nights[e.day - 1] = {
            score: e.score, held: e.held ?? e.score, kingFalls: e.kingFalls ?? 0, fallPenalty: e.fallPenalty ?? 0,
            buildingsLost: e.buildingsLost ?? 0, buildingPenalty: e.buildingPenalty ?? 0,
          };
          this.closeNight();
          break;
        }
        case 'battleEnded':
          this.closeNight();
          break;
        default:
          break;
      }
    }
  }

  /** After every step: how much the castle has left. */
  onStep(state: GameState, world: World): void {
    if (state.phase !== 'night' && state.phase !== 'lost') return;
    const castle = state.buildings[CASTLE_SPOT];
    if (!castle) return;
    const left = Math.max(0, Math.min(1, castle.hp / maxHp(state, world, castle)));
    if (!this.tonight || this.tonight.night !== state.day) this.tonight = { night: state.day, left };
    else this.tonight.left = Math.min(this.tonight.left, left);
  }

  private closeNight(): void {
    const t = this.tonight;
    this.tonight = null;
    if (!t) return;
    const left = Math.round(t.left * 1000) / 1000;
    if (!this.stats.hardest || left < this.stats.hardest.castleLeft) this.stats.hardest = { night: t.night, castleLeft: left };
  }
}
