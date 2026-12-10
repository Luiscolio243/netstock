import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import type { VisionProviderName } from '@netstock/shared';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ENV, type Env } from '../config/env.js';
import { GeminiProvider } from './providers/gemini.provider.js';
import { createGroqProvider, createOpenRouterProvider } from './providers/openai-compatible.provider.js';
import type { VisionProvider } from './providers/vision-provider.js';
import { VisionLogService } from './vision-log.service.js';
import { VisionRateLimitGuard } from './vision-rate-limit.guard.js';
import { VisionController } from './vision.controller.js';
import { VISION_CHAIN, VisionService, type VisionChain } from './vision.service.js';

function createProvider(name: VisionProviderName, env: Env): VisionProvider {
  switch (name) {
    case 'gemini':
      return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
    case 'groq':
      return createGroqProvider(env.GROQ_API_KEY, env.GROQ_MODEL);
    case 'openrouter':
      return createOpenRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL);
  }
}

@Module({
  imports: [
    CatalogModule,
    // Hard cap of 5 MB per label photo (the web app compresses to ~300 KB before sending).
    MulterModule.register({ limits: { fileSize: 5 * 1024 * 1024, files: 1 } }),
  ],
  controllers: [VisionController],
  providers: [
    VisionService,
    VisionLogService,
    VisionRateLimitGuard,
    // Own counter storage, separate from the global IP-based throttler.
    { provide: ThrottlerStorage, useClass: ThrottlerStorageService },
    {
      provide: VISION_CHAIN,
      inject: [ENV],
      useFactory: (env: Env): VisionChain => ({
        primary: createProvider(env.VISION_PROVIDER, env),
        fallback:
          env.VISION_FALLBACK_PROVIDER === 'none' ? null : createProvider(env.VISION_FALLBACK_PROVIDER, env),
        timeoutMs: env.VISION_TIMEOUT_MS,
      }),
    },
  ],
})
export class VisionModule {}
