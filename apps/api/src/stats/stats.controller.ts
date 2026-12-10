import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { statsQuerySchema, type StatsQuery, type StatsResponse } from '@netstock/shared';
import { Roles } from '../auth/decorators.js';
import { ApiZodQuery, zod } from '../common/zod.js';
import { StatsService } from './stats.service.js';

@ApiTags('stats')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  /** Everything the dashboard shows, for a date range and (optionally) one branch. */
  @Get()
  @ApiZodQuery(statsQuerySchema)
  get(@Query(zod(statsQuerySchema)) query: StatsQuery): Promise<StatsResponse> {
    return this.stats.get(query);
  }
}
