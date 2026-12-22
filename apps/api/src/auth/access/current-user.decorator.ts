import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { AuthenticatedUser, MaybeAuthenticatedRequest } from './authenticated-user.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const { user } = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    if (user === undefined) {
      throw new Error('@CurrentUser() needs an authenticated route, but this one is @Public().');
    }
    return user;
  },
);
