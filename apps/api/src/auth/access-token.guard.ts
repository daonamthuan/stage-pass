import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { MaybeAuthenticatedRequest } from '../common/access/authenticated-user.js';
import { IS_PUBLIC } from '../common/access/public.decorator.js';
import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { AccessTokenService } from './tokens/access-token.service.js';

const BEARER_CREDENTIALS = /^Bearer +(\S+)$/i;

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokenService: AccessTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean | undefined>(IS_PUBLIC, context.getHandler()) === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<MaybeAuthenticatedRequest>();
    const token = BEARER_CREDENTIALS.exec(request.headers.authorization ?? '')?.[1];
    const user = token === undefined ? undefined : await this.accessTokenService.verify(token);
    if (user === undefined) {
      throw new UnauthorizedException();
    }
    request.user = user;
    return true;
  }
}
