import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

type TokenPair = components['schemas']['TokenPair'];

const ACCOUNT = { email: 'ana@example.com', password: 'correct-horse-1' };

describe('a database that is not set to UTC', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  /** Connects without the settings of the API. */
  let outsider: PrismaClient;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    await outsider.$executeRaw`ALTER ROLE CURRENT_USER SET timezone TO 'Asia/Ho_Chi_Minh'`;
    // Only connections that start later get this setting.
    await outsider.$disconnect();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function logInToNewAccount(): Promise<TokenPair> {
    await request(app.getHttpServer()).post('/auth/register').send(ACCOUNT);
    const response = await request(app.getHttpServer()).post('/auth/login').send(ACCOUNT);
    expect(response.status).toBe(200);
    return response.body as TokenPair;
  }

  it('AC-08.1: a session ends for Postgres when the login says it does', async () => {
    const { sessionExpiresAt } = await logInToNewAccount();

    const sessions = await prisma.$queryRaw`
      SELECT (extract(epoch FROM expires_at) * 1000)::float8 AS "expiresAtMs" FROM sessions`;

    expect(sessions).toEqual([{ expiresAtMs: Date.parse(sessionExpiresAt) }]);
  });

  it('AC-08.1: the API reads the end of a session as the moment that Postgres stored', async () => {
    await logInToNewAccount();
    await prisma.$executeRaw`UPDATE sessions SET expires_at = to_timestamp(0)`;

    const session = await prisma.session.findFirstOrThrow();

    expect(session.expiresAt).toEqual(new Date(0));
  });

  it('AC-08.1: a connection without the settings of the API is not in UTC (control)', async () => {
    const settings = await outsider.$queryRaw`SELECT current_setting('TimeZone') AS "timeZone"`;

    expect(settings).toEqual([{ timeZone: 'Asia/Ho_Chi_Minh' }]);
  });
});
