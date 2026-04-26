import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'core/**/*.test.ts', 'agents/**/*.test.ts', 'coordination/**/*.test.ts', 'infrastructure/**/*.test.ts', 'api/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      include: ['core/**/*.ts', 'agents/**/*.ts', 'coordination/**/*.ts', 'infrastructure/**/*.ts', 'api/**/*.ts', 'src/**/*.ts'],
      exclude: ['**/*.test.ts', 'src/index.ts'],
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80,
      },
    },
    testTimeout: 15000,
    hookTimeout: 15000,
  },
  resolve: {
    alias: {
      '@ai/core': resolve(__dirname, 'core'),
      '@ai/agents': resolve(__dirname, 'agents'),
      '@ai/coordination': resolve(__dirname, 'coordination'),
      '@ai/infrastructure': resolve(__dirname, 'infrastructure'),
      '@ai/api': resolve(__dirname, 'api'),
      '@ai': resolve(__dirname, 'src'),
    },
  },
});
