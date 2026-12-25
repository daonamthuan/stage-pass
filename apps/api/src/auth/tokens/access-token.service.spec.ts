import { jest } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';

import type { AuthenticatedUser } from '../../common/access/authenticated-user.js';
import { AccessTokenService } from './access-token.service.js';

const SECRET = 'unit-tests-only-jwt-access-secret-value';
const ISSUED_AT = new Date('2026-01-01T00:00:00.400Z');
const ISSUED_AT_SECONDS = Date.parse('2026-01-01T00:00:00Z') / 1000;
const FIFTEEN_MINUTES_S = 15 * 60;

const USER: AuthenticatedUser = {
  userId: '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11',
  role: 'organizer',
  sessionId: '0d9a3a52-7a41-4f0b-8a55-0a4f3f1f9d22',
};

const CLAIMS = {
  sub: USER.userId,
  role: USER.role,
  sid: USER.sessionId,
  iat: ISSUED_AT_SECONDS,
  exp: ISSUED_AT_SECONDS + FIFTEEN_MINUTES_S,
  iss: 'stagepass-api',
  aud: 'stagepass-api',
};

function without(claim: keyof typeof CLAIMS): object {
  return Object.fromEntries(Object.entries(CLAIMS).filter(([name]) => name !== claim));
}

describe('AccessTokenService', () => {
  const jwt = new JwtService({ secret: SECRET });
  const accessTokens = new AccessTokenService(jwt);

  beforeAll(() => {
    // jsonwebtoken answers on a later tick, which must stay real.
    jest.useFakeTimers({ now: ISSUED_AT, doNotFake: ['nextTick', 'setImmediate'] });
  });

  beforeEach(() => {
    jest.setSystemTime(ISSUED_AT);
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  it('AC-08.1: signs exactly the claims for the account, its role and the session, for 15 minutes', async () => {
    const { token, expiresAt } = await accessTokens.sign(USER);

    await expect(jwt.verifyAsync(token, { algorithms: ['HS256'] })).resolves.toEqual(CLAIMS);
    expect(expiresAt).toEqual(new Date('2026-01-01T00:15:00Z'));
  });

  it('AC-09.3: accepts a token until the last millisecond and refuses it at its expiry', async () => {
    const { token, expiresAt } = await accessTokens.sign(USER);

    jest.setSystemTime(expiresAt.getTime() - 1);
    await expect(accessTokens.verify(token)).resolves.toEqual(USER);
    jest.setSystemTime(expiresAt);
    await expect(accessTokens.verify(token)).resolves.toBeUndefined();
  });

  it('AC-09.3: accepts every ID that Postgres can store', async () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const { token } = await accessTokens.sign({ ...USER, userId });

    await expect(accessTokens.verify(token)).resolves.toEqual({ ...USER, userId });
  });

  it('control: accepts the claims that the next test changes', async () => {
    await expect(accessTokens.verify(jwt.sign(CLAIMS))).resolves.toEqual(USER);
  });

  it.each([
    ['another issuer', { ...CLAIMS, iss: 'someone-else' }],
    ['another audience', { ...CLAIMS, aud: 'someone-else' }],
    ['an unknown role', { ...CLAIMS, role: 'superuser' }],
    ['an account that is no ID', { ...CLAIMS, sub: 'ana' }],
    ['no account', without('sub')],
    ['no session', without('sid')],
    ['no expiry', without('exp')],
  ])('AC-09.3: refuses a signed token with %s', async (_case, claims) => {
    await expect(accessTokens.verify(jwt.sign(claims))).resolves.toBeUndefined();
  });

  it('AC-09.3: refuses a signed payload that is no JSON', async () => {
    const token = jwt.sign('not json');

    await expect(accessTokens.verify(token)).resolves.toBeUndefined();
  });
});
