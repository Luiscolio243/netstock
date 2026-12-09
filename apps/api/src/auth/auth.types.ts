import type { Role } from '@netstock/shared';

/** Claims carried by the access token. */
export interface AccessTokenPayload {
  sub: string;
  username: string;
  name: string;
  role: Role;
  branchId: string | null;
}

/** The user attached to the request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  branchId: string | null;
}
