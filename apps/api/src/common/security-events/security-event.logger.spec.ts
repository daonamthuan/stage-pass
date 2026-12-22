import type { PinoLogger } from 'nestjs-pino';
import { type Level, pino } from 'pino';

import { SecurityEventLogger } from './security-event.logger.js';

const INFO = 30;
const correlationId = 'request-1';
const userId = 'user-1';
const sessionId = 'session-1';

describe('SecurityEventLogger (FR-024)', () => {
  let output = '';
  let events: SecurityEventLogger;

  function eventsAt(level: Level): SecurityEventLogger {
    const write = (line: string): void => {
      output += line;
    };
    const logger = pino({ level, base: null, timestamp: false }, { write }).child({
      correlationId,
    });
    return new SecurityEventLogger({ logger } as unknown as PinoLogger);
  }

  beforeEach(() => {
    output = '';
    events = eventsAt('info');
  });

  function loggedFields(): unknown {
    const lines = output.trimEnd().split('\n');
    expect(lines).toHaveLength(1);
    const { level, msg, ...fields } = JSON.parse(lines[0] ?? '') as Record<string, unknown>;
    expect(level).toBe(INFO);
    expect(msg).toEqual(expect.any(String));
    expect(fields.correlationId).toBe(correlationId);
    delete fields.correlationId;
    return fields;
  }

  it.each(['warn', 'error', 'fatal'] as const)(
    'FR-024: still writes events at LOG_LEVEL=%s, with the correlation ID',
    (level) => {
      eventsAt(level).loginFailed({ reason: 'unknown_email' });

      expect(loggedFields()).toMatchObject({ event: 'auth.login.failed' });
    },
  );

  it('FR-024: logs a successful login', () => {
    events.loginSucceeded({ userId, sessionId });

    expect(loggedFields()).toEqual({
      event: 'auth.login.succeeded',
      outcome: 'success',
      userId,
      sessionId,
    });
  });

  it('FR-024: logs a failed login of a known account with its user ID', () => {
    events.loginFailed({ reason: 'wrong_password', userId });

    expect(loggedFields()).toEqual({
      event: 'auth.login.failed',
      outcome: 'failure',
      reason: 'wrong_password',
      userId,
    });
  });

  it('FR-024: logs a failed login of an unknown email without a user ID', () => {
    events.loginFailed({ reason: 'unknown_email' });

    expect(loggedFields()).toEqual({
      event: 'auth.login.failed',
      outcome: 'failure',
      reason: 'unknown_email',
    });
  });

  it('FR-024: logs the reuse of a refresh token', () => {
    events.refreshReuseDetected({ userId, sessionId });

    expect(loggedFields()).toEqual({
      event: 'auth.refresh.reuse_detected',
      outcome: 'session_revoked',
      userId,
      sessionId,
    });
  });

  it('FR-024: logs a role change with who changed whom', () => {
    events.roleChanged({ actorId: 'admin-1', userId, oldRole: 'customer', newRole: 'organizer' });

    expect(loggedFields()).toEqual({
      event: 'auth.role.changed',
      outcome: 'success',
      actorId: 'admin-1',
      userId,
      oldRole: 'customer',
      newRole: 'organizer',
    });
  });

  it('FR-024: logs a logout that ended a session', () => {
    events.loggedOut({ userId, sessionId });

    expect(loggedFields()).toEqual({
      event: 'auth.logout',
      outcome: 'success',
      userId,
      sessionId,
    });
  });

  it('FR-024: logs a logout that ended no session', () => {
    events.loggedOutWithoutSession();

    expect(loggedFields()).toEqual({ event: 'auth.logout', outcome: 'no_session' });
  });
});
