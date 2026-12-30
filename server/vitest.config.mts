import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/support/globalSetup.ts'],
    setupFiles: ['test/support/quietLogs.ts'],
    testTimeout: 15_000,
    coverage: {
      include: ['src/**/*.ts'],
      thresholds: { lines: 80, branches: 75 },
    },
  },
});
