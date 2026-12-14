import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createBranchSchema,
  updateBranchSchema,
  type BranchDto,
  type CreateBranchInput,
  type UpdateBranchInput,
} from '@netstock/shared';
import { Roles } from '../auth/decorators.js';
import { assertUnused } from '../common/in-use.js';
import { ApiZodBody, zod } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';

const select = { id: true, name: true, code: true, active: true } as const;
const withUsage = {
  ...select,
  _count: { select: { devices: true, users: true, agentKeys: true } },
} as const;

type BranchWithCount = Omit<BranchDto, 'usage'> & {
  _count: { devices: number; users: number; agentKeys: number };
};

const toBranchDto = ({ _count, ...branch }: BranchWithCount): BranchDto => ({ ...branch, usage: _count });

/** Branches are simple enough that a dedicated service would only forward calls to Prisma. */
@ApiTags('branches')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async findAll(): Promise<BranchDto[]> {
    const branches = await this.prisma.branch.findMany({ select: withUsage, orderBy: { name: 'asc' } });
    return branches.map(toBranchDto);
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

  /** Only a branch created by mistake: with devices, users or agent keys it is deactivated instead. */
  @Roles('ADMIN')
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    const branch = await this.prisma.branch.findUnique({ where: { id }, select: withUsage });
    if (!branch) throw new NotFoundException('Sucursal no encontrada');
    assertUnused(toBranchDto(branch).usage!, 'La sucursal', 'desactívala en lugar de borrarla');
    await this.prisma.branch.delete({ where: { id } });
  }
}
