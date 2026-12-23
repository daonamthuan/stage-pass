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

/** Lets readiness report a dead database within 5 s (feature 001, SC-005). */
export const POOL_CONNECTION_TIMEOUT_MS = 2000;

/**
 * A hung query would otherwise keep its pool connection forever. Above the 3 s readiness
 * deadline, so a hung database still reports `timeout` there.
 */
export const QUERY_TIMEOUT_MS = 5000;

/**
 * Postgres must give up on a stalled transaction before the client does. Otherwise the client drops
 * its own ROLLBACK, and the pool reuses a connection whose transaction is still open (002 research
 * R3). Twice this limit stays below twice `QUERY_TIMEOUT_MS`, when the client lets go.
 */
export const SERVER_TIMEOUT_MS = 4000;

export const POOL_MAX = 10;

const logger = new Logger('PrismaService');

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A database that is down never stops the API, so liveness keeps answering (AC-01.23). */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const adapter = new PrismaPg(
      {
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
        max: POOL_MAX,
        query_timeout: QUERY_TIMEOUT_MS,
        statement_timeout: SERVER_TIMEOUT_MS,
        idle_in_transaction_session_timeout: SERVER_TIMEOUT_MS,
      },
      {
        // Without a listener, a dropped idle connection would crash the process.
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
