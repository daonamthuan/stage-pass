import type { Server } from 'node:http';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import argon2 from 'argon2';
import { PinoLogger } from 'nestjs-pino';
import request, { type Response } from 'supertest';

import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';

const EMAIL = 'ana@example.com';
const PASSWORD = 'correct horse battery staple';
const SHORT_PASSWORD = 'hunter2';
const LONG_PASSWORD = SHORT_PASSWORD.padEnd(129, '-');
const HUGE_TEXT = SHORT_PASSWORD.padEnd(10_000, '-');
const ACCENTED_PASSWORD = 'mật khẩu 1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PARALLEL_REGISTRATIONS = 20;
const EMAIL_TAKEN = { status: 409, code: 'EMAIL_ALREADY_REGISTERED' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };

describe('POST /auth/register (US-07)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  const answers: string[] = [];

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

  async function register(body: object): Promise<Response> {
    const response = await request(app.getHttpServer()).post('/auth/register').send(body);
    answers.push(response.text);
    return response;
  }

  function invalidFields(response: Response): string[] {
    const { errors = [] } = expectProblem(response, INVALID);
    return errors.map(({ field }) => field).sort();
  }

  it('AC-07.1: creates a customer account and answers with nothing but the account', async () => {
    const response = await register({ email: EMAIL, password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.stringMatching(UUID) as string,
      email: EMAIL,
      role: 'customer',
    });
    await expect(prisma.user.findMany()).resolves.toMatchObject([response.body]);
  });

  it.each([EMAIL, ' Ana@Example.com', '\tANA@EXAMPLE.COM \n'])(
    'AC-07.2: refuses %j when the address has an account, and leaves that account alone',
    async (email) => {
      await register({ email: EMAIL, password: PASSWORD });
      const before = await prisma.user.findMany();

      expectProblem(await register({ email, password: 'another password' }), EMAIL_TAKEN);

      expect(before).toHaveLength(1);
      await expect(prisma.user.findMany()).resolves.toEqual(before);
    },
  );

  it.each([
    ['an invalid email', { email: 'not-an-address', password: PASSWORD }, ['email']],
    ['a 7-character password', { email: EMAIL, password: SHORT_PASSWORD }, ['password']],
    ['a 129-character password', { email: EMAIL, password: LONG_PASSWORD }, ['password']],
    ['10,000 characters', { email: HUGE_TEXT, password: HUGE_TEXT }, ['email', 'password']],
    ['no email', { password: PASSWORD }, ['email']],
    ['no password', { email: EMAIL }, ['password']],
    ['no fields at all', {}, ['email', 'password']],
  ])('AC-07.3: refuses %s and names each invalid field', async (_case, body, fields) => {
    const hash = jest.spyOn(app.get(PasswordHasher, { strict: false }), 'hash');

    const response = await register(body);

    expect(invalidFields(response)).toEqual(fields);
    for (const value of Object.values(body)) {
      expect(response.text).not.toContain(value);
    }
    expect(hash).not.toHaveBeenCalled();
    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it('AC-07.3: does not mention that the email is taken when another field is invalid', async () => {
    await register({ email: EMAIL, password: PASSWORD });

    const response = await register({ email: EMAIL, password: SHORT_PASSWORD });

    expect(invalidFields(response)).toEqual(['password']);
  });

  it('AC-07.4: refuses a role in the request and names the field', async () => {
    const response = await register({ email: EMAIL, password: PASSWORD, role: 'admin' });

    expect(invalidFields(response)).toEqual(['role']);
    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it('AC-07.5: stores two different salted hashes for one password', async () => {
    await register({ email: EMAIL, password: PASSWORD });
    await register({ email: 'binh@example.com', password: PASSWORD });

    const hashes = (await prisma.user.findMany()).map((user) => user.password);

    expect(new Set(hashes).size).toBe(2);
    for (const hash of hashes) {
      expect(hash).toMatch(/^\$argon2id\$/);
      expect(hash).not.toContain(PASSWORD);
    }
  });

  it('AC-07.6: exactly one of 20 registrations at the same moment succeeds', async () => {
    const responses = await Promise.all(
      Array.from({ length: PARALLEL_REGISTRATIONS }, async () =>
        register({ email: EMAIL, password: PASSWORD }),
      ),
    );

    const refused = responses.filter(({ status }) => status !== 201);
    expect(refused).toHaveLength(PARALLEL_REGISTRATIONS - 1);
    for (const response of refused) {
      expectProblem(response, EMAIL_TAKEN);
    }
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it.each(['NFC', 'NFD'])(
    'AC-07.7: a password sent in the Unicode form %s is stored as the same password',
    async (form) => {
      await register({ email: EMAIL, password: ACCENTED_PASSWORD.normalize(form) });

      const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });

      await expect(argon2.verify(user.password, ACCENTED_PASSWORD.normalize('NFC'))).resolves.toBe(
        true,
      );
    },
  );

  it('AC-07.5: the logger of the API hides credentials in headers and fields', async () => {
    const correlationId = 'credentials';
    await request(app.getHttpServer())
      .post('/auth/register')
      .set('X-Correlation-Id', correlationId)
      .set('Authorization', 'Bearer s3cret')
      .set('Cookie', 's3cret');
    const logger = await app.resolve(PinoLogger);
    logger.info({ password: 's3cret', user: { password: 's3cret' } }, 'Logged by mistake');

    await expect(logs.requestLinesFor(correlationId)).resolves.toHaveLength(1);
    expect(logs.rawText()).toContain('Logged by mistake');
    expect(logs.rawText()).not.toContain('s3cret');
  });

  // Keep this test last: it searches the log of all tests above it for secrets.
  it('AC-07.5: no log line or answer holds a password or a hash, also when the database refuses the account', async () => {
    const email = 'refused@example.com';
    await prisma.$executeRaw`ALTER TABLE users ADD CONSTRAINT refuse_one CHECK (email <> 'refused@example.com')`;
    try {
      expectProblem(await register({ email, password: PASSWORD }), {
        status: 500,
        code: 'INTERNAL_ERROR',
      });
    } finally {
      await prisma.$executeRaw`ALTER TABLE users DROP CONSTRAINT refuse_one`;
    }

    expect(logs.rawText()).toContain('refuse_one');
    expect(logs.rawText()).not.toContain(email);
    const written = [logs.rawText(), ...answers].join('\n');
    const accented = ['NFC', 'NFD'].map((form) => ACCENTED_PASSWORD.normalize(form));
    for (const secret of [PASSWORD, SHORT_PASSWORD, ...accented, '$argon2']) {
      expect(written).not.toContain(secret);
    }
  });
});
