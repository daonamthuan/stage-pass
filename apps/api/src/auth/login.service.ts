import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import { UnauthorizedException } from '../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { User } from '../generated/prisma/client.js';
import { UsersRepository } from '../users/users.repository.js';
import type { LoginRequest } from './auth.schemas.js';
import { PasswordHasher } from './password-hasher.js';
import { SessionsRepository } from './sessions/sessions.repository.js';
import { AccessTokenService } from './tokens/access-token.service.js';
import { type TokenPair, toTokenPair } from './tokens/token-pair.js';

@Injectable()
export class LoginService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly sessionsRepo: SessionsRepository,
    private readonly accessTokenService: AccessTokenService,
    private readonly securityEventLogger: SecurityEventLogger,
  ) {}

  async logIn(credentials: LoginRequest): Promise<TokenPair> {
    const { id: userId, role } = await this.authenticate(credentials);
    const session = await this.sessionsRepo.start(userId);
    const { sessionId } = session;
    const accessToken = await this.accessTokenService.sign({ userId, role, sessionId });
    this.securityEventLogger.loginSucceeded({ userId, sessionId });
    return toTokenPair(accessToken, session);
  }

  private async authenticate({ email, password }: LoginRequest): Promise<User> {
    const user = await this.usersRepo.findByEmail(email);
    const isCorrect = await this.passwordHasher.verify(user?.password, password);
    if (user !== null && isCorrect) {
      return user;
    }
    this.securityEventLogger.loginFailed(
      user === null ? { reason: 'unknown_email' } : { reason: 'wrong_password', userId: user.id },
    );
    throw new UnauthorizedException(ERROR_MESSAGES.invalidCredentials, 'INVALID_CREDENTIALS');
  }
}
