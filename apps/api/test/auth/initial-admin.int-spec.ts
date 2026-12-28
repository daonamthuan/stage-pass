import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';

import type { InitialAdmin } from '../../src/config/env.schema.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { User } from '../../src/generated/prisma/client.js';
import { logIn, registerAndLogIn } from '../support/accounts.js';
import { startApp, type StartAppOptions } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture, LogLine } from '../support/log-capture.js';

const INFO = 30;
const WARN = 40;
const ERROR = 50;

const ADMIN: InitialAdmin = { email: 'admin@example.com', password: 'first-password' };
const CONFIGURED_EMAIL = ' Admin@Example.com ';
const OTHER_EMAIL = 'second-admin@example.com';
const OTHER_PASSWORD = 'other-password';
const INSTANCES = 5;

describe('initial admin (US-11)', () => {
  let database: TestDatabase;
  let observer: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let earlierLines = 0;
  let started: INestApplication<Server>[] = [];

  beforeAll(async () => {
    database = await startDatabase();
    ({ app: observer, logs } = await startApp({ databaseUrl: database.url }));
    prisma = observer.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    earlierLines = logs.lines().length;
  });

  afterEach(async () => {
    await Promise.all(started.map(async (app) => app.close()));
    started = [];
  });

  afterAll(async () => {
    await observer.close();
    await database.stop();
  });

  async function start(options: StartAppOptions): Promise<INestApplication<Server>> {
    const { app } = await startApp(options);
    started.push(app);
    return app;
  }

  async function startWith(initialAdmin: InitialAdmin): Promise<INestApplication<Server>> {
    return start({ databaseUrl: database.url, initialAdmin });
  }

  async function users(): Promise<User[]> {
    return prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async function roleAtLogin(
    app: INestApplication<Server>,
    credentials: InitialAdmin,
  ): Promise<unknown> {
    const { accessToken } = await logIn(app, credentials);
    return new JwtService().decode<{ role: unknown }>(accessToken).role;
  }

  function newLines(): LogLine[] {
    return logs.lines().slice(earlierLines);
  }

  function adminLines(): LogLine[] {
    return newLines().filter(({ msg }) => /initial admin/i.test(String(msg)));
  }

  function problemLines(): LogLine[] {
    return newLines().filter(({ level }) => Number(level) >= WARN);
  }

  it('AC-11.1: creates the admin, who can log in at once', async () => {
    const app = await startWith({ ...ADMIN, email: CONFIGURED_EMAIL });

    await expect(roleAtLogin(app, ADMIN)).resolves.toBe('admin');
    await expect(users()).resolves.toMatchObject([{ email: ADMIN.email, role: 'admin' }]);
    expect(adminLines()).toMatchObject([{ level: INFO, msg: 'Initial admin created' }]);
  });

  it('AC-42.4: the first admin is created by itself', async () => {
    await startWith(ADMIN);

    const [admin] = await users();
    expect(admin).toMatchObject({ createdBy: admin?.id, updatedBy: admin?.id });
    expect(admin?.id).toEqual(expect.any(String));
  });

  it('AC-11.2: a later start with another password changes nothing', async () => {
    await startWith(ADMIN);
    const created = await users();
    earlierLines = logs.lines().length;

    const restarted = await startWith({ ...ADMIN, password: OTHER_PASSWORD });

    expect(created).toHaveLength(1);
    await expect(users()).resolves.toEqual(created);
    expect(adminLines()).toEqual([]);
    expect(problemLines()).toEqual([]);
    await expect(roleAtLogin(restarted, ADMIN)).resolves.toBe('admin');
    await request(restarted.getHttpServer())
      .post('/auth/login')
      .send({ ...ADMIN, password: OTHER_PASSWORD })
      .expect(401);
  });

  it('AC-11.2: another configured email creates another admin and leaves the first one', async () => {
    await startWith(ADMIN);
    const [first] = await users();

    await startWith({ email: OTHER_EMAIL, password: OTHER_PASSWORD });

    await expect(users()).resolves.toEqual([
      first,
      expect.objectContaining({ email: OTHER_EMAIL, role: 'admin' }),
    ]);
  });

  it('AC-11.3: a customer with the configured email stays a customer', async () => {
    const customer = { email: ADMIN.email, password: OTHER_PASSWORD };
    await registerAndLogIn(observer, customer);
    const registered = await users();

    const app = await startWith(ADMIN);

    await expect(users()).resolves.toEqual(registered);
    expect(adminLines()).toMatchObject([
      {
        level: WARN,
        msg: 'The account of the initial admin is not an admin and was not changed',
      },
    ]);
    expect(problemLines()).toHaveLength(1);
    await expect(roleAtLogin(app, customer)).resolves.toBe('customer');
  });

  it('AC-11.4: instances that start together create one admin without a warning', async () => {
    await Promise.all(Array.from({ length: INSTANCES }, async () => startWith(ADMIN)));

    await expect(users()).resolves.toMatchObject([{ email: ADMIN.email, role: 'admin' }]);
    expect(adminLines()).toMatchObject([{ level: INFO, msg: 'Initial admin created' }]);
    expect(problemLines()).toEqual([]);
  });

  it('AC-11.5: starts without a database, and creates the admin at the next start', async () => {
    const withoutDatabase = await start({ initialAdmin: ADMIN });

    await request(withoutDatabase.getHttpServer()).get('/health/live').expect(200);
    expect(adminLines()).toMatchObject([
      {
        level: ERROR,
        msg: 'The initial admin could not be checked; a restart will try again',
      },
    ]);
    await expect(users()).resolves.toEqual([]);

    const restarted = await startWith(ADMIN);

    await expect(roleAtLogin(restarted, ADMIN)).resolves.toBe('admin');
  });

  it('AC-11.6: creates no account when no admin is configured', async () => {
    const app = await start({ databaseUrl: database.url });

    await request(app.getHttpServer()).get('/health/ready').expect(200);
    await expect(users()).resolves.toEqual([]);
    expect(adminLines()).toEqual([]);
  });

  it('AC-11.6: keeps the admin of an earlier start once the variables are gone', async () => {
    await startWith(ADMIN);
    const created = await users();

    const app = await start({ databaseUrl: database.url });

    await expect(users()).resolves.toEqual(created);
    await expect(roleAtLogin(app, ADMIN)).resolves.toBe('admin');
  });

  it('AC-11.1: after all tests above, no log line holds an email address, a password or a hash', async () => {
    const secrets = [
      ADMIN.email,
      CONFIGURED_EMAIL.trim(),
      OTHER_EMAIL,
      ADMIN.password,
      OTHER_PASSWORD,
      '$argon2',
    ];

    await startWith(ADMIN);

    expect(adminLines()).toHaveLength(1);
    for (const secret of secrets) {
      expect(logs.rawText()).not.toContain(secret);
    }
  });
});
