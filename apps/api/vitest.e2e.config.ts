import { tmpdir } from 'node:os';
import { join } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/database-url.js';

/**
 * End-to-end tests: the real Nest app (guards, pipes, filters) against a real PostgreSQL.
 * SWC emits the decorator metadata Nest needs for dependency injection.
 */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      JWT_ACCESS_SECRET: 'e2e-only-secret-'.repeat(4),
      UPLOADS_DIR: join(tmpdir(), 'netstock-e2e-uploads'),
      SWAGGER_ENABLED: 'false',
      // No AI provider in tests: the endpoint answers 503 VISION_DISABLED instead of calling the internet.
      GEMINI_API_KEY: '',
      GROQ_API_KEY: '',
      OPENROUTER_API_KEY: '',
    },
  },
});
