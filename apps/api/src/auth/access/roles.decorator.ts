import { type CustomDecorator, SetMetadata } from '@nestjs/common';

import type { Role } from '../../users/role.js';

export const ALLOWED_ROLES = Symbol('ALLOWED_ROLES');

export const Roles = (...roles: [Role, ...Role[]]): CustomDecorator<symbol> =>
  SetMetadata(ALLOWED_ROLES, roles);
