/** The simulation advances in fixed steps, by day and by night. */
export const TICKS_PER_SECOND = 30;

export const ticks = (seconds: number): number => Math.round(seconds * TICKS_PER_SECOND);
