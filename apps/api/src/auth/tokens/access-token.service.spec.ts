import { jest } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';

import { AccessTokenService } from './access-token.service.js';

const SECRET = 'unit-tests-only-jwt-access-secret-value';
const ISSUED_AT = new Date('2026-01-01T00:00:00.400Z');
const ISSUED_AT_SECONDS = Date.parse('2026-01-01T00:00:00Z') / 1000;
const FIFTEEN_MINUTES_S = 15 * 60;

const SUBJECT = {
  userId: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  role: 'organizer',
  sessionId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
} as const;

describe('AccessTokenService', () => {
  const jwt = new JwtService({ secret: SECRET });

  beforeAll(() => {
    // jsonwebtoken answers on a later tick, which must stay real.
    jest.useFakeTimers({ now: ISSUED_AT, doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  it('AC-08.1: signs exactly the claims for the account, its role and the session, for 15 minutes', async () => {
    const { token, expiresAt } = await new AccessTokenService(jwt).sign(SUBJECT);

    await expect(jwt.verifyAsync(token, { algorithms: ['HS256'] })).resolves.toEqual({
      sub: SUBJECT.userId,
      role: SUBJECT.role,
      sid: SUBJECT.sessionId,
      iat: ISSUED_AT_SECONDS,
      exp: ISSUED_AT_SECONDS + FIFTEEN_MINUTES_S,
      iss: 'stagepass-api',
      aud: 'stagepass-api',
    });
    expect(expiresAt).toEqual(new Date('2026-01-01T00:15:00Z'));
  });
});
