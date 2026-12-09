import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

/** Shared by main.ts and the e2e tests so both run the exact same HTTP pipeline. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  // Behind nginx (and optionally a Cloudflare tunnel): trust private-network proxies
  // so req.secure / req.ip reflect the real client.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(helmet());
  app.use(cookieParser());
  app.enableShutdownHooks();
}
