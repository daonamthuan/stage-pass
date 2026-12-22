import { JwtService } from '@nestjs/jwt';

import type { AuthenticatedUser } from '../access/authenticated-user.js';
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

const VALID_CLAIMS = {
  sub: USER.userId,
  role: USER.role,
  sid: USER.sessionId,
  iat: ISSUED_AT_SECONDS,
  exp: ISSUED_AT_SECONDS + FIFTEEN_MINUTES_S,
  iss: 'stagepass-api',
  aud: 'stagepass-api',
};

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('AccessTokenService (AC-02.6, AC-02.9)', () => {
  const jwt = new JwtService({ secret: SECRET });
  let now: Date;
  let tokens: AccessTokenService;

  beforeEach(() => {
    now = ISSUED_AT;
    tokens = new AccessTokenService(jwt, () => now);
  });

  it('AC-02.6: signs exactly the documented claims, valid for 15 minutes', async () => {
    const { token, expiresAt } = await tokens.sign(USER);

    expect(jwt.decode<unknown>(token)).toEqual(VALID_CLAIMS);
    expect(expiresAt).toEqual(new Date('2026-01-01T00:15:00Z'));
  });

  it('returns the identity until the token expires, then refuses it', async () => {
    const { token, expiresAt } = await tokens.sign(USER);

    now = new Date(expiresAt.getTime() - 1);
    await expect(tokens.verify(token)).resolves.toEqual(USER);
    now = expiresAt;
    await expect(tokens.verify(token)).resolves.toBeUndefined();
  });

  it('control: accepts the hand-signed claims that the next tests vary', async () => {
    await expect(tokens.verify(jwt.sign(VALID_CLAIMS))).resolves.toEqual(USER);
  });

  it.each([
    ['another issuer', { iss: 'someone-else' }],
    ['another audience', { aud: 'someone-else' }],
    ['an unknown role', { role: 'superuser' }],
    ['a user ID that is not a UUID', { sub: 'ana' }],
    ['no session', { sid: undefined }],
    ['no expiry', { exp: undefined }],
  ])('AC-02.9: refuses a token with %s', async (_case, change) => {
    const claims = Object.fromEntries(
      Object.entries({ ...VALID_CLAIMS, ...change }).filter(([, value]) => value !== undefined),
    );

    await expect(tokens.verify(jwt.sign(claims))).resolves.toBeUndefined();
  });

  it('AC-02.9: refuses a tampered signature or payload', async () => {
    const [header = '', payload = '', signature = ''] = jwt.sign(VALID_CLAIMS).split('.');
    const flipped = (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1);
    const asAdmin = encode({ ...VALID_CLAIMS, role: 'admin' });

    await expect(tokens.verify(`${header}.${payload}.${flipped}`)).resolves.toBeUndefined();
    await expect(tokens.verify(`${header}.${asAdmin}.${signature}`)).resolves.toBeUndefined();
  });

  it.each([
    ['alg: none', `${encode({ alg: 'none', typ: 'JWT' })}.${encode(VALID_CLAIMS)}.`],
    ['another HMAC algorithm', jwt.sign(VALID_CLAIMS, { algorithm: 'HS512' })],
    ['another secret', jwt.sign(VALID_CLAIMS, { secret: 'another-secret-of-at-least-32-chars' })],
    ['a payload that is not JSON', `${encode({ alg: 'HS256', typ: 'JWT' })}.bm90IGpzb24.c2ln`],
    ['no JWT structure', 'abc'],
    ['nothing', ''],
  ])('AC-02.9: refuses a token with %s', async (_case, token) => {
    await expect(tokens.verify(token)).resolves.toBeUndefined();
  });
});
