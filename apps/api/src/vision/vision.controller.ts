import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Post,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { matchCatalog, type VisionExtractResponse, type VisionStatusResponse } from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { IMAGE_TYPES, looksLikeImage } from '../common/image.js';
import { VisionRateLimitGuard } from './vision-rate-limit.guard.js';
import { VisionService } from './vision.service.js';

@ApiTags('vision')
@ApiBearerAuth()
@Controller('vision')
export class VisionController {
  constructor(
    private readonly vision: VisionService,
    private readonly catalog: CatalogService,
  ) {}

  @Get('status')
  status(): VisionStatusResponse {
    const providers = this.vision.availableProviders;
    return { enabled: providers.length > 0, providers };
  }

  /**
   * Reads a label photo with an AI vision model (fallback when the barcode cannot be scanned).
   * Fields that fail validation come back with confidence "low"; nothing is saved here.
   */
  @Post('extract')
  @HttpCode(200)
  @UseGuards(VisionRateLimitGuard)
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { image: { type: 'string', format: 'binary' } },
      required: ['image'],
    },
  })
  async extract(
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<VisionExtractResponse> {
    if (!file) throw new BadRequestException('Falta la imagen (campo "image")');
    if (!IMAGE_TYPES[file.mimetype] || !looksLikeImage(file.buffer)) {
      throw new UnsupportedMediaTypeException('Formato no soportado: usa JPG, PNG o WebP');
    }

    const result = await this.vision.extract({ data: file.buffer, mimeType: file.mimetype }, user.id);
    const brands = await this.catalog.findBrands(false);
    const match = matchCatalog(brands, result.fields.brand.value, result.fields.model.value);

    // Text the catalog does not know is worth a second look even if the model was sure.
    const fields = { ...result.fields };
    if (!match.brandMatched && fields.brand.value) fields.brand = { ...fields.brand, confidence: 'low' };
    if (!match.modelMatched && fields.model.value) fields.model = { ...fields.model, confidence: 'low' };

    return { ...result, fields, brandId: match.brandId, modelId: match.modelId };
  }
}
