import { BadRequestException, Inject, Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import type { ImportDevicesInput, ImportPreviewDto, ImportResultDto } from '@netstock/shared';
import type { DeviceType } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  IMPORT_MAX_ROWS,
  extractRows,
  looksLikeXlsx,
  modelsToCreate,
  readWorkbook,
  resolveRows,
  summarize,
  type RawSheet,
  type ResolvedRow,
} from './excel-import.js';

const CHUNK = 500;

/**
 * Loads devices from an Excel file. The preview and the import run the same analysis on the same file,
 * so nothing has to be kept between the two requests; only rows that were NEW are written, in one
 * transaction, with a CREATED history event (source IMPORT) dated with the sheet's date. When the
 * admin asks for it, models missing from the catalog are created in that same transaction.
 */
@Injectable()
export class ImportService {
  private readonly logger = new Logger(ImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async preview(file: Buffer, user: AuthUser, options: ImportDevicesInput = {}): Promise<ImportPreviewDto> {
    const { dto } = await this.analyze(file, user, options);
    return dto;
  }

  async import(file: Buffer, user: AuthUser, options: ImportDevicesInput = {}): Promise<ImportResultDto> {
    const { dto, rows, createIn } = await this.analyze(file, user, options);
    const pending = rows.filter((r) => r.result === 'NEW');
    const now = new Date();
    const created = new Set<string>();

    await this.prisma.$transaction(
      async (tx) => {
        const newModelIds = new Map<string, string>();
        for (const name of modelsToCreate(rows)) {
          // upsert: a model added in Catálogo with this exact name since the preview is reused.
          const model = await tx.deviceModel.upsert({
            where: { brandId_name: { brandId: createIn!.id, name } },
            update: {},
            create: { brandId: createIn!.id, name, type: createIn!.type },
            select: { id: true },
          });
          newModelIds.set(name, model.id);
        }
        for (const r of pending) if (r.newModel) r.modelId = newModelIds.get(r.newModel)!;

        for (let i = 0; i < pending.length; i += CHUNK) {
          const chunk = pending.slice(i, i + CHUNK);
          // skipDuplicates: a serial registered by someone else since the preview is left alone.
          const devices = await tx.device.createManyAndReturn({
            data: chunk.map((r) => ({
              serial: r.serial!,
              mac: r.mac,
              gponSn: r.gponSn,
              modelId: r.modelId!,
              status: r.status!,
              notes: r.notes,
              source: 'IMPORT' as const,
              branchId: r.branchId!,
              createdById: user.id,
              createdAt: r.dateValue ?? now,
            })),
            skipDuplicates: true,
            select: { id: true, serial: true },
          });
          const bySerial = new Map(chunk.map((r) => [r.serial!, r]));
          await tx.deviceEvent.createMany({
            data: devices.map((d) => {
              const r = bySerial.get(d.serial)!;
              return {
                deviceId: d.id,
                type: 'CREATED' as const,
                toStatus: r.status!,
                notes: r.notes,
                actorUserId: user.id,
                source: 'IMPORT' as const,
                createdAt: r.dateValue ?? now,
              };
            }),
          });
          for (const d of devices) created.add(d.serial);
        }
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    const finalRows = dto.rows.map((r) =>
      r.result === 'NEW' && !created.has(r.serial!)
        ? { ...r, result: 'EXISTS' as const, message: 'Se registró mientras importabas: se deja como está' }
        : r,
    );
    this.logger.log(
      `[Import] user=${user.username} created=${created.size} rows=${rows.length} newModels=${dto.newModels.length}`,
    );
    return { ...dto, rows: finalRows, summary: summarize(finalRows), created: created.size };
  }

  private async analyze(
    file: Buffer,
    user: AuthUser,
    { branchId, createModelsBrandId }: ImportDevicesInput,
  ): Promise<{
    dto: ImportPreviewDto;
    rows: ResolvedRow[];
    createIn: { id: string; name: string; type: DeviceType } | null;
  }> {
    if (!looksLikeXlsx(file)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'IMPORT_BAD_FILE',
        message: 'El archivo no es un Excel .xlsx (si es .xls o .csv, ábrelo y guárdalo como .xlsx)',
      });
    }
    let sheets: RawSheet[];
    try {
      sheets = await readWorkbook(file);
    } catch {
      throw new BadRequestException({
        statusCode: 400,
        code: 'IMPORT_BAD_FILE',
        message: 'No se pudo leer el archivo: ábrelo en Excel y guárdalo de nuevo como .xlsx',
      });
    }

    const extracted = extractRows(sheets, { timeZone: this.env.APP_TIME_ZONE });
    if (extracted.rows.length > IMPORT_MAX_ROWS) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'IMPORT_TOO_LARGE',
        message: `El archivo tiene ${extracted.rows.length} filas; el máximo es ${IMPORT_MAX_ROWS}. Divídelo en varios.`,
      });
    }

    const [brands, branches] = await Promise.all([
      this.prisma.brand.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          models: { where: { active: true }, select: { id: true, name: true, aliases: true, type: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.branch.findMany({
        where: { active: true },
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    const defaultBranchId = branchId ?? user.branchId ?? branches[0]?.id;
    if (!defaultBranchId || !branches.some((b) => b.id === defaultBranchId)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'IMPORT_BAD_BRANCH',
        message: 'Elige una sucursal activa para las filas que no indican sucursal',
      });
    }

    let createIn: { id: string; name: string; type: DeviceType } | null = null;
    if (createModelsBrandId) {
      const brand = brands.find((b) => b.id === createModelsBrandId);
      if (!brand) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'IMPORT_BAD_BRAND',
          message: 'Elige una marca activa para crear los modelos que falten',
        });
      }
      // New models get the brand's usual type: ONU for Cdata/Tenda, router/antenna for MikroTik.
      const types = brand.models.map((m) => m.type);
      const usual = (['ONU', 'ROUTER', 'OTHER'] as const)
        .map((t) => [t, types.filter((x) => x === t).length] as const)
        .sort((a, b) => b[1] - a[1])[0];
      createIn = { id: brand.id, name: brand.name, type: usual[1] > 0 ? usual[0] : 'OTHER' };
    }

    const serials = [...new Set(extracted.rows.flatMap((r) => (r.serial ? [r.serial] : [])))];
    const existing = new Set<string>();
    for (let i = 0; i < serials.length; i += 1000) {
      const found = await this.prisma.device.findMany({
        where: { serial: { in: serials.slice(i, i + 1000) } },
        select: { serial: true },
      });
      for (const d of found) existing.add(d.serial);
    }

    const rows = resolveRows(extracted.rows, {
      brands,
      branches,
      defaultBranchId,
      existingSerials: existing,
      createModelsIn: createIn,
    });
    const publicRows = rows.map(
      ({ modelId: _m, newModel: _n, branchId: _b, gponSn: _g, dateValue: _d, ...row }) => row,
    );
    const newModels = modelsToCreate(rows).map((name) => `${createIn!.name} ${name}`);
    return {
      dto: { sheets: extracted.sheets, rows: publicRows, summary: summarize(rows), newModels },
      rows,
      createIn,
    };
  }
}
