import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
  type UserDto,
} from '@netstock/shared';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { ApiZodBody, zod } from '../common/zod.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  findAll(): Promise<UserDto[]> {
    return this.users.findAll();
  }

  @Post()
  @ApiZodBody(createUserSchema)
  create(@Body(zod(createUserSchema)) body: CreateUserInput): Promise<UserDto> {
    return this.users.create(body);
  }

  @Patch(':id')
  @ApiZodBody(updateUserSchema)
  update(
    @Param('id') id: string,
    @Body(zod(updateUserSchema)) body: UpdateUserInput,
    @CurrentUser() actor: AuthUser,
  ): Promise<UserDto> {
    return this.users.update(id, body, actor);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser): Promise<void> {
    return this.users.remove(id, actor);
  }
}
