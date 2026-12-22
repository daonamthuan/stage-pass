import { Injectable } from '@nestjs/common';

import { InvalidCredentialsException } from '../common/errors/problem.exception.js';
import { SecurityEventLogger } from '../common/security-events/security-event.logger.js';
import type { User } from '../generated/prisma/client.js';
import { isEmailAddress } from '../users/email.js';
import { UsersRepository } from '../users/users.repository.js';
import type { LoginRequest } from './auth.schemas.js';
import { PasswordHasher } from './password-hasher.js';
import { SessionsRepository } from './sessions/sessions.repository.js';
import { AccessTokenService } from './tokens/access-token.service.js';
import { type TokenPair, toTokenPair } from './tokens/token-pair.js';

@Injectable()
export class LoginService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwords: PasswordHasher,
    private readonly sessions: SessionsRepository,
    private readonly accessTokens: AccessTokenService,
    private readonly events: SecurityEventLogger,
  ) {}

  async logIn(credentials: LoginRequest): Promise<TokenPair> {
    const { id: userId, role } = await this.authenticate(credentials);
    const session = await this.sessions.startSession(userId);
    const { sessionId } = session;
    const accessToken = await this.accessTokens.sign({ userId, role, sessionId });
    this.events.loginSucceeded({ userId, sessionId });
    return toTokenPair(accessToken, session);
  }

  private async authenticate({ email, password }: LoginRequest): Promise<User> {
    const user = await this.findUser(email);
    if (user === null) {
      await this.passwords.verifyAgainstDummy(password);
      this.events.loginFailed({ reason: 'unknown_email' });
      throw new InvalidCredentialsException();
    }
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      this.events.loginFailed({ reason: 'wrong_password', userId: user.id });
      throw new InvalidCredentialsException();
    }
    return user;
  }

  private async findUser(email: string): Promise<User | null> {
    // No account has a malformed email, and Postgres fails on some of them, such as a NUL character.
    return isEmailAddress(email) ? this.users.findByEmail(email) : null;
  }
}
