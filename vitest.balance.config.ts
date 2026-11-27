import { defineConfig } from 'vitest/config';

/**
 * The balance run is not a test of the code: it plays the game and writes a report. `RUN=anchor` (or
 * `RUN=full,goals`) plays only the runs named; without it the report and the watch are played. The
 * files are played one after another, so that a run has the cores to itself.
 */
const RUN = (process.env.RUN ?? 'full,goals').split(',').map((name) => name.trim()).filter(Boolean);

export default defineConfig({
  test: {
    include: RUN.map((name) => `balance/${name}.run.ts`),
    fileParallelism: false,
  },
});
