import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { VISION_PROVIDERS } from '@netstock/shared';
import { z } from 'zod';

/**
 * Environment configuration, validated once at startup.
 * The API refuses to boot with a missing or malformed variable instead of failing later at runtime.
 */
/** Empty values in .env ("KEY=") count as not set. */
const optionalSecret = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  UPLOADS_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(20).default(5),
  /**
   * Which reverse proxies to trust for req.ip / req.secure (Express "trust proxy").
   * Default: private-network proxies (nginx in Docker, a local tunnel). On a PaaS use the number of
   * proxy hops in front of the API, e.g. 2 for Vercel rewrite -> Render. Never "true": any client could
   * then fake X-Forwarded-For and dodge the rate limits.
   */
  // An empty value (TRUST_PROXY= in .env) means "use the default", not "trust nothing".
  TRUST_PROXY: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .trim()
      .default('loopback, linklocal, uniquelocal')
      .transform((v) => (/^\d+$/.test(v) ? Number(v) : v))
      .refine((v) => v !== 'true', 'TRUST_PROXY=true is unsafe; use a hop count or an address list'),
  ),
  /** Comma-separated origins allowed to call the API from another site. Empty = same origin only. */
  CORS_ORIGINS: z
    .string()
    .trim()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url('CORS_ORIGINS must be full origins, e.g. https://netstock.vercel.app'))),
  /** Interactive API docs at /api/docs. */
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Loads the demo dataset (fake devices + read-only demo user) on start-up. Never on real data. */
  DEMO_SEED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Wall-clock zone for dashboard days/weeks and Excel dates. Los Mochis = America/Mazatlan (UTC-7). */
  APP_TIME_ZONE: z
    .string()
    .trim()
    .default('America/Mazatlan')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'APP_TIME_ZONE must be an IANA time zone, e.g. America/Mazatlan'),

  // AI vision fallback (phase 2). Keys are optional: without them the feature is just disabled.
  VISION_PROVIDER: z.enum(VISION_PROVIDERS).default('gemini'),
  VISION_FALLBACK_PROVIDER: z.enum([...VISION_PROVIDERS, 'none']).default('groq'),
  VISION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(20_000),
  VISION_RATE_PER_MINUTE: z.coerce.number().int().positive().default(5),
  VISION_RATE_PER_DAY: z.coerce.number().int().positive().default(60),
  GEMINI_API_KEY: optionalSecret,
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  GROQ_API_KEY: optionalSecret,
  GROQ_MODEL: z.string().trim().min(1).default('qwen/qwen3.8-27b'),
  OPENROUTER_API_KEY: optionalSecret,
  OPENROUTER_MODEL: z.string().trim().min(1).default('openrouter/free'),
});

export type Env = z.infer<typeof envSchema>;

/** Loads the monorepo root .env (if present) without overriding variables already set, e.g. by Docker. */
export function loadEnvFile(): void {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Hosts like Render inject PORT; an explicit API_PORT still wins.
  const result = envSchema.safeParse({ ...source, API_PORT: source.API_PORT ?? source.PORT });
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}

/** Injection token for the validated Env object. */
export const ENV = Symbol('ENV');
