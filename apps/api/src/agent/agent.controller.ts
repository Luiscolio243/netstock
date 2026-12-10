import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import {
  agentDeviceReportSchema,
  createAgentKeySchema,
  type AgentDeviceReport,
  type AgentKeyDto,
  type AgentReportResponse,
  type CreateAgentKeyData,
  type CreatedAgentKeyDto,
} from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public, Roles } from '../auth/decorators.js';
import { ApiZodBody, zod } from '../common/zod.js';
import { AgentKeyGuard, CurrentAgent, type AgentPrincipal } from './agent-key.guard.js';
import { AgentKeysService } from './agent-keys.service.js';
import { AgentService } from './agent.service.js';

/** Endpoints called by the MikroTik agent with X-Agent-Key (no user session). */
@ApiTags('agent')
@ApiSecurity('agent-key')
@Public()
@UseGuards(AgentKeyGuard)
@Controller('agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  /** Creates the device, or updates it and adds a history entry if the serial (or its MAC) is known. */
  @Post('devices')
  @HttpCode(200)
  @ApiZodBody(agentDeviceReportSchema)
  report(
    @Body(zod(agentDeviceReportSchema)) body: AgentDeviceReport,
    @CurrentAgent() agent: AgentPrincipal,
  ): Promise<AgentReportResponse> {
    return this.agent.report(body, agent);
  }

  /** Lets the agent check its key and the API at startup. */
  @Get('ping')
  ping(@CurrentAgent() agent: AgentPrincipal): { ok: true; agent: string } {
    return { ok: true, agent: agent.name };
  }
}

/** Admin management of agent API keys. */
@ApiTags('agent-keys')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('agent-keys')
export class AgentKeysController {
  constructor(private readonly keys: AgentKeysService) {}

  @Get()
  findAll(): Promise<AgentKeyDto[]> {
    return this.keys.findAll();
  }

  @Post()
  @ApiZodBody(createAgentKeySchema)
  create(
    @Body(zod(createAgentKeySchema)) body: CreateAgentKeyData,
    @CurrentUser() user: AuthUser,
  ): Promise<CreatedAgentKeyDto> {
    return this.keys.create(body, user.id);
  }

  @Delete(':id')
  revoke(@Param('id') id: string): Promise<AgentKeyDto> {
    return this.keys.revoke(id);
  }
}
