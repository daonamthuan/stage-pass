import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { UnauthorizedException } from '../../common/errors/problem.exception.js';
import { AccessTokenService } from '../tokens/access-token.service.js';
import type { AuthenticatedUser, MaybeAuthenticatedRequest } from './authenticated-user.js';
import { IS_PUBLIC } from './public.decorator.js';

const BEARER_CREDENTIALS = /^Bearer +(\S+)$/i;

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokens: AccessTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.isPublic(context)) {
      return true;
    }
    const request = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    const user = await this.authenticate(request.headers.authorization);
    if (user === undefined) {
      throw new UnauthorizedException();
    }
    request.user = user;
    return true;
  }

  private isPublic(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    return this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets) === true;
  }

  private async authenticate(authorization = ''): Promise<AuthenticatedUser | undefined> {
    const token = BEARER_CREDENTIALS.exec(authorization)?.[1];
    return token === undefined ? undefined : this.accessTokens.verify(token);
  }
}
