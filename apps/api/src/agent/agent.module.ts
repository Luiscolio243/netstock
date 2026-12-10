import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module.js';
import { AgentKeyGuard } from './agent-key.guard.js';
import { AgentKeysService } from './agent-keys.service.js';
import { AgentController, AgentKeysController } from './agent.controller.js';
import { AgentService } from './agent.service.js';

@Module({
  imports: [DevicesModule],
  controllers: [AgentController, AgentKeysController],
  providers: [AgentService, AgentKeysService, AgentKeyGuard],
})
export class AgentModule {}
