import { defineConfig } from 'vitest/config';

/** A measurement, not a test: `npx vitest run --config measure/vitest.config.ts`. */
export default defineConfig({ test: { include: ['measure/*.run.ts'], fileParallelism: false, testTimeout: 600_000 } });
