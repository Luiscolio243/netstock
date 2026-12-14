import { ConflictException } from '@nestjs/common';
import { describeUsage, type UsageDto } from '@netstock/shared';

/**
 * Deleting is only for records created by mistake: anything still pointed at by devices, users,
 * agent keys or history is refused with 409 IN_USE, telling the admin to deactivate it instead.
 *
 * @param subject e.g. "La sucursal"
 * @param advice e.g. "desactívala en lugar de borrarla"
 */
export function assertUnused(usage: UsageDto, subject: string, advice: string): void {
  const inUse = describeUsage(usage);
  if (!inUse) return;
  throw new ConflictException({
    statusCode: 409,
    code: 'IN_USE',
    message: `${subject} tiene ${inUse}: ${advice}`,
    usage,
  });
}
