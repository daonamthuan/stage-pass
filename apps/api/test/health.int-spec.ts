import { execFile } from 'node:child_process';
import type { Server } from 'node:http';
import { promisify } from 'node:util';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { components } from '@stagepass/contracts';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';

// User Story 2: liveness and readiness against a real, disposable Postgres (spec AC-01.6,
// AC-01.7, AC-01.17, AC-01.23). Tests that need the database down call `stopDatabase()`,
// so each one also works when run on its own with `-t`.

type LivenessResponse = components['schemas']['LivenessResponse'];
type ReadinessResponse = components['schemas']['ReadinessResponse'];

const POSTGRES_IMAGE = 'postgres:18-alpine';
const FAST_RESPONSE_MS = 1000; // SC-005: health checks answer within 1 s
const DOWN_RESPONSE_MS = 5000; // SC-005: readiness reports a dead database within 5 s
const READINESS_ERRORS = ['unreachable', 'timeout'];

const execFileAsync = promisify(execFile);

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

function toDatabaseUrl(container: StartedPostgreSqlContainer): string {
  const url = new URL('postgresql://localhost');
  url.username = container.getUsername();
  url.password = container.getPassword();
  url.hostname = container.getHost();
  url.port = String(container.getPort());
  url.pathname = `/${container.getDatabase()}`;
  return url.toString();
}

describe('health checks (US-02)', () => {
  let container: StartedPostgreSqlContainer;
  let app: INestApplication<Server>;
  let databaseUrl: string;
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
    databaseUrl = toDatabaseUrl(container);
    process.env.DATABASE_URL = databaseUrl;
    process.env.LOG_LEVEL = 'fatal';
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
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

    const { response, ms } = await timedGet('/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual<LivenessResponse>({ status: 'up' });
    expect(ms).toBeLessThan(FAST_RESPONSE_MS);
  });

  it('AC-01.17: the tests use their own disposable database, which is removed afterwards', async () => {
    // Our own container: the API was pointed at the port this file's container mapped.
    expect(new URL(databaseUrl).port).toBe(String(container.getPort()));
    expect(didDockerListContainer).toBe(true);

    await stopDatabase();

    expect(await isListedByDocker(container.getId())).toBe(false);
  });
});
