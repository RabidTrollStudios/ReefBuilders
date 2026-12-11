import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5172, strictPort: true },
  preview: { port: 5171, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
});
