import type { Server } from 'node:http';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';

import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { registerAccount } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';

const EMAIL = 'ana@example.com';
const PASSWORD = 'correct horse battery staple';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PARALLEL_REGISTRATIONS = 20;

describe('POST /auth/register (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;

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
    return request(app.getHttpServer()).post('/auth/register').send(body);
  }

  function invalidFields(response: Response): string[] {
    const { errors } = response.body as { errors: { field: string }[] };
    return errors.map((error) => error.field).sort();
  }

  it('AC-02.1: creates a customer account, without tokens or a session', async () => {
    const response = await register({ email: EMAIL, password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.stringMatching(UUID) as string,
      email: EMAIL,
      role: 'customer',
    });
    await expect(prisma.user.findMany()).resolves.toMatchObject([response.body]);
    await expect(prisma.session.count()).resolves.toBe(0);
  });

  it('AC-02.2: refuses an email that differs only in case or surrounding spaces', async () => {
    await registerAccount(app, { email: EMAIL, password: PASSWORD });

    const response = await register({ email: ' Ana@Example.com ', password: 'another password' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it('AC-02.2: exactly one of 20 parallel registrations of one email succeeds (SC-005)', async () => {
    const responses = await Promise.all(
      Array.from({ length: PARALLEL_REGISTRATIONS }, async () =>
        register({ email: EMAIL, password: PASSWORD }),
      ),
    );

    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(PARALLEL_REGISTRATIONS - 1);
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it.each([
    ['a malformed email', { email: 'ana', password: PASSWORD }, ['email']],
    ['a 7-character password', { email: EMAIL, password: 'a'.repeat(7) }, ['password']],
    ['a 129-character password', { email: EMAIL, password: 'a'.repeat(129) }, ['password']],
    ['a 10,000-character password', { email: EMAIL, password: 'a'.repeat(10_000) }, ['password']],
    ['no email', { password: PASSWORD }, ['email']],
    ['no password', { email: EMAIL }, ['password']],
    ['no fields at all', {}, ['email', 'password']],
  ])('AC-02.3: refuses %s, naming each invalid field', async (_case, body, fields) => {
    const hash = jest.spyOn(app.get(PasswordHasher, { strict: false }), 'hash');

    const response = await register(body);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(invalidFields(response)).toEqual(fields);
    expect(hash).not.toHaveBeenCalled();
    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it('AC-02.4: refuses a role in the request, naming the field', async () => {
    const response = await register({ email: EMAIL, password: PASSWORD, role: 'admin' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(invalidFields(response)).toEqual(['role']);
    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it('AC-02.5: stores salted hashes and never logs or returns the password', async () => {
    const first = await register({ email: EMAIL, password: PASSWORD });
    const second = await register({ email: 'binh@example.com', password: PASSWORD });
    const completionLines = await logs.completionLinesFor(
      String(second.headers['x-correlation-id']),
    );

    const hashes = (await prisma.user.findMany()).map((user) => user.passwordHash);
    expect(hashes).toHaveLength(2);
    expect(new Set(hashes).size).toBe(2);
    for (const hash of hashes) {
      expect(hash).toMatch(/^\$argon2id\$/);
      expect(hash).not.toContain(PASSWORD);
    }
    expect(completionLines).toHaveLength(1);
    expect(logs.rawText()).not.toContain(PASSWORD);
    expect(first.text + second.text).not.toMatch(/password|argon2/i);
  });

  it('AC-02.5: a database error that quotes the row does not put it in the logs', async () => {
    const email = 'refused@example.com';
    await prisma.$executeRaw`ALTER TABLE users ADD CONSTRAINT refuse_one CHECK (email <> 'refused@example.com')`;
    try {
      const response = await register({ email, password: PASSWORD });

      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
    } finally {
      await prisma.$executeRaw`ALTER TABLE users DROP CONSTRAINT refuse_one`;
    }
    expect(logs.rawText()).toContain('refuse_one');
    expect(logs.rawText()).not.toContain(email);
    expect(logs.rawText()).not.toContain('$argon2id$');
  });
});
