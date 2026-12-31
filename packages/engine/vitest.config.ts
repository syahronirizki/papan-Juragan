import { defineConfig } from 'vitest/config';

/** matches.test.ts plays 10,000 matches, so five workers each take a part. */
const PARTS = [0, 1, 2, 3, 4];

/** Tests that play many matches only count, so a busy computer may take longer than the usual 5 seconds. */
const testTimeout = 30_000;

export default defineConfig({
  test: {
    coverage: { include: ['src/**'], thresholds: { branches: 95 } },
    projects: [
      { test: { name: 'rules', testTimeout, include: ['test/*.test.ts'], exclude: ['test/matches.test.ts'] } },
      ...PARTS.map((part) => ({
        test: { name: `matches ${part + 1} of ${PARTS.length}`, include: ['test/matches.test.ts'], provide: { part } },
      })),
    ],
  },
});
