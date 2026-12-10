import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module.js';
import { type AppConfig, EnvValidationError, parseEnv } from './config/env.schema.js';

const PINO_FATAL = 60;

/**
 * Validates the environment before Nest starts. On failure, writes one structured (JSON)
 * line naming every bad variable and exits with code 1 (FR-007).
 */
function loadConfigOrExit(): AppConfig {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (!(error instanceof EnvValidationError)) {
      throw error;
    }
    const line = { level: PINO_FATAL, time: Date.now(), msg: error.message, errors: error.issues };
    process.stderr.write(`${JSON.stringify(line)}\n`);
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  const config = loadConfigOrExit();
  // Buffer Nest's start-up logs until Pino is ready, so every line is structured JSON.
  // NestJS 12 declares its options as a data-only class and documents plain objects here.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  await app.listen(config.apiPort);
}

await bootstrap();
