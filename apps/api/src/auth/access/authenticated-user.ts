import type { Request } from 'express';

import type { Role } from '../../users/role.js';

export interface AuthenticatedUser {
  userId: string;
  role: Role;
  sessionId: string;
}

export interface MaybeAuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
