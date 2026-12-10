import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { ENV, type Env } from '../config/env.js';
import { DevicesExportService } from './devices-export.js';
import { DevicesController } from './devices.controller.js';
import { DevicesService } from './devices.service.js';

@Module({
  imports: [
    // Memory storage: the file is validated before anything touches the disk.
    MulterModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({ limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } }),
    }),
  ],
  controllers: [DevicesController],
  providers: [DevicesService, DevicesExportService],
  exports: [DevicesService],
})
export class DevicesModule {}
