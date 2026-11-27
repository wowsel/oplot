/**
 * The clock the scene moves by: the page's own, unless the browser check holds it — to look at a
 * blow a tenth of a second at a time, however slowly the pictures are taken.
 */
let held: number | null = null;

/** The scene's time now, in milliseconds. */
export const viewNow = (): number => held ?? performance.now();

/** Holds the scene's clock at `ms`; null lets it run again. */
export function holdViewClock(ms: number | null): void {
  held = ms;
}
