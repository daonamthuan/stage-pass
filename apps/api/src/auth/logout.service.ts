import { Injectable } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { LogoutRequest } from './auth.schemas.js';
import { SessionsRepository } from './sessions/sessions.repository.js';

@Injectable()
export class LogoutService {
  constructor(
    private readonly sessionsRepo: SessionsRepository,
    private readonly securityEventLogger: SecurityEventLogger,
  ) {}

  async logOut({ refreshToken }: LogoutRequest): Promise<void> {
    const ended = await this.sessionsRepo.endByToken(refreshToken);
    if (ended !== null) {
      this.securityEventLogger.loggedOut(ended);
    }
  }

  async logOutEverywhere({ userId, sessionId }: AuthenticatedUser): Promise<void> {
    const sessionCount = await this.sessionsRepo.endAllOf(userId);
    if (sessionCount > 0) {
      this.securityEventLogger.loggedOutEverywhere({ userId, sessionId, sessionCount });
    }
  }
}
