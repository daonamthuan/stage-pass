import { execFile } from 'node:child_process';
import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { components } from '@stagepass/contracts';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';
import {
  POOL_CONNECTION_TIMEOUT_MS,
  POOL_MAX,
  PrismaService,
  QUERY_TIMEOUT_MS,
} from '../src/database/prisma.service.js';

// User Story 2: liveness and readiness against a real, disposable Postgres (spec AC-01.6,
// AC-01.7, AC-01.17, AC-01.23). Tests that need the database down call `stopDatabase()`,
// so each one also works when run on its own with `-t`.

type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

const POSTGRES_IMAGE = 'postgres:18-alpine';
const FAST_RESPONSE_MS = 1000; // SC-005: health checks answer within 1 s
const DOWN_RESPONSE_MS = 5000; // SC-005: readiness reports a dead database within 5 s
const READINESS_ERRORS = ['unreachable', 'timeout'];
const TIMER_SLACK_MS = 1000; // scheduling slack when timing a query timeout
// Long enough for a free connection to be handed out, and past the pool's 2 s wait for one.
const HOLD_WITHIN_MS = POOL_CONNECTION_TIMEOUT_MS + TIMER_SLACK_MS;

const execFileAsync = promisify(execFile);

/**
 * Opens `count` transactions at once. Each holds its own pool connection until all `count` hold
 * one, so a pool with a connection still checked out cannot satisfy it. Resolves with how many
 * held a connection at the same time within `withinMs`, after letting every transaction end.
 */
async function connectionsHeldAtOnce(
  prisma: PrismaService,
  count: number,
  withinMs: number,
): Promise<number> {
  let holding = 0;
  let onAllHolding = (): void => undefined;
  const allHolding = new Promise<void>((resolve) => {
    onAllHolding = resolve;
  });
  let releaseAll = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    releaseAll = resolve;
  });
  const transactions = Array.from({ length: count }, async () =>
    prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1`;
        holding += 1;
        if (holding === count) {
          onAllHolding();
        }
        await released;
      },
      { maxWait: withinMs, timeout: withinMs + TIMER_SLACK_MS },
    ),
  );
  const giveUp = new AbortController();
  try {
    await Promise.race([allHolding, sleep(withinMs, undefined, { signal: giveUp.signal })]);
    return holding;
  } finally {
    giveUp.abort();
    releaseAll();
    await Promise.allSettled(transactions);
  }
}

async function isListedByDocker(containerId: string): Promise<boolean> {
  const { stdout } = await execFileAsync('docker', [
    'ps',
    '--all',
    '--quiet',
    '--no-trunc',
    '--filter',
    `id=${containerId}`,
  ]);
  return stdout.trim() !== '';
}

/** Identifies one Postgres cluster: set once by initdb, so no other database shares it. */
const CLUSTER_ID_SQL = 'SELECT system_identifier FROM pg_control_system()';
// The API side runs the same query as a tagged template (SEC-DB-001), in beforeAll.

/** The API's config accepts only `postgresql://`; Testcontainers builds a `postgres://` URL. */
function toDatabaseUrl(container: StartedPostgreSqlContainer): string {
  return container.getConnectionUri().replace(/^postgres:/, 'postgresql:');
}

/** The cluster ID as the container itself reports it, read through psql inside it. */
async function clusterIdInside(container: StartedPostgreSqlContainer): Promise<string> {
  const result = await container.exec([
    'psql',
    '-U',
    container.getUsername(),
    '-d',
    container.getDatabase(),
    '-tAc',
    CLUSTER_ID_SQL,
  ]);
  return result.output.trim();
}

describe('health checks (US-02)', () => {
  let container: StartedPostgreSqlContainer;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let apiClusterId: string;
  let containerClusterId: string;
  let didDockerListContainer = false;
  let isDatabaseStopped = false;

  async function stopDatabase(): Promise<void> {
    if (!isDatabaseStopped) {
      await container.stop({ remove: true });
      isDatabaseStopped = true;
    }
  }

  async function timedGet(path: string): Promise<{ response: request.Response; ms: number }> {
    const startedAt = performance.now();
    const response = await request(app.getHttpServer()).get(path);
    return { response, ms: performance.now() - startedAt };
  }

  beforeAll(async () => {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    didDockerListContainer = await isListedByDocker(container.getId());
    process.env.DATABASE_URL = toDatabaseUrl(container);
    process.env.LOG_LEVEL = 'fatal';
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    // Read while the database is up, for AC-01.17.
    const rows = await prisma.$queryRaw<
      { clusterId: string }[]
    >`SELECT system_identifier::text AS "clusterId" FROM pg_control_system()`;
    apiClusterId = rows[0]?.clusterId ?? '';
    containerClusterId = await clusterIdInside(container);
  });

  afterAll(async () => {
    await app.close();
    await stopDatabase();
  });

  it('AC-01.6: readiness reports ready and the database up, within 1 s', async () => {
    const { response, ms } = await timedGet('/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toEqual<ReadinessResponse>({
      status: 'ready',
      checks: { database: { status: 'up' } },
    });
    expect(ms).toBeLessThan(FAST_RESPONSE_MS);
  });

  it('FR-008: queries that outlive the pool query timeout fail and give back every connection', async () => {
    const startedAt = performance.now();

    // One hung query per pool connection: pg_sleep(10) never answers within the 5 s query
    // timeout, like a connection that stops responding. Together they hold the whole pool.
    const hung = Array.from(
      { length: POOL_MAX },
      async () => prisma.$queryRaw`SELECT pg_sleep(10)`,
    );
    const results = await Promise.allSettled(hung);

    expect(results.map((result) => result.status)).toEqual(Array(POOL_MAX).fill('rejected'));
    const ms = performance.now() - startedAt;
    expect(ms).toBeGreaterThanOrEqual(QUERY_TIMEOUT_MS - TIMER_SLACK_MS);
    expect(ms).toBeLessThan(QUERY_TIMEOUT_MS + TIMER_SLACK_MS);
    // Every connection came back: all of them can be held at the same time again. One still
    // checked out would leave the last transaction waiting until the pool gives up.
    expect(await connectionsHeldAtOnce(prisma, POOL_MAX, HOLD_WITHIN_MS)).toBe(POOL_MAX);
  });

  it('AC-01.7: readiness returns 503 and names the database when it is down, within 5 s', async () => {
    await stopDatabase();

    const { response, ms } = await timedGet('/health/ready');

    expect(response.status).toBe(503);
    const body = response.body as ReadinessResponse;
    // Exact shape apart from `error`, which must be present and one of its enum values.
    const { error, ...database } = body.checks.database;
    expect({ ...body, checks: { database } }).toEqual<ReadinessResponse>({
      status: 'not_ready',
      checks: { database: { status: 'down' } },
    });
    expect(READINESS_ERRORS).toContain(error);
    expect(ms).toBeLessThan(DOWN_RESPONSE_MS);
  });

  it('AC-01.23: liveness still reports up while the database is down, within 1 s', async () => {
    await stopDatabase();
    const queryRaw = jest.spyOn(prisma, '$queryRaw');

    const { response, ms } = await timedGet('/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual<LivenessResponse>({ status: 'up' });
    expect(ms).toBeLessThan(FAST_RESPONSE_MS);
    // Liveness never contacts the database: no query at all, not just a swallowed failure.
    expect(queryRaw).not.toHaveBeenCalled();

    // Control: the spy does see the database probe that readiness runs.
    await timedGet('/health/ready');
    expect(queryRaw).toHaveBeenCalled();
    queryRaw.mockRestore();
  });

  it('AC-01.17: the tests use their own disposable database, which is removed afterwards', async () => {
    // Our own container: the API's connection reaches the very cluster inside it.
    expect(containerClusterId).toMatch(/^\d+$/);
    expect(apiClusterId).toBe(containerClusterId);
    expect(didDockerListContainer).toBe(true);

    await stopDatabase();

    expect(await isListedByDocker(container.getId())).toBe(false);
  });
});
