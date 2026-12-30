import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    coverage: {
      include: ['src/**/*.ts'],
      thresholds: { lines: 80, branches: 75 },
    },
  },
});
