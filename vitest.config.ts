import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // (some rules are played out over whole game years; GitHub's machines take twice as long as a PC)
    testTimeout: 30000,
  },
});
