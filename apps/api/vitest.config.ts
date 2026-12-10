import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Wiring and generated code: covered by the e2e suite, not by unit tests.
      exclude: [
        'src/generated/**',
        'src/main.ts',
        'src/**/*.module.ts',
        'src/**/*.spec.ts',
        'src/test-utils.ts',
      ],
      reporter: ['text-summary', 'text', 'lcov'],
    },
  },
});
