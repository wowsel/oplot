/**
 * The breath a blow of the king's takes when it lands: for a few hundredths of a second the battle
 * is drawn standing still. Nothing of the battle is lost — its steps are only made a moment later.
 * Never when the night is hurried, the developer speeds the battle up, or it is played without
 * drawing: there the pause would be a stutter, not weight.
 */
import type { GameEvent } from '../sim';

/** How long the battle stands still, and how soon it may again. */
export const HIT_STOP_MS = 50;
export const HIT_STOP_EVERY_MS = 250;

/** Whether the king struck someone among these events. */
export function kingLanded(events: readonly GameEvent[], kingId: number): boolean {
  for (const e of events) if (e.type === 'unitStruck' && e.unitId === kingId && e.targetIds.length > 0) return true;
  return false;
}

export class HitStop {
  private until = -Infinity;
  private last = -Infinity;

  /** A blow of the king's landed at `nowMs`. `allowed` is false where the battle must not stand still. */
  hit(nowMs: number, allowed: boolean): void {
    if (!allowed || nowMs - this.last < HIT_STOP_EVERY_MS) return;
    this.last = nowMs;
    this.until = nowMs + HIT_STOP_MS;
  }

  /** Whether the battle stands still at `nowMs`. */
  holds(nowMs: number): boolean {
    return nowMs < this.until;
  }

  reset(): void {
    this.until = -Infinity;
    this.last = -Infinity;
  }
}
