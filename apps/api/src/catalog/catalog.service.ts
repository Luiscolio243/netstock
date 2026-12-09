import { ConflictException, Injectable } from '@nestjs/common';
import type {
  BrandDto,
  CreateBrandInput,
  CreateModelInput,
  DeviceModelDto,
  UpdateBrandInput,
  UpdateModelInput,
} from '@netstock/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const modelSelect = { id: true, brandId: true, name: true, type: true, aliases: true, active: true } as const;
const brandSelect = { id: true, name: true, serialPattern: true, active: true } as const;

/**
 * Brand and model catalog. Brands/models are deactivated instead of deleted so that
 * devices already registered keep their history intact.
 */
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async findBrands(includeInactive: boolean): Promise<BrandDto[]> {
    const where = includeInactive ? {} : { active: true };
    return this.prisma.brand.findMany({
      where,
      select: { ...brandSelect, models: { where, select: modelSelect, orderBy: { name: 'asc' } } },
      orderBy: { name: 'asc' },
    });
  }

  async createBrand(input: CreateBrandInput): Promise<BrandDto> {
    await this.assertBrandNameFree(input.name);
    const brand = await this.prisma.brand.create({ data: input, select: brandSelect });
    return { ...brand, models: [] };
  }

  async updateBrand(id: string, input: UpdateBrandInput): Promise<BrandDto> {
    if (input.name) await this.assertBrandNameFree(input.name, id);
    return this.prisma.brand.update({
      where: { id },
      data: input,
      select: { ...brandSelect, models: { select: modelSelect, orderBy: { name: 'asc' } } },
    });
  }

  async createModel(input: CreateModelInput): Promise<DeviceModelDto> {
    await this.assertModelNameFree(input.brandId, input.name);
    return this.prisma.deviceModel.create({ data: input, select: modelSelect });
  }

  async updateModel(id: string, input: UpdateModelInput): Promise<DeviceModelDto> {
    if (input.name) {
      const current = await this.prisma.deviceModel.findUniqueOrThrow({ where: { id } });
      await this.assertModelNameFree(current.brandId, input.name, id);
    }
    return this.prisma.deviceModel.update({ where: { id }, data: input, select: modelSelect });
  }

  private async assertBrandNameFree(name: string, exceptId?: string) {
    const existing = await this.prisma.brand.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, id: exceptId ? { not: exceptId } : undefined },
    });
    if (existing) throw new ConflictException(`La marca "${existing.name}" ya existe`);
  }

  private async assertModelNameFree(brandId: string, name: string, exceptId?: string) {
    const existing = await this.prisma.deviceModel.findFirst({
      where: {
        brandId,
        name: { equals: name, mode: 'insensitive' },
        id: exceptId ? { not: exceptId } : undefined,
      },
    });
    if (existing) throw new ConflictException(`El modelo "${existing.name}" ya existe en esa marca`);
  }
}
