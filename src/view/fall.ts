/**
 * How a struck figure is thrown back, and how a killed one falls: the shapes of the two movements,
 * as numbers of time. The scene turns them into points and angles.
 */

/** How far over a fallen figure lies, in radians: nearly flat. */
export const FALL_TURN = 1.42;

/**
 * The throw of a blow at `t` of its time (0…1): out at once, back more slowly. 1 at the furthest, 0
 * before and after.
 */
export function recoilAt(t: number): number {
  if (!(t >= 0) || t >= 1) return 0;
  const out = 0.25;
  return t < out ? t / out : 1 - ((t - out) / (1 - out)) ** 2;
}

/**
 * A fall at `t` of its time: how far the figure has turned over (0 upright, 1 down) and how far it
 * has sunk (0…1). It goes over faster and faster, comes down a little past flat and settles back.
 * After its time it lies: turn 1, drop 1.
 */
export function fallPose(t: number): { turn: number; drop: number } {
  if (!(t > 0)) return { turn: 0, drop: 0 };
  if (t >= 1) return { turn: 1, drop: 1 };
  const down = 0.72;
  if (t < down) {
    const k = (t / down) ** 2;
    return { turn: k * 1.08, drop: k };
  }
  // Past flat, and back to rest.
  const k = (t - down) / (1 - down);
  return { turn: 1 + 0.08 * (1 - k) * (1 - k), drop: 1 };
}
