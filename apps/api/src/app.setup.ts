import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './config/env.js';

/** Shared by main.ts and the e2e tests so both run the exact same HTTP pipeline. */
export function configureApp(
  app: NestExpressApplication,
  env: Pick<Env, 'TRUST_PROXY' | 'CORS_ORIGINS'>,
): void {
  app.setGlobalPrefix('api');
  // Only the proxies we know about (nginx, a tunnel, the PaaS router) may set the client IP and scheme,
  // so req.secure / req.ip (rate limits, secure cookies) reflect the real client.
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  // The PWA calls the API through a same-origin proxy (nginx, Vite, Vercel rewrite), so CORS stays off
  // unless an origin is explicitly listed.
  if (env.CORS_ORIGINS.length) {
    app.enableCors({ origin: env.CORS_ORIGINS, credentials: true, maxAge: 600 });
  }
  app.use(cookieParser());
  app.enableShutdownHooks();
}
