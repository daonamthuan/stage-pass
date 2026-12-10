import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { PrismaClient } from '../generated/prisma/client.js';

/** Fail a pool connection attempt after 2 s, so readiness can report within SC-005 (research R4). */
export const POOL_CONNECTION_TIMEOUT_MS = 2000;

/**
 * Fail any query that has not answered after 5 s (research R4). A query that hangs, for example
 * on a connection that stops answering without a reset, then fails and its connection is
 * dropped from the pool instead of staying checked out. Without it, ten hung readiness probes
 * would hold every pool connection. It is above the 3 s readiness deadline, so a hung database
 * still reports `timeout` there.
 */
export const QUERY_TIMEOUT_MS = 5000;

/** Pool size, stated rather than left to node-postgres's default of 10. */
export const POOL_MAX = 10;

const logger = new Logger('PrismaService');

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The Prisma client, on a `pg` pool through `@prisma/adapter-pg`. A database that is down
 * never stops the API: start-up only logs a warning, and pool errors are logged instead of
 * crashing the process, so liveness keeps answering (AC-01.23).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const adapter = new PrismaPg(
      {
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
        max: POOL_MAX,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- node-postgres option name
        query_timeout: QUERY_TIMEOUT_MS,
      },
      {
        // Without a listener, an idle connection dropped by the database would emit an
        // unhandled 'error' event and exit the process.
        onPoolError: (error) => {
          logger.warn(`Database pool error: ${error.message}`);
        },
      },
    );
    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
    } catch (error) {
      logger.warn(`Database not reachable at start-up: ${describeError(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
