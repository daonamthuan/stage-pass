import { Injectable } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import { PinoLogger } from 'nestjs-pino';

type Role = components['schemas']['Role'];

export interface SessionEvent {
  userId: string;
  sessionId: string;
}

export type LoginFailedEvent =
  { reason: 'unknown_email' } | { reason: 'wrong_password'; userId: string };

export interface RoleChangedEvent {
  actorId: string;
  userId: string;
  oldRole: Role;
  newRole: Role;
}

interface SecurityEventFields {
  event: `auth.${string}`;
  outcome: string;
  [field: string]: string;
}

@Injectable()
export class SecurityEventLogger {
  constructor(private readonly logger: PinoLogger) {}

  loginSucceeded({ userId, sessionId }: SessionEvent): void {
    this.write(
      { event: 'auth.login.succeeded', outcome: 'success', userId, sessionId },
      'Login succeeded',
    );
  }

  loginFailed(failure: LoginFailedEvent): void {
    this.write(
      {
        event: 'auth.login.failed',
        outcome: 'failure',
        reason: failure.reason,
        ...(failure.reason === 'wrong_password' && { userId: failure.userId }),
      },
      'Login failed',
    );
  }

  refreshReuseDetected({ userId, sessionId }: SessionEvent): void {
    this.write(
      { event: 'auth.refresh.reuse_detected', outcome: 'session_revoked', userId, sessionId },
      'Used refresh token presented again; session revoked',
    );
  }

  roleChanged({ actorId, userId, oldRole, newRole }: RoleChangedEvent): void {
    this.write(
      { event: 'auth.role.changed', outcome: 'success', actorId, userId, oldRole, newRole },
      'Role changed',
    );
  }

  loggedOut({ userId, sessionId }: SessionEvent): void {
    this.write({ event: 'auth.logout', outcome: 'success', userId, sessionId }, 'Logged out');
  }

  loggedOutWithoutSession(): void {
    this.write({ event: 'auth.logout', outcome: 'no_session' }, 'Logout ended no session');
  }

  // A child with its own level, so LOG_LEVEL cannot filter events out (FR-024).
  private write(fields: SecurityEventFields, message: string): void {
    this.logger.logger.child({}, { level: 'info' }).info(fields, message);
  }
}
