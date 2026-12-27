import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { refresh, registerAndLogIn } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import { expectProblem } from '../support/problem.js';

const PASSWORD = 'correct horse battery staple';
const REGISTRATIONS = 10;
const ENDED_BY_POSTGRES = /transaction timeout/;
const ENDED_BY_CLIENT = /Query read timeout/;
const LOCK_HELD_AT_MOST_MS = 20_000;
const SETTLE_WAIT_MS = 3000;
const SETTLE_POLL_MS = 50;

describe('a database that stalls inside a transaction', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let outsider: PrismaClient;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
  });

  beforeEach(async () => {
    await outsider.user.deleteMany();
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function countOpenTransactions(): Promise<number> {
    const open = await outsider.$queryRaw<unknown[]>`
      SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`;
    return open.length;
  }

  async function openTransactionsLeft(): Promise<number> {
    const deadline = performance.now() + SETTLE_WAIT_MS;
    let open = await countOpenTransactions();
    while (open > 0 && performance.now() < deadline) {
      await sleep(SETTLE_POLL_MS);
      open = await countOpenTransactions();
    }
    return open;
  }

  async function registerAccounts(): Promise<Set<string>> {
    const emails = Array.from(
      { length: REGISTRATIONS },
      (_, index) => `guest-${String(index)}@example.com`,
    );
    const responses = await Promise.all(
      emails.map(async (email) =>
        request(app.getHttpServer()).post('/auth/register').send({ email, password: PASSWORD }),
      ),
    );
    expect(responses.map(({ status }) => status)).toEqual(Array(REGISTRATIONS).fill(201));
    return new Set(emails);
  }

  async function storedEmails(): Promise<Set<string>> {
    const users = await outsider.user.findMany();
    return new Set(users.map(({ email }) => email));
  }

  it('AC-07.1: accounts are stored after a transaction waited too long for a lock', async () => {
    await outsider.$transaction(
      async (lock) => {
        await lock.$executeRaw`LOCK TABLE users`;
        const blocked = prisma.$transaction(async (tx) => tx.user.count());
        await expect(blocked).rejects.toThrow(ENDED_BY_POSTGRES);
      },
      { timeout: LOCK_HELD_AT_MOST_MS },
    );
    const open = await openTransactionsLeft();

    const emails = await registerAccounts();

    await expect(storedEmails()).resolves.toEqual(emails);
    expect(open).toBe(0);
  });

  it('AC-12.5: a refresh that waited too long for a lock keeps its token', async () => {
    const { refreshToken } = await registerAndLogIn(app, {
      email: 'ana@example.com',
      password: PASSWORD,
    });

    const late = await outsider.$transaction(
      async (lock) => {
        await lock.$queryRaw`SELECT id FROM sessions FOR UPDATE`;
        return refresh(app, refreshToken);
      },
      { timeout: LOCK_HELD_AT_MOST_MS },
    );
    const open = await openTransactionsLeft();
    const again = await refresh(app, refreshToken);

    expectProblem(late, { status: 500, code: 'INTERNAL_ERROR' });
    expect(open).toBe(0);
    expect(again.status).toBe(200);
  });

  it('AC-07.1: accounts are stored after a transaction failed with slow statements still waiting', async () => {
    let statements: PromiseSettledResult<void>[] = [];
    const failed = prisma.$transaction(async (tx) => {
      const slowStatement = async (startAfterMs: number): Promise<void> => {
        await sleep(startAfterMs);
        await tx.$queryRaw`SELECT 1 FROM pg_sleep(3)`;
      };
      void Promise.allSettled([slowStatement(0), slowStatement(50)]).then((results) => {
        statements = results;
      });
      await sleep(500);
      throw new Error('refused');
    });
    await expect(failed).rejects.toThrow('refused');
    const open = await openTransactionsLeft();

    const emails = await registerAccounts();

    expect(statements).toMatchObject([
      { status: 'fulfilled' },
      {
        status: 'rejected',
        reason: { message: expect.stringMatching(ENDED_BY_POSTGRES) as string },
      },
    ]);
    await expect(storedEmails()).resolves.toEqual(emails);
    expect(open).toBe(0);
  });

  it('AC-07.1: accounts are stored after the database froze during a transaction', async () => {
    try {
      const frozen = prisma.$transaction(async (tx) => {
        await tx.user.count();
        await database.pause();
        await tx.user.count();
      });
      await expect(frozen).rejects.toThrow(ENDED_BY_CLIENT);
    } finally {
      await database.unpause();
    }
    const open = await openTransactionsLeft();

    const emails = await registerAccounts();

    await expect(storedEmails()).resolves.toEqual(emails);
    expect(open).toBe(0);
  });
});
