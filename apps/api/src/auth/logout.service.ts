import { Injectable } from '@nestjs/common';

import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { LogoutRequest } from './auth.schemas.js';
import { SessionsRepository } from './sessions/sessions.repository.js';

@Injectable()
export class LogoutService {
  constructor(
    private readonly sessions: SessionsRepository,
    private readonly events: SecurityEventLogger,
  ) {}

  async logOut({ refreshToken }: LogoutRequest): Promise<void> {
    const ended = await this.sessions.endByToken(refreshToken);
    if (ended !== null) {
      this.events.loggedOut(ended);
    }
  }
}
