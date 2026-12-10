import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { ENV, type Env } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const env = app.get<Env>(ENV);
  configureApp(app, env);

  const swagger = new DocumentBuilder()
    .setTitle('NetStock API')
    .setDescription('Inventario de equipos de red (ONUs y MikroTik) para taller de recuperación')
    .setVersion('0.1.0')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Agent-Key' }, 'agent-key')
    .build();
  if (env.SWAGGER_ENABLED) {
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, swagger));
  }

  await app.listen(env.API_PORT, '0.0.0.0');
  Logger.log(`API ready on http://localhost:${env.API_PORT}/api (docs: /api/docs)`, 'Bootstrap');
}

await bootstrap();
