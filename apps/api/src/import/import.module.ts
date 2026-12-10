import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { ENV, type Env } from '../config/env.js';
import { ImportController } from './import.controller.js';
import { ImportService } from './import.service.js';

@Module({
  imports: [
    // Memory storage: the file is checked (ZIP signature, size) and parsed without touching the disk.
    MulterModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({ limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } }),
    }),
  ],
  controllers: [ImportController],
  providers: [ImportService],
})
export class ImportModule {}
