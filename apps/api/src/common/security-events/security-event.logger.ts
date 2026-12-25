import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

export interface LoginSucceeded {
  userId: string;
  sessionId: string;
}

export type LoginFailed =
  { reason: 'unknown_email' } | { reason: 'wrong_password'; userId: string };

interface SecurityEventFields {
  event: `auth.${string}`;
  outcome: 'success' | 'failure';
  [field: string]: string;
}

@Injectable()
export class SecurityEventLogger {
  constructor(private readonly logger: PinoLogger) {}

  loginSucceeded({ userId, sessionId }: LoginSucceeded): void {
    this.write(
      { event: 'auth.login.succeeded', outcome: 'success', userId, sessionId },
      'Login succeeded',
    );
  }

  loginFailed(failure: LoginFailed): void {
    this.write({ event: 'auth.login.failed', outcome: 'failure', ...failure }, 'Login failed');
  }

  private write(fields: SecurityEventFields, message: string): void {
    // A child with its own level, so that no LOG_LEVEL filters an event out.
    this.logger.logger.child({}, { level: 'info' }).info(fields, message);
  }
}
