import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ForbiddenException } from '../../common/errors/problem.exception.js';
import type { Role } from '../../users/role.js';
import type { MaybeAuthenticatedRequest } from './authenticated-user.js';
import { ALLOWED_ROLES } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const allowedRoles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ALLOWED_ROLES,
      targets,
    );
    if (allowedRoles === undefined) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    if (user === undefined || !allowedRoles.includes(user.role)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
