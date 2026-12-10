import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Database for the e2e tests. TEST_DATABASE_URL wins (CI); otherwise the dev DATABASE_URL from the
 * root .env with the database renamed to "netstock_test", so the tests never touch real data.
 */
export function testDatabaseUrl(): string {
  if (!process.env.TEST_DATABASE_URL) {
    const envFile = resolve(import.meta.dirname, '../../../.env');
    if (existsSync(envFile) && !process.env.DATABASE_URL) process.loadEnvFile(envFile);
  }
  const raw = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!raw) throw new Error('Set TEST_DATABASE_URL (or DATABASE_URL in .env) to run the e2e tests');
  const url = new URL(raw);
  if (!process.env.TEST_DATABASE_URL) url.pathname = '/netstock_test';
  if (!url.pathname.includes('test')) {
    throw new Error(
      `Refusing to run e2e tests against "${url.pathname}": the database name must contain "test"`,
    );
  }
  return url.toString();
}
