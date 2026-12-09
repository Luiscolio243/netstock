import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createBranchSchema,
  updateBranchSchema,
  type BranchDto,
  type CreateBranchInput,
  type UpdateBranchInput,
} from '@netstock/shared';
import { Roles } from '../auth/decorators.js';
import { ApiZodBody, zod } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';

const select = { id: true, name: true, code: true, active: true } as const;

/** Branches are simple enough that a dedicated service would only forward calls to Prisma. */
@ApiTags('branches')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  findAll(): Promise<BranchDto[]> {
    return this.prisma.branch.findMany({ select, orderBy: { name: 'asc' } });
  }

  @Roles('ADMIN')
  @Post()
  @ApiZodBody(createBranchSchema)
  create(@Body(zod(createBranchSchema)) body: CreateBranchInput): Promise<BranchDto> {
    return this.prisma.branch.create({ data: body, select });
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ApiZodBody(updateBranchSchema)
  update(
    @Param('id') id: string,
    @Body(zod(updateBranchSchema)) body: UpdateBranchInput,
  ): Promise<BranchDto> {
    return this.prisma.branch.update({ where: { id }, data: body, select });
  }
}
