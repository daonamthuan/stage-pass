import { createHash } from 'node:crypto';
import type { Server } from 'node:http';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { startApp, TEST_JWT_ACCESS_SECRET } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture, LogLine } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';

type TokenPair = components['schemas']['TokenPair'];

const EMAIL = 'ana@example.com';
const MIXED_CASE_EMAIL = 'Ana@Example.com';
const UNKNOWN_EMAIL = 'nobody@example.com';
const PASSWORD = 'correct-horse-1';
const WRONG_PASSWORD = 'wrong-horse-1';
const SHORT_PASSWORD = 'pw!';
const LONG_PASSWORD = PASSWORD.padEnd(129, '-');
const LONG_EMAIL = EMAIL.padStart(321, 'a');
const ACCENTED_PASSWORD = 'mật khẩu 1';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TOLERANCE_MS = 5000;
const REFRESH_TOKEN = /^[\w-]{43}$/;
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const INVALID_CREDENTIALS = { status: 401, code: 'INVALID_CREDENTIALS' };
const PINO_FIELDS = new Set(['level', 'time', 'pid', 'hostname', 'msg', 'correlationId']);

describe('POST /auth/login (US-08)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  const refusedAnswers: string[] = [];
  const issuedTokens: string[] = [];

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({ databaseUrl: database.url }));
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

  async function register(password = PASSWORD): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: EMAIL, password });
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function logIn(body: object): Promise<Response> {
    const response = await request(app.getHttpServer()).post('/auth/login').send(body);
    if (response.status === 200) {
      const { accessToken, refreshToken } = response.body as TokenPair;
      issuedTokens.push(accessToken, refreshToken);
    } else {
      refusedAnswers.push(response.text);
    }
    return response;
  }

  function securityEvents(response: Response): LogLine[] {
    return logs
      .linesFor(String(response.headers['x-correlation-id']))
      .filter((line) => 'event' in line)
      .map((line) =>
        Object.fromEntries(Object.entries(line).filter(([field]) => !PINO_FIELDS.has(field))),
      );
  }

  function expectTimeFromNow(time: string, milliseconds: number): void {
    expect(Math.abs(Date.parse(time) - Date.now() - milliseconds)).toBeLessThan(TOLERANCE_MS);
  }

  it('AC-08.1: answers with two tokens and their ends, for the email in any case and with spaces', async () => {
    const userId = await register();

    const response = await logIn({ email: ` ${MIXED_CASE_EMAIL} `, password: PASSWORD });

    expect(response.status).toBe(200);
    const pair = response.body as TokenPair;
    expect(pair).toEqual({
      tokenType: 'Bearer',
      accessToken: expect.any(String) as string,
      accessTokenExpiresAt: expect.any(String) as string,
      refreshToken: expect.stringMatching(REFRESH_TOKEN) as string,
      sessionExpiresAt: expect.any(String) as string,
    });
    expectTimeFromNow(pair.accessTokenExpiresAt, FIFTEEN_MINUTES_MS);
    expectTimeFromNow(pair.sessionExpiresAt, SEVEN_DAYS_MS);

    const session = await prisma.session.findFirstOrThrow();
    expect(session.userId).toBe(userId);
    expect(session.expiresAt.toISOString()).toBe(pair.sessionExpiresAt);
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(SEVEN_DAYS_MS);
    await expect(
      new JwtService().verifyAsync(pair.accessToken, {
        secret: TEST_JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
      }),
    ).resolves.toMatchObject({ sub: userId, role: 'customer', sid: session.id });
  });

  it('AC-08.1: each login starts another session and leaves the ones before it', async () => {
    await register();
    await logIn({ email: EMAIL, password: PASSWORD });
    const first = await prisma.session.findFirstOrThrow();

    await logIn({ email: EMAIL, password: PASSWORD });

    await expect(prisma.session.count()).resolves.toBe(2);
    await expect(prisma.session.findUnique({ where: { id: first.id } })).resolves.toEqual(first);
  });

  it('AC-08.2: answers every wrong login alike, after one password check each', async () => {
    await register();
    const verify = jest.spyOn(app.get(PasswordHasher, { strict: false }), 'verify');
    const attempts = [
      { email: EMAIL, password: WRONG_PASSWORD },
      { email: EMAIL, password: SHORT_PASSWORD },
      { email: UNKNOWN_EMAIL, password: PASSWORD },
    ];
    const answers = new Set<string>();

    for (const attempt of attempts) {
      verify.mockClear();
      const problem = expectProblem(await logIn(attempt), INVALID_CREDENTIALS);

      expect(verify).toHaveBeenCalledTimes(1);
      answers.add(JSON.stringify({ ...problem, correlationId: undefined }));
    }

    expect(answers.size).toBe(1);
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  it.each([
    ['no fields', {}, ['email', 'password']],
    ['empty fields', { email: '', password: '' }, ['email', 'password']],
    ['a text that is no email address', { email: 'ana@', password: PASSWORD }, ['email']],
    ['an email with a NUL character', { email: `${EMAIL}\0`, password: PASSWORD }, ['email']],
    ['a 129-character password', { email: EMAIL, password: LONG_PASSWORD }, ['password']],
    ['a 321-character email', { email: LONG_EMAIL, password: PASSWORD }, ['email']],
    [
      'a field it does not know',
      { email: EMAIL, password: PASSWORD, remember: 'forever-please' },
      ['remember'],
    ],
  ])('AC-08.3: refuses %s and names each invalid field', async (_case, body, fields) => {
    const verify = jest.spyOn(app.get(PasswordHasher, { strict: false }), 'verify');

    const response = await logIn(body);

    const { errors = [] } = expectProblem(response, INVALID);
    expect(errors.map(({ field }) => field).sort()).toEqual(fields);
    for (const value of Object.values(body).filter((sent) => sent !== '')) {
      expect(response.text).not.toContain(value);
    }
    expect(verify).not.toHaveBeenCalled();
    expect(securityEvents(response)).toEqual([]);
  });

  it.each([
    ['NFC', 'NFD'],
    ['NFD', 'NFC'],
  ])(
    'AC-08.4: a password registered in the Unicode form %s also matches in the form %s',
    async (registered, sent) => {
      await register(ACCENTED_PASSWORD.normalize(registered));

      const response = await logIn({ email: EMAIL, password: ACCENTED_PASSWORD.normalize(sent) });

      expect(response.status).toBe(200);
    },
  );

  it('AC-08.5: stores only a digest of the refresh token and forbids caches to store the answer', async () => {
    await register();

    const response = await logIn({ email: EMAIL, password: PASSWORD });

    expect(response.headers['cache-control']).toBe('no-store');
    const { accessToken, refreshToken } = response.body as TokenPair;
    const stored = await prisma.refreshToken.findMany();
    expect(stored.map(({ tokenDigest }) => tokenDigest)).toEqual([
      createHash('sha256').update(refreshToken).digest('hex'),
    ]);
    const rows = JSON.stringify([stored, await prisma.session.findMany()]);
    expect(rows).not.toContain(refreshToken);
    expect(rows).not.toContain(accessToken);
  });

  it('AC-08.6: writes exactly one event for a login that succeeds', async () => {
    const userId = await register();

    const response = await logIn({ email: EMAIL, password: PASSWORD });

    const session = await prisma.session.findFirstOrThrow();
    expect(securityEvents(response)).toEqual([
      { event: 'auth.login.succeeded', outcome: 'success', userId, sessionId: session.id },
    ]);
  });

  it('AC-08.6: writes exactly one event for a wrong password, with the account', async () => {
    const userId = await register();

    const response = await logIn({ email: EMAIL, password: WRONG_PASSWORD });

    expect(securityEvents(response)).toEqual([
      { event: 'auth.login.failed', outcome: 'failure', reason: 'wrong_password', userId },
    ]);
  });

  it('AC-08.6: writes exactly one event for an email without an account', async () => {
    const response = await logIn({ email: UNKNOWN_EMAIL, password: PASSWORD });

    expect(securityEvents(response)).toEqual([
      { event: 'auth.login.failed', outcome: 'failure', reason: 'unknown_email' },
    ]);
  });

  it('AC-08.5: stores no part of a session when the database refuses the token', async () => {
    await register();
    await prisma.$executeRaw`ALTER TABLE refresh_tokens ADD CONSTRAINT refuse_all CHECK (false) NOT VALID`;
    try {
      const response = await logIn({ email: EMAIL, password: PASSWORD });

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(securityEvents(response)).toEqual([]);
    } finally {
      await prisma.$executeRaw`ALTER TABLE refresh_tokens DROP CONSTRAINT refuse_all`;
    }

    expect(logs.rawText()).toContain('refuse_all');
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  // Runs last: it searches the log and the answers of the whole file (SC-003).
  it('AC-08.5: no log line holds a password, a token or an email address', () => {
    const passwords = [PASSWORD, WRONG_PASSWORD, SHORT_PASSWORD, LONG_PASSWORD];
    const accented = ['NFC', 'NFD'].map((form) => ACCENTED_PASSWORD.normalize(form));
    const emails = [EMAIL, MIXED_CASE_EMAIL, UNKNOWN_EMAIL, LONG_EMAIL];

    expect(issuedTokens.length).toBeGreaterThan(0);
    for (const secret of [...passwords, ...accented, ...emails, ...issuedTokens]) {
      expect(logs.rawText()).not.toContain(secret);
    }
    for (const token of issuedTokens) {
      expect(refusedAnswers.join('\n')).not.toContain(token);
    }
  });
});
