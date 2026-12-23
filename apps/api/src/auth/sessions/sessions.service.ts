import { Injectable } from '@nestjs/common';

import { InvalidRefreshTokenException } from '../../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../../common/security-events/security-event.logger.js';
import type { LogoutRequest, RefreshRequest } from '../auth.schemas.js';
import { AccessTokenService } from '../tokens/access-token.service.js';
import { type TokenPair, toTokenPair } from '../tokens/token-pair.js';
import { isRefreshToken } from './refresh-token.js';
import { SessionsRepository } from './sessions.repository.js';

@Injectable()
export class SessionsService {
  constructor(
    private readonly sessions: SessionsRepository,
    private readonly accessTokens: AccessTokenService,
    private readonly events: SecurityEventLogger,
  ) {}

  async refresh({ refreshToken }: RefreshRequest): Promise<TokenPair> {
    if (!isRefreshToken(refreshToken)) {
      throw new InvalidRefreshTokenException();
    }
    const rotation = await this.sessions.rotate(refreshToken);
    if (rotation.outcome === 'reused') {
      this.events.refreshReuseDetected(rotation.owner);
    }
    if (rotation.outcome !== 'rotated') {
      throw new InvalidRefreshTokenException();
    }
    const { user, session } = rotation;
    const accessToken = await this.accessTokens.sign({ ...user, sessionId: session.sessionId });
    return toTokenPair(accessToken, session);
  }

  async logOut({ refreshToken }: LogoutRequest): Promise<void> {
    const ended = isRefreshToken(refreshToken)
      ? await this.sessions.revokeByToken(refreshToken, 'logout')
      : null;
    if (ended === null) {
      this.events.loggedOutWithoutSession();
    } else {
      this.events.loggedOut(ended);
    }
  }
}
