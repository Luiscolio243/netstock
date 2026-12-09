import { Global, Module } from '@nestjs/common';
import { LocalDiskStorage, StorageService } from './storage.service.js';

@Global()
@Module({
  providers: [{ provide: StorageService, useClass: LocalDiskStorage }],
  exports: [StorageService],
})
export class StorageModule {}
