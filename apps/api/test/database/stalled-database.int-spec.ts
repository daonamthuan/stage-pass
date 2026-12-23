import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import {
  type Credentials,
  refresh,
  registerAccount,
  registerAndLogIn,
} from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import { pauseContainer, unpauseContainer } from '../support/docker.js';

const ANA: Credentials = { email: 'ana@example.com', password: 'correct-horse-1' };
const BEN: Credentials = { email: 'ben@example.com', password: 'correct-horse-2' };
const LOCK_HELD_AT_MOST_MS = 20_000;
const SETTLE_WAIT_MS = 3000;
const SETTLE_POLL_MS = 50;

describe('a database that stalls inside a transaction', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  /** Connects without the API's pool or its time limits. */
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

  async function waitUntilNoTransactionIsOpen(): Promise<void> {
    const deadline = performance.now() + SETTLE_WAIT_MS;
    while (performance.now() < deadline) {
      const open = await outsider.$queryRaw<unknown[]>`
        SELECT pid FROM pg_stat_activity
        WHERE datname = current_database() AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`;
      if (open.length === 0) {
        return;
      }
      await sleep(SETTLE_POLL_MS);
    }
    throw new Error('The API left a transaction open.');
  }

  async function expectRegistrationIsSaved(): Promise<void> {
    const { id } = await registerAccount(app, BEN);
    await expect(outsider.user.findUnique({ where: { id } })).resolves.not.toBeNull();
  }

  it('AC-02.20: a refresh that waits too long for a lock keeps its token and leaves no transaction open', async () => {
    const { tokens } = await registerAndLogIn(app, ANA);

    const failed = await outsider.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM sessions FOR UPDATE`;
        return refresh(app, tokens.refreshToken);
      },
      { timeout: LOCK_HELD_AT_MOST_MS },
    );

    expect(failed.status).toBe(500);
    await waitUntilNoTransactionIsOpen();
    await expectRegistrationIsSaved();
    expect((await refresh(app, tokens.refreshToken)).status).toBe(200);
  });

  it('AC-02.1: a registration is saved after the database froze during another transaction', async () => {
    try {
      const frozen = prisma.$transaction(async (tx) => {
        await tx.user.count();
        await pauseContainer(database.containerId);
        await tx.user.count();
      });
      await expect(frozen).rejects.toThrow();
    } finally {
      await unpauseContainer(database.containerId);
    }

    await waitUntilNoTransactionIsOpen();
    await expectRegistrationIsSaved();
  });
});
