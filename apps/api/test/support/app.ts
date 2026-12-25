import type { Server } from 'node:http';

import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS } from '../../src/common/http/app-options.js';
import type { LogLevel } from '../../src/config/env.schema.js';
import { DatabaseModule } from '../../src/database/database.module.js';
import { LOG_DESTINATION } from '../../src/logging/log-destination.js';
import { LogCapture } from './log-capture.js';

/** A closed port: start-up must not depend on the database. */
const UNREACHABLE_DATABASE_URL = 'postgresql://stagepass:unused@127.0.0.1:1/stagepass';

export const TEST_JWT_ACCESS_SECRET = 'integration-tests-only-jwt-access-secret';

export interface StartAppOptions {
  databaseUrl?: string;
  logLevel?: LogLevel;
  /** Operations that exist only in the test. */
  controllers?: Type[];
}

export interface TestApp {
  app: INestApplication<Server>;
  logs: LogCapture;
}

/** Start only one per test file: nestjs-pino keeps the first app's logger for the whole process. */
export async function startApp({
  databaseUrl = UNREACHABLE_DATABASE_URL,
  logLevel = 'info',
  controllers = [],
}: StartAppOptions = {}): Promise<TestApp> {
  process.env.DATABASE_URL = databaseUrl;
  process.env.LOG_LEVEL = logLevel;
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = TEST_JWT_ACCESS_SECRET;

  const logs = new LogCapture();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, DatabaseModule],
    controllers,
  })
    .overrideProvider(LOG_DESTINATION)
    .useValue(logs.stream)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>(APP_OPTIONS);
  await app.listen(0, '127.0.0.1');
  return { app, logs };
}
