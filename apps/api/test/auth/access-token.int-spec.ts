import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import { AccessTokenService } from '../../src/auth/tokens/access-token.service.js';
import { registerAndLogIn } from '../support/accounts.js';
import { startApp, TEST_JWT_SECRET } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const SIXTEEN_MINUTES_MS = 16 * 60 * 1000;

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('access tokens (US-02)', () => {
  const jwt = new JwtService({ secret: TEST_JWT_SECRET });
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let validToken: string;
  let claims: Record<string, unknown>;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    const { tokens } = await registerAndLogIn(app, {
      email: 'ana@example.com',
      password: 'correct-horse-1',
    });
    validToken = tokens.accessToken;
    claims = jwt.decode<Record<string, unknown>>(validToken);
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function getMe(authorization?: string): Promise<Response> {
    const pending = request(app.getHttpServer()).get('/users/me');
    return authorization === undefined ? pending : pending.set('Authorization', authorization);
  }

  function withFlippedSignature(): string {
    const [header = '', payload = '', signature = ''] = validToken.split('.');
    return `${header}.${payload}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`;
  }

  async function expired(): Promise<string> {
    const past = new Date(Date.now() - SIXTEEN_MINUTES_MS);
    const signer = new AccessTokenService(jwt, () => past);
    const { token } = await signer.sign({
      userId: String(claims.sub),
      role: 'customer',
      sessionId: String(claims.sid),
    });
    return token;
  }

  it('control: a valid token is accepted, also when re-signed by the test', async () => {
    expect((await getMe(`Bearer ${validToken}`)).status).toBe(200);
    expect((await getMe(`Bearer ${jwt.sign(claims)}`)).status).toBe(200);
  });

  it.each([
    ['no token', (): undefined => undefined],
    ['a malformed token', (): string => 'Bearer abc'],
    ['a flipped signature byte', (): string => `Bearer ${withFlippedSignature()}`],
    ['alg: none', (): string => `Bearer ${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.`],
    ['another issuer', (): string => `Bearer ${jwt.sign({ ...claims, iss: 'someone-else' })}`],
    ['an expired token', async (): Promise<string> => `Bearer ${await expired()}`],
  ])('AC-02.9: refuses %s', async (_case, authorization) => {
    const response = await getMe(await authorization());

    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it.each(['/health/live', '/health/ready'])(
    'AC-02.10: %s succeeds without a token',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path);

      expect(response.status).toBe(200);
    },
  );
});
