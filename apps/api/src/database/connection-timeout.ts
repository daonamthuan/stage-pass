import { Prisma } from '../generated/prisma/client.js';

/** The texts of `pg-pool`: no connection became free, and the database did not react to a new one. */
const POOL_TIMEOUTS = new Set([
  'timeout exceeded when trying to connect',
  'Connection terminated due to connection timeout',
]);

const TRANSACTION_ERROR = 'P2028';
const TRANSACTION_NOT_STARTED = 'Unable to start a transaction in the given time';

/**
 * True only if the operation got no connection in time, so the database did nothing for it. The code
 * `P2028` alone does not say that: a transaction that ran and took too long has it too.
 */
export function isConnectionTimeout(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === TRANSACTION_ERROR && error.message.includes(TRANSACTION_NOT_STARTED);
  }
  return error instanceof Error && POOL_TIMEOUTS.has(error.message);
}
