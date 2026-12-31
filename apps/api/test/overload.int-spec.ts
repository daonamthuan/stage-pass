import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';

import { Controller, type INestApplication, Post } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import request, { type Response } from 'supertest';

import { Public } from '../src/common/access/public.decorator.js';
import { POOL_MAX, PrismaService } from '../src/database/prisma.service.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { CORRELATION_HEADER } from '../src/logging/correlation-id.js';
import { startApp } from './support/app.js';
import { type Caller, createCaller, sendOrder, storedOrders } from './support/booking.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from './support/database.js';
import { createEvent } from './support/events.js';
import type { LogCapture, LogLine } from './support/log-capture.js';
import { expectProblem } from './support/problem.js';
import { createSeatedSection } from './support/seats.js';

const CUSTOMERS = 100;
const WAIT_FOR_CONNECTION_MS = 2000;
const BUSY_AT_MOST_MS = 20_000;
const LEVEL_WARN = 40;
const LEVEL_ERROR = 50;
const INTERNAL_ERROR = { status: 500, code: 'INTERNAL_ERROR' };
const SEAT_UNAVAILABLE = { status: 409, code: 'SEAT_UNAVAILABLE' };

@Controller('test')
class DatabaseController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Post('transaction')
  async runTransaction(): Promise<void> {
    await this.prisma.$transaction(async (tx) => tx.user.count());
  }

  /** Prisma runs it in a transaction of its own, as when a login stores its session. */
  @Public()
  @Post('nested-write')
  async writeNested(): Promise<void> {
    const users = { createdBy: TEST_USER_ID, updatedBy: TEST_USER_ID };
    await this.prisma.session.create({
      data: {
        userId: TEST_USER_ID,
        expiresAt: new Date(),
        ...users,
        refreshTokens: { create: { tokenDigest: 'unused', ...users } },
      },
    });
  }

  @Public()
  @Post('slow-transaction')
  async runSlowTransaction(): Promise<void> {
    await this.prisma.$transaction(async (tx) => tx.$queryRaw`SELECT 1 FROM pg_sleep(6)`);
  }
}

function expectTryAgain(response: Response): void {
  expectProblem(response, { status: 503, code: 'SERVICE_UNAVAILABLE' });
  expect(response.headers['retry-after']).toBe('2');
}

describe('an API without a free database connection (US-46)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let ana: Caller;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({
      databaseUrl: database.url,
      controllers: [DatabaseController],
    }));
    prisma = app.get(PrismaService, { strict: false });
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    ana = await createCaller(app);
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function createOrderForFreeSeat(): Promise<{ eventId: string; seatIds: string[] }> {
    const { id: eventId } = await createEvent(prisma);
    const { seats } = await createSeatedSection(prisma, { eventId, rows: [1] });
    return { eventId, seatIds: seats.map(({ id }) => id) };
  }

  async function createCustomers(count: number): Promise<Caller[]> {
    return Promise.all(Array.from({ length: count }, async () => createCaller(app)));
  }

  async function whileSeatsAreLocked(seatIds: string[], work: () => Promise<void>): Promise<void> {
    await outsider.$transaction(
      async (lock) => {
        await lock.$queryRaw`SELECT id FROM seats WHERE id = ANY(${seatIds}::uuid[]) FOR UPDATE`;
        await work();
      },
      { timeout: BUSY_AT_MOST_MS },
    );
  }

  async function whileConnectionsAreBusy(count: number, work: () => Promise<void>): Promise<void> {
    await prisma.$transaction(
      async (tx) => {
        // Otherwise Postgres ends it after 4 seconds, and on a slow machine `work` gets a connection.
        await tx.$executeRaw`SET LOCAL transaction_timeout = 0`;
        await (count > 1 ? whileConnectionsAreBusy(count - 1, work) : work());
      },
      { timeout: BUSY_AT_MOST_MS },
    );
  }

  async function causesOf(response: Response): Promise<LogLine[]> {
    const correlationId = String(response.headers[CORRELATION_HEADER]);
    expect(await logs.requestLinesFor(correlationId)).toHaveLength(1);
    return logs.linesFor(correlationId).filter((line) => !('responseTime' in line));
  }

  async function expectLoggedAsError(response: Response): Promise<void> {
    await expect(causesOf(response)).resolves.toMatchObject([{ level: LEVEL_ERROR }]);
  }

  it('AC-46.1: answers 503 after 2 seconds, whatever the request does with the database', async () => {
    const order = await createOrderForFreeSeat();
    const server = app.getHttpServer();

    await whileConnectionsAreBusy(POOL_MAX, async () => {
      const startedAt = performance.now();
      const answers = [
        async () => request(server).get('/events'),
        async () => sendOrder(app, order, ana.accessToken),
        async () => request(server).post('/test/transaction'),
        async () => request(server).post('/test/nested-write'),
      ].map(async (send) => {
        const response = await send();
        return { response, waitedMs: performance.now() - startedAt };
      });

      for (const { response, waitedMs } of await Promise.all(answers)) {
        expectTryAgain(response);
        expect(waitedMs).toBeGreaterThanOrEqual(WAIT_FOR_CONNECTION_MS);
      }
    });
  });

  it('AC-46.1: answers 503 when the database does not react to a new connection', async () => {
    await database.pause();
    let frozenApp: INestApplication<Server> | undefined;
    try {
      ({ app: frozenApp } = await startApp({
        databaseUrl: database.url,
        controllers: [DatabaseController],
      }));
      const server = frozenApp.getHttpServer();

      const query = await request(server).get('/events');
      const transaction = await request(server).post('/test/transaction');

      expect([query.status, transaction.status]).toEqual([503, 503]);
      expectTryAgain(query);
      expectTryAgain(transaction);
    } finally {
      await database.unpause();
      await frozenApp?.close();
    }
  });

  it('AC-46.2: grants the same hold when it is sent again, and stores one order', async () => {
    const order = await createOrderForFreeSeat();

    await whileConnectionsAreBusy(POOL_MAX, async () => {
      expectTryAgain(await sendOrder(app, order, ana.accessToken));
    });
    const again = await sendOrder(app, order, ana.accessToken);

    expect(again.status).toBe(201);
    await expect(storedOrders(prisma, order.eventId)).resolves.toMatchObject([
      { customerId: ana.userId },
    ]);
  });

  it('AC-46.3: of 100 customers who overload the API for one seat, one gets it and nobody a 500', async () => {
    const order = await createOrderForFreeSeat();
    const customers = await createCustomers(CUSTOMERS);
    let answers: Promise<Response>[] = [];

    await whileSeatsAreLocked(order.seatIds, async () => {
      answers = customers.map(async ({ accessToken }) => sendOrder(app, order, accessToken));
      // Nobody can get an answer about the locked seat, so the first one is a 503.
      await Promise.race(answers);
    });
    const responses = await Promise.all(answers);

    const withStatus = (status: number): Response[] =>
      responses.filter((response) => response.status === status);
    const refused = withStatus(409);
    const turnedAway = withStatus(503);
    expect(withStatus(201)).toHaveLength(1);
    expect(turnedAway.length).toBeGreaterThan(0);
    expect(refused.length + turnedAway.length).toBe(CUSTOMERS - 1);
    refused.forEach((response) => expectProblem(response, SEAT_UNAVAILABLE));
    turnedAway.forEach(expectTryAgain);
    await expect(storedOrders(prisma, order.eventId)).resolves.toHaveLength(1);
  });

  it('AC-46.4: logs the cause once, as a warning with the correlation ID', async () => {
    const correlationId = randomUUID();

    await whileConnectionsAreBusy(POOL_MAX, async () => {
      const response = await request(app.getHttpServer())
        .get('/events')
        .set(CORRELATION_HEADER, correlationId);

      expectTryAgain(response);
      await expect(causesOf(response)).resolves.toMatchObject([
        {
          level: LEVEL_WARN,
          msg: 'No database connection in time',
          err: { message: 'timeout exceeded when trying to connect' },
        },
      ]);
    });

    const levels = logs.linesFor(correlationId).map(({ level }) => Number(level));
    expect(Math.max(...levels)).toBe(LEVEL_WARN);
  });

  it('AC-46.5: answers 500 when a transaction got its connection and took too long', async () => {
    const response = await request(app.getHttpServer()).post('/test/slow-transaction');

    expectProblem(response, INTERNAL_ERROR);
    expect(response.headers).not.toHaveProperty('retry-after');
    await expectLoggedAsError(response);
  });

  it('AC-46.5: answers 500 when the database refuses the connection', async () => {
    const { app: unreachableApp } = await startApp();
    try {
      const response = await request(unreachableApp.getHttpServer()).get('/events');

      expectProblem(response, INTERNAL_ERROR);
      expect(response.headers).not.toHaveProperty('retry-after');
      await expectLoggedAsError(response);
    } finally {
      await unreachableApp.close();
    }
  });
});
