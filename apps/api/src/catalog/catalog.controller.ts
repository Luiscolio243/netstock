import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  createBrandSchema,
  createModelSchema,
  updateBrandSchema,
  updateModelSchema,
  type BrandDto,
  type CreateBrandInput,
  type CreateModelInput,
  type DeviceModelDto,
  type UpdateBrandInput,
  type UpdateModelInput,
} from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { ApiZodBody, zod } from '../common/zod.js';
import { CatalogService } from './catalog.service.js';

@ApiTags('catalog')
@ApiBearerAuth()
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /** Active brands with their active models. Admins may request inactive ones to manage them. */
  @Get('brands')
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  findBrands(
    @Query('includeInactive') includeInactive: string | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<BrandDto[]> {
    return this.catalog.findBrands(includeInactive === 'true' && user.role === 'ADMIN');
  }

  @Roles('ADMIN')
  @Post('brands')
  @ApiZodBody(createBrandSchema)
  createBrand(@Body(zod(createBrandSchema)) body: CreateBrandInput): Promise<BrandDto> {
    return this.catalog.createBrand(body);
  }

  @Roles('ADMIN')
  @Patch('brands/:id')
  @ApiZodBody(updateBrandSchema)
  updateBrand(
    @Param('id') id: string,
    @Body(zod(updateBrandSchema)) body: UpdateBrandInput,
  ): Promise<BrandDto> {
    return this.catalog.updateBrand(id, body);
  }

  @Roles('ADMIN')
  @Delete('brands/:id')
  @HttpCode(204)
  removeBrand(@Param('id') id: string): Promise<void> {
    return this.catalog.removeBrand(id);
  }

  @Roles('ADMIN')
  @Post('models')
  @ApiZodBody(createModelSchema)
  createModel(@Body(zod(createModelSchema)) body: CreateModelInput): Promise<DeviceModelDto> {
    return this.catalog.createModel(body);
  }

  @Roles('ADMIN')
  @Patch('models/:id')
  @ApiZodBody(updateModelSchema)
  updateModel(
    @Param('id') id: string,
    @Body(zod(updateModelSchema)) body: UpdateModelInput,
  ): Promise<DeviceModelDto> {
    return this.catalog.updateModel(id, body);
  }

  @Roles('ADMIN')
  @Delete('models/:id')
  @HttpCode(204)
  removeModel(@Param('id') id: string): Promise<void> {
    return this.catalog.removeModel(id);
  }
}
