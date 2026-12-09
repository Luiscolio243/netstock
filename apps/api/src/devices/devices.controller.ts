import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  createDeviceSchema,
  listDevicesQuerySchema,
  lookupDeviceQuerySchema,
  updateDeviceSchema,
  type CreateDeviceData,
  type DeviceDetailDto,
  type DeviceDto,
  type ListDevicesQuery,
  type Paginated,
  type UpdateDeviceData,
} from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { ApiZodBody, ApiZodQuery, zod } from '../common/zod.js';
import { DevicesService, type Actor, type UploadedPhoto } from './devices.service.js';

const actorOf = (user: AuthUser): Actor => ({ userId: user.id, branchId: user.branchId });

@ApiTags('devices')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiZodQuery(listDevicesQuerySchema)
  findAll(@Query(zod(listDevicesQuerySchema)) query: ListDevicesQuery): Promise<Paginated<DeviceDto>> {
    return this.devices.findAll(query);
  }

  /** Called right after a scan: 200 with the device and its history, or 404 if the serial is new. */
  @Get('lookup')
  @ApiZodQuery(lookupDeviceQuerySchema)
  lookup(@Query(zod(lookupDeviceQuerySchema)) query: { serial: string }): Promise<DeviceDetailDto> {
    return this.devices.lookupBySerial(query.serial);
  }

  @Get(':id')
  findOne(@Param('id') id: string): Promise<DeviceDetailDto> {
    return this.devices.findOne(id);
  }

  /** 409 DEVICE_EXISTS (with deviceId) when the serial is already registered. */
  @Post()
  @ApiZodBody(createDeviceSchema)
  create(
    @Body(zod(createDeviceSchema)) body: CreateDeviceData,
    @CurrentUser() user: AuthUser,
  ): Promise<DeviceDetailDto> {
    return this.devices.create(body, actorOf(user));
  }

  @Patch(':id')
  @ApiZodBody(updateDeviceSchema)
  update(
    @Param('id') id: string,
    @Body(zod(updateDeviceSchema)) body: UpdateDeviceData,
    @CurrentUser() user: AuthUser,
  ): Promise<DeviceDetailDto> {
    return this.devices.update(id, body, actorOf(user));
  }

  @Roles('ADMIN')
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string): Promise<void> {
    return this.devices.remove(id);
  }

  @Post(':id/photo')
  @UseInterceptors(FileInterceptor('photo'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { photo: { type: 'string', format: 'binary' } },
      required: ['photo'],
    },
  })
  setPhoto(
    @Param('id') id: string,
    @UploadedFile() file: UploadedPhoto | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<DeviceDetailDto> {
    return this.devices.setPhoto(id, file, actorOf(user));
  }

  @Get(':id/photo')
  async getPhoto(@Param('id') id: string): Promise<StreamableFile> {
    const photo = await this.devices.getPhoto(id);
    return new StreamableFile(photo.stream, {
      type: photo.contentType,
      length: photo.size,
      disposition: 'inline',
    });
  }
}
