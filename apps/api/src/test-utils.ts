import type { ExecutionContext } from '@nestjs/common';
import { vi } from 'vitest';

/** Minimal ExecutionContext for guard unit tests. */
export function httpContext(
  req: Record<string, unknown>,
  res: Record<string, unknown> = {},
): ExecutionContext {
  const response = { setHeader: vi.fn(), ...res };
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => response }),
  } as unknown as ExecutionContext;
}
