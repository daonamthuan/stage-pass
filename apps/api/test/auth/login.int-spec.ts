import type { Server } from 'node:http';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { registerAccount, type TokenPair } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const EMAIL = 'ana@example.com';
const PASSWORD = 'correct-horse-1';
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TOLERANCE_MS = 5000;

describe('POST /auth/login (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function logInWith(body: object): Promise<Response> {
    return request(app.getHttpServer()).post('/auth/login').send(body);
  }

  function withoutCorrelationId(response: Response): object {
    const { correlationId, ...rest } = response.body as { correlationId: string };
    expect(correlationId).not.toBe('');
    return rest;
  }

  it('AC-02.6: returns a 15-minute access token and a refresh token, for any letter case', async () => {
    const account = await registerAccount(app, { email: EMAIL, password: PASSWORD });

    const response = await logInWith({ email: ' ANA@Example.com', password: PASSWORD });
    const now = Date.now();

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const pair = response.body as TokenPair;
    expect(Object.keys(pair).sort()).toEqual([
      'accessToken',
      'accessTokenExpiresAt',
      'refreshToken',
      'sessionExpiresAt',
      'tokenType',
    ]);
    expect(pair.tokenType).toBe('Bearer');
    expect(pair.refreshToken).toMatch(/^[\w-]{43}$/);

    const accessTokenLifetime = Date.parse(pair.accessTokenExpiresAt) - now;
    const sessionLifetime = Date.parse(pair.sessionExpiresAt) - now;
    expect(Math.abs(accessTokenLifetime - FIFTEEN_MINUTES_MS)).toBeLessThan(TOLERANCE_MS);
    expect(Math.abs(sessionLifetime - SEVEN_DAYS_MS)).toBeLessThan(TOLERANCE_MS);

    const session = await prisma.session.findFirstOrThrow();
    expect(session).toMatchObject({ userId: account.id, revokedAt: null });
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(SEVEN_DAYS_MS);
    expect(session.expiresAt.toISOString()).toBe(pair.sessionExpiresAt);
    expect(new JwtService().decode<unknown>(pair.accessToken)).toMatchObject({
      sub: account.id,
      role: 'customer',
      sid: session.id,
    });
  });

  it('AC-02.7: an unknown email and a wrong password get the same answer (SC-006)', async () => {
    await registerAccount(app, { email: EMAIL, password: PASSWORD });
    const verifyAgainstDummy = jest.spyOn(
      app.get(PasswordHasher, { strict: false }),
      'verifyAgainstDummy',
    );

    const wrongPassword = await logInWith({ email: EMAIL, password: 'wrong password' });
    expect(verifyAgainstDummy).not.toHaveBeenCalled();
    const unknownEmail = await logInWith({ email: 'nobody@example.com', password: PASSWORD });
    expect(verifyAgainstDummy).toHaveBeenCalledTimes(1);

    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(withoutCorrelationId(unknownEmail)).toEqual(withoutCorrelationId(wrongPassword));
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  it.each(['ana', 'ana@example.com\u0000', '\ud800'])(
    'AC-02.7: the malformed email %j gets that answer too',
    async (email) => {
      const response = await logInWith({ email, password: PASSWORD });

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    },
  );

  it('AC-02.6: accepts the longest password that registration accepts', async () => {
    const password = '🎫'.repeat(128);
    await registerAccount(app, { email: EMAIL, password });

    const response = await logInWith({ email: EMAIL, password });

    expect(response.status).toBe(200);
  });

  it.each([
    ['NFC', 'NFD'],
    ['NFD', 'NFC'],
  ])(
    'AC-02.6: a password registered in Unicode form %s also matches in form %s',
    async (registered, sent) => {
      const password = 'Mật khẩu của Ánh';
      await registerAccount(app, { email: EMAIL, password: password.normalize(registered) });

      const response = await logInWith({ email: EMAIL, password: password.normalize(sent) });

      expect(response.status).toBe(200);
    },
  );

  it('refuses a request without credentials as invalid', async () => {
    const response = await logInWith({});

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'email' }, { field: 'password' }],
    });
  });
});
