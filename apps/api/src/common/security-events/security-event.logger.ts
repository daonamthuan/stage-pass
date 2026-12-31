import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

import type { Role } from '../../generated/prisma/client.js';

export interface LoginSucceeded {
  userId: string;
  sessionId: string;
}

export type LoginFailed =
  { reason: 'unknown_email' } | { reason: 'wrong_password'; userId: string };

export interface RefreshTokenReused {
  userId: string;
  sessionId: string;
}

export interface LoggedOut {
  userId: string;
  sessionId: string;
}

export interface LoggedOutEverywhere {
  userId: string;
  sessionId: string;
  sessionCount: number;
}

export interface RoleChanged {
  adminId: string;
  userId: string;
  oldRole: Role;
  newRole: Role;
}

interface SecurityEventFields {
  event: `auth.${string}`;
  outcome: 'success' | 'failure';
  [field: string]: string | number;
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

  refreshTokenReused({ userId, sessionId }: RefreshTokenReused): void {
    this.write(
      { event: 'auth.refresh.reuse_detected', outcome: 'failure', userId, sessionId },
      'Refresh token used twice, session ended',
    );
  }

  loggedOut({ userId, sessionId }: LoggedOut): void {
    this.write(
      { event: 'auth.logout.succeeded', outcome: 'success', userId, sessionId },
      'Logged out',
    );
  }

  loggedOutEverywhere({ userId, sessionId, sessionCount }: LoggedOutEverywhere): void {
    this.write(
      {
        event: 'auth.logout_all.succeeded',
        outcome: 'success',
        userId,
        sessionId,
        sessionCount,
      },
      'Logged out on all devices',
    );
  }

  roleChanged({ adminId, userId, oldRole, newRole }: RoleChanged): void {
    this.write(
      { event: 'auth.role.changed', outcome: 'success', adminId, userId, oldRole, newRole },
      'Role changed',
    );
  }

  private write(fields: SecurityEventFields, message: string): void {
    // A child with its own level, so that no LOG_LEVEL filters an event out.
    this.logger.logger.child({}, { level: 'info' }).info(fields, message);
  }
}
