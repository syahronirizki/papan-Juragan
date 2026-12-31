import { defineConfig } from 'vitest/config';

// Some tests play whole matches, and a busy computer may take longer than the usual 5 seconds.
export default defineConfig({ test: { include: ['test/*.test.ts'], testTimeout: 30_000 } });
