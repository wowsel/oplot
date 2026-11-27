/**
 * The key that shows the whole land. Held, it is a look: the camera goes out while the key is down
 * and comes back when it is let go. Tapped, it is a switch: the camera stays out until the key is
 * tapped again.
 */

/** A press shorter than this is a tap. */
export const PEEK_TAP_MS = 250;

export type PeekAction = 'out' | 'back' | null;

export class Peek {
  /** When the key went down, and whether that press took the camera out. */
  private downAt: number | null = null;
  private tookOut = false;

  /** The key went down. `out` says whether the whole land is already shown. */
  down(nowMs: number, out: boolean): PeekAction {
    this.downAt = nowMs;
    this.tookOut = !out;
    return out ? 'back' : 'out';
  }

  /** The key was let go: a look ends, a tap stays where it put the camera. */
  up(nowMs: number): PeekAction {
    const { downAt, tookOut } = this;
    this.downAt = null;
    this.tookOut = false;
    if (downAt === null || !tookOut) return null;
    return nowMs - downAt >= PEEK_TAP_MS ? 'back' : null;
  }

  /** The window lost the keyboard, or the night began: a key held is no longer counted. */
  reset(): void {
    this.downAt = null;
    this.tookOut = false;
  }
}
