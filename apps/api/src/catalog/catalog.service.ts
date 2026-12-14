import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BrandDto,
  CreateBrandInput,
  CreateModelInput,
  DeviceModelDto,
  UpdateBrandInput,
  UpdateModelInput,
} from '@netstock/shared';
import { assertUnused } from '../common/in-use.js';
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

  /** includeInactive is the admin's view: it also says how many devices use each brand and model. */
  async findBrands(includeInactive: boolean): Promise<BrandDto[]> {
    if (!includeInactive) {
      const where = { active: true };
      return this.prisma.brand.findMany({
        where,
        select: { ...brandSelect, models: { where, select: modelSelect, orderBy: { name: 'asc' } } },
        orderBy: { name: 'asc' },
      });
    }
    const brands = await this.prisma.brand.findMany({
      select: {
        ...brandSelect,
        models: {
          select: { ...modelSelect, _count: { select: { devices: true } } },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    return brands.map(({ models, ...brand }) => {
      const withUsage = models.map(({ _count, ...model }) => ({
        ...model,
        usage: { devices: _count.devices },
      }));
      const devices = withUsage.reduce((sum, model) => sum + model.usage.devices, 0);
      return { ...brand, models: withUsage, usage: { devices } };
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

  /** Only a brand created by mistake: its models go with it, but none may have devices. */
  async removeBrand(id: string): Promise<void> {
    const brand = await this.prisma.brand.findUnique({ where: { id }, select: { id: true } });
    if (!brand) throw new NotFoundException('Marca no encontrada');
    const devices = await this.prisma.device.count({ where: { model: { brandId: id } } });
    assertUnused({ devices }, 'La marca', 'desactívala en lugar de borrarla');
    await this.prisma.$transaction([
      this.prisma.deviceModel.deleteMany({ where: { brandId: id } }),
      this.prisma.brand.delete({ where: { id } }),
    ]);
  }

  /** Only a model created by mistake: with devices it is deactivated instead. */
  async removeModel(id: string): Promise<void> {
    const model = await this.prisma.deviceModel.findUnique({
      where: { id },
      select: { _count: { select: { devices: true } } },
    });
    if (!model) throw new NotFoundException('Modelo no encontrado');
    assertUnused(model._count, 'El modelo', 'desactívalo en lugar de borrarlo');
    await this.prisma.deviceModel.delete({ where: { id } });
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
