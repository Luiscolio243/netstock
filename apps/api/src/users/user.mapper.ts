import type { UserDto } from '@netstock/shared';
import type { Branch, User } from '../generated/prisma/client.js';

/** Never expose passwordHash: every user response goes through this mapper. */
export function toUserDto(
  user: User & { branch?: Branch | null; _count?: { devices: number; events: number } },
): UserDto {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    active: user.active,
    branchId: user.branchId,
    branch: user.branch
      ? { id: user.branch.id, name: user.branch.name, code: user.branch.code, active: user.branch.active }
      : null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    ...(user._count && { usage: { devices: user._count.devices, events: user._count.events } }),
  };
}
