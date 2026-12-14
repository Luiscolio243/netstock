import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateUserInput, UpdateUserInput, UserDto } from '@netstock/shared';
import { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { hashPassword } from '../auth/password.js';
import { assertUnused } from '../common/in-use.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toUserDto } from './user.mapper.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async findAll(): Promise<UserDto[]> {
    const users = await this.prisma.user.findMany({
      include: { branch: true, _count: { select: { devices: true, events: true } } },
      orderBy: { name: 'asc' },
    });
    return users.map(toUserDto);
  }

  async create(input: CreateUserInput): Promise<UserDto> {
    const exists = await this.prisma.user.findUnique({ where: { username: input.username } });
    if (exists) throw new ConflictException('Ese nombre de usuario ya existe');

    const user = await this.prisma.user.create({
      data: {
        username: input.username,
        name: input.name,
        role: input.role,
        branchId: input.branchId ?? (await this.defaultBranchId()),
        passwordHash: await hashPassword(input.password),
      },
      include: { branch: true },
    });
    return toUserDto(user);
  }

  async update(id: string, input: UpdateUserInput, actor: AuthUser): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    // Prevent an admin from locking themselves (and possibly everyone) out.
    if (id === actor.id && (input.active === false || (input.role && input.role !== 'ADMIN'))) {
      throw new BadRequestException('No puedes desactivarte ni quitarte el rol de administrador');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: input.name,
        role: input.role,
        branchId: input.branchId,
        active: input.active,
        passwordHash: input.password ? await hashPassword(input.password) : undefined,
      },
      include: { branch: true },
    });

    // A new password or a deactivation must end every open session of that user.
    if (input.password || input.active === false) await this.auth.revokeAllSessions(id);
    return toUserDto(updated);
  }

  /**
   * Only an account created by mistake: once it registered devices or appears in a history the
   * name must stay, so it is deactivated instead. Its sessions go with it (cascade).
   */
  async remove(id: string, actor: AuthUser): Promise<void> {
    if (id === actor.id) throw new BadRequestException('No puedes borrar tu propia cuenta');
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { _count: { select: { devices: true, events: true } } },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    assertUnused(user._count, 'El usuario', 'desactívalo para que el historial conserve su nombre');
    await this.prisma.user.delete({ where: { id } });
  }

  private async defaultBranchId(): Promise<string | null> {
    const branch = await this.prisma.branch.findFirst({
      where: { active: true },
      orderBy: { createdAt: 'asc' },
    });
    return branch?.id ?? null;
  }
}
