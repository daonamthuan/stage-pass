import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';

import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { type Credentials, logIn } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const CONCURRENT_LOGINS = 50;
// The first round also opens the database connections; later rounds show the steady state.
const ROUNDS = 5;
const TARGET_P95_MS = 1000;

const ACCOUNTS: Credentials[] = Array.from({ length: CONCURRENT_LOGINS }, (_, index) => ({
  email: `user-${String(index)}@example.com`,
  password: `correct-horse-${String(index)}`,
}));

interface Summary {
  p50: number;
  p95: number;
  max: number;
}

/** Nearest-rank percentile. */
function percentile(sorted: number[], percent: number): number {
  return sorted[Math.ceil((percent / 100) * sorted.length) - 1] ?? Number.NaN;
}

function summarize(durations: number[]): Summary {
  const sorted = durations.map(Math.round).sort((a, b) => a - b);
  return { p50: percentile(sorted, 50), p95: percentile(sorted, 95), max: percentile(sorted, 100) };
}

describe('login under load', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    const passwords = app.get(PasswordHasher, { strict: false });
    const data = await Promise.all(
      ACCOUNTS.map(async ({ email, password }) => ({
        email,
        passwordHash: await passwords.hash(password),
      })),
    );
    await app.get(PrismaService, { strict: false }).user.createMany({ data });
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function timedLogin(credentials: Credentials): Promise<number> {
    const startedAt = performance.now();
    await logIn(app, credentials);
    return performance.now() - startedAt;
  }

  it('SC-009: 95% of 50 concurrent logins complete in under 1 second', async () => {
    const rounds: Summary[] = [];
    for (let round = 1; round <= ROUNDS; round += 1) {
      rounds.push(summarize(await Promise.all(ACCOUNTS.map(timedLogin))));
    }

    for (const [index, { p50, p95, max }] of rounds.entries()) {
      process.stdout.write(
        `SC-009 round ${String(index + 1)}: p50 ${String(p50)} ms, p95 ${String(p95)} ms, max ${String(max)} ms\n`,
      );
    }
    expect(Math.max(...rounds.map(({ p95 }) => p95))).toBeLessThan(TARGET_P95_MS);
  });
});
