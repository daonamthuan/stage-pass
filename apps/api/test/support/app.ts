import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS } from '../../src/common/http/app-options.js';
import type { InitialAdminConfig, LogLevel } from '../../src/config/env.schema.js';
import { LOG_DESTINATION } from '../../src/logging/log-destination.js';
import { LogCapture } from './log-capture.js';

export const TEST_JWT_SECRET = 'integration-tests-only-jwt-access-secret';

export const UNREACHABLE_DATABASE_URL = 'postgresql://stagepass:unused@127.0.0.1:1/stagepass';

export interface StartAppOptions {
  databaseUrl: string;
  logLevel?: LogLevel;
  initialAdmin?: InitialAdminConfig;
}

export interface TestApp {
  app: INestApplication<Server>;
  logs: LogCapture;
}

function setEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, name);
  } else {
    process.env[name] = value;
  }
}

/** Start only one per test file: nestjs-pino keeps the first app's logger for the whole process. */
export async function startApp(options: StartAppOptions): Promise<TestApp> {
  setEnv('DATABASE_URL', options.databaseUrl);
  setEnv('LOG_LEVEL', options.logLevel ?? 'info');
  setEnv('NODE_ENV', 'test');
  setEnv('JWT_ACCESS_SECRET', TEST_JWT_SECRET);
  setEnv('INITIAL_ADMIN_EMAIL', options.initialAdmin?.email);
  setEnv('INITIAL_ADMIN_PASSWORD', options.initialAdmin?.password);

  const logs = new LogCapture();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LOG_DESTINATION)
    .useValue(logs.stream)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>(APP_OPTIONS);
  await app.listen(0, '127.0.0.1');
  return { app, logs };
}
