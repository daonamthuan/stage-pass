import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { RefreshRequest } from './auth.schemas.js';
import { RefreshOutcome, SessionsRepository } from './sessions/sessions.repository.js';
import { AccessTokenService } from './tokens/access-token.service.js';
import { type TokenPair, toTokenPair } from './tokens/token-pair.js';

@Injectable()
export class RefreshService {
  constructor(
    private readonly sessions: SessionsRepository,
    private readonly accessTokens: AccessTokenService,
    private readonly events: SecurityEventLogger,
  ) {}

  async refreshTokens({ refreshToken }: RefreshRequest): Promise<TokenPair> {
    const result = await this.sessions.refresh(refreshToken);
    if (result.outcome === RefreshOutcome.Refreshed) {
      const { userId, role, session } = result;
      const { sessionId } = session;
      return toTokenPair(await this.accessTokens.sign({ userId, role, sessionId }), session);
    }
    if (result.outcome === RefreshOutcome.SessionEnded) {
      const { userId, sessionId } = result;
      this.events.refreshTokenReused({ userId, sessionId });
    }
    throw new UnauthorizedException(ERROR_MESSAGES.invalidRefreshToken, 'INVALID_REFRESH_TOKEN');
  }
}
