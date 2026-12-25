import { SetMetadata } from '@nestjs/common';

import type { Role } from '../../generated/prisma/client.js';

export const ALLOWED_ROLES = Symbol('ALLOWED_ROLES');

export const Roles = (...roles: [Role, ...Role[]]): MethodDecorator =>
  SetMetadata(ALLOWED_ROLES, roles);
