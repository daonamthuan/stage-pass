import { setTimeout as sleep } from 'node:timers/promises';

import type { PrismaClient } from '../../src/generated/prisma/client.js';

const LOCK_WAIT_MS = 3000;
const LOCK_POLL_MS = 20;

async function countWaitingForLock(client: PrismaClient): Promise<number> {
  const waiting = await client.$queryRaw<unknown[]>`
    SELECT pid FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return waiting.length;
}

export async function expectWaitingForLock(client: PrismaClient, count: number): Promise<void> {
  const deadline = performance.now() + LOCK_WAIT_MS;
  while ((await countWaitingForLock(client)) < count && performance.now() < deadline) {
    await sleep(LOCK_POLL_MS);
  }
  await expect(countWaitingForLock(client)).resolves.toBe(count);
}
