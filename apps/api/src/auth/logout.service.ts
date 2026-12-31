import { Injectable } from '@nestjs/common';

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
}
