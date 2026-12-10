import { afterEach, beforeEach, jest } from '@jest/globals';

import type { PrismaService } from '../database/prisma.service.js';
import { DatabaseHealthIndicator, READINESS_TIMEOUT_MS } from './database-health.indicator.js';

// AC-01.6 and AC-01.7 at unit level: every outcome of the database probe. The integration
// tests stop a real container, which refuses connections at once, so only these tests reach
// the timeout branch: a database that accepts connections but never answers.

type QueryRaw = () => Promise<unknown>;

/** A PrismaService whose tagged `$queryRaw` is the given mock. */
function indicatorWith(queryRaw: jest.Mock<QueryRaw>): DatabaseHealthIndicator {
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
  return new DatabaseHealthIndicator(prisma);
}

describe('DatabaseHealthIndicator', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('AC-01.6: reports the database up when the probe query succeeds', async () => {
    const indicator = indicatorWith(jest.fn<QueryRaw>().mockResolvedValue([{ '?column?': 1 }]));

    await expect(indicator.check()).resolves.toEqual({ status: 'up' });
  });

  it('AC-01.7: reports unreachable when the probe fails, without the driver text', async () => {
    const indicator = indicatorWith(
      jest
        .fn<QueryRaw>()
        .mockRejectedValue(new Error('password authentication failed for user "stagepass"')),
    );

    await expect(indicator.check()).resolves.toEqual({ status: 'down', error: 'unreachable' });
  });

  it('AC-01.7: reports a timeout when the database never answers', async () => {
    const indicator = indicatorWith(
      jest.fn<QueryRaw>().mockReturnValue(new Promise<never>(() => undefined)),
    );
    let outcome: unknown;

    const checking = indicator.check().then((result) => {
      outcome = result;
    });
    await jest.advanceTimersByTimeAsync(READINESS_TIMEOUT_MS - 1);
    expect(outcome).toBeUndefined();

    await jest.advanceTimersByTimeAsync(1);
    await checking;
    expect(outcome).toEqual({ status: 'down', error: 'timeout' });
  });

  it('AC-01.7: clears the timer once the probe settles, so no timer outlives the request', async () => {
    const indicator = indicatorWith(jest.fn<QueryRaw>().mockResolvedValue([]));

    await indicator.check();

    expect(jest.getTimerCount()).toBe(0);
  });
});
