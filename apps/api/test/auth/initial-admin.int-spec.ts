import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

import type { InitialAdminConfig } from '../../src/config/env.schema.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { User } from '../../src/generated/prisma/client.js';
import { type Credentials, logIn, registerAccount } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture, LogLine } from '../support/log-capture.js';

const WARN = 40;
const ADMIN: InitialAdminConfig = { email: 'admin@example.com', password: 'first-password' };

describe('initial admin (US-02)', () => {
  let database: TestDatabase;
  let runningApps: INestApplication<Server>[] = [];
  let logs: LogCapture | undefined;

  beforeAll(async () => {
    database = await startDatabase();
  });

  afterEach(async () => {
    await runningApps[0]?.get(PrismaService, { strict: false }).user.deleteMany();
    await Promise.all(runningApps.map(async (app) => app.close()));
    runningApps = [];
  });

  afterAll(async () => {
    await database.stop();
  });

  async function start(initialAdmin?: InitialAdminConfig): Promise<INestApplication<Server>> {
    const started = await startApp({
      databaseUrl: database.url,
      ...(initialAdmin !== undefined && { initialAdmin }),
    });
    runningApps.push(started.app);
    // Every later app logs to the first one's capture (support/app.ts).
    logs ??= started.logs;
    return started.app;
  }

  function warnings(): LogLine[] {
    return (logs?.lines() ?? []).filter((line) => line.level === WARN);
  }

  async function usersOf(app: INestApplication<Server>): Promise<User[]> {
    return app.get(PrismaService, { strict: false }).user.findMany();
  }

  async function loginStatus(
    app: INestApplication<Server>,
    credentials: Credentials,
  ): Promise<number> {
    return (await request(app.getHttpServer()).post('/auth/login').send(credentials)).status;
  }

  it('AC-02.18: starting on an empty database creates the admin, who can log in', async () => {
    const app = await start({ ...ADMIN, email: ' Admin@Example.com ' });

    const { accessToken } = await logIn(app, ADMIN);
    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(me.body).toMatchObject({ email: ADMIN.email, role: 'admin' });
    await expect(usersOf(app)).resolves.toHaveLength(1);
  });

  it('AC-02.19: starting again with another password changes nothing', async () => {
    const created = await usersOf(await start(ADMIN));
    const warningsBefore = warnings();

    const restarted = await start({ ...ADMIN, password: 'second-password' });

    expect(created).toHaveLength(1);
    expect(warnings()).toEqual(warningsBefore);
    await expect(usersOf(restarted)).resolves.toEqual(created);
    await expect(loginStatus(restarted, ADMIN)).resolves.toBe(200);
    await expect(loginStatus(restarted, { ...ADMIN, password: 'second-password' })).resolves.toBe(
      401,
    );
  });

  it('AC-02.19: a customer who already has the configured email stays a customer', async () => {
    const customer = { email: ADMIN.email, password: 'customer-password' };
    const app = await start();
    await registerAccount(app, customer);
    const before = await usersOf(app);
    const warningsBefore = warnings();

    const restarted = await start(ADMIN);

    const newWarnings = warnings().slice(warningsBefore.length);
    expect(newWarnings).toMatchObject([
      { msg: expect.stringContaining('initial admin') as string },
    ]);
    expect(JSON.stringify(newWarnings)).not.toContain(ADMIN.email);
    expect(before).toMatchObject([{ role: 'customer' }]);
    await expect(usersOf(restarted)).resolves.toEqual(before);
    await expect(loginStatus(restarted, customer)).resolves.toBe(200);
  });

  it('FR-016: creates no account when no admin is configured', async () => {
    await expect(usersOf(await start())).resolves.toEqual([]);
  });
});
