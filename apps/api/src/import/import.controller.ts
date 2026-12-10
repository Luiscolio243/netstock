import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  importDevicesSchema,
  type ImportDevicesInput,
  type ImportPreviewDto,
  type ImportResultDto,
} from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { zod } from '../common/zod.js';
import { ImportService } from './import.service.js';

const fileBody = {
  schema: {
    type: 'object',
    properties: {
      file: { type: 'string', format: 'binary' },
      branchId: { type: 'string', description: 'Sucursal para las filas que no indican una' },
      createModelsBrandId: {
        type: 'string',
        description: 'Marca donde se crean los modelos que no estén en el catálogo (vacío = no crear)',
      },
    },
    required: ['file'],
  },
};

const bufferOf = (file: { buffer: Buffer } | undefined) => {
  if (!file) throw new BadRequestException('Falta el archivo (campo "file")');
  return file.buffer;
};

/** Excel import of devices (Admin → Importar). Preview first; the import repeats the same analysis. */
@ApiTags('import')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('import')
export class ImportController {
  constructor(private readonly importer: ImportService) {}

  /** Reads the file and says what would happen to each row. Writes nothing. */
  @Post('devices/preview')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  preview(
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Body(zod(importDevicesSchema)) body: ImportDevicesInput,
    @CurrentUser() user: AuthUser,
  ): Promise<ImportPreviewDto> {
    return this.importer.preview(bufferOf(file), user, body);
  }

  /** Creates the rows that are new; rows already registered, skipped or with errors are left out. */
  @Post('devices')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  import(
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Body(zod(importDevicesSchema)) body: ImportDevicesInput,
    @CurrentUser() user: AuthUser,
  ): Promise<ImportResultDto> {
    return this.importer.import(bufferOf(file), user, body);
  }
}
