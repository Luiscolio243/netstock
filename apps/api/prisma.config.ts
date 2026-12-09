import { existsSync } from 'node:fs';
import { defineConfig, env } from 'prisma/config';

// Prisma CLI does not read .env on its own: load the monorepo root .env when present (local dev).
// In Docker the variables come from docker-compose and no file exists.
for (const file of ['.env', '../../.env']) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
