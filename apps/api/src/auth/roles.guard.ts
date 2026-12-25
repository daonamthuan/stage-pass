import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { MaybeAuthenticatedRequest } from '../common/access/authenticated-user.js';
import { ALLOWED_ROLES } from '../common/access/roles.decorator.js';
import { ForbiddenException } from '../common/errors/problem.exception.js';
import type { Role } from '../generated/prisma/client.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowedRoles = this.reflector.get<Role[] | undefined>(
      ALLOWED_ROLES,
      context.getHandler(),
    );
    if (allowedRoles === undefined) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    if (user === undefined) {
      throw new Error('@Roles() needs a protected operation, but this one is @Public().');
    }
    if (!allowedRoles.includes(user.role)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
