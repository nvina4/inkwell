import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    hookTimeout: 180_000, // starting Docker containers can take a while the first time
    testTimeout: 30_000,
  },
});
