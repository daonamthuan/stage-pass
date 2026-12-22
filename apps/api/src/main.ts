import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module.js';
import { APP_OPTIONS } from './common/http/app-options.js';
import { type AppConfig, EnvValidationError, parseEnv } from './config/env.schema.js';

const PINO_FATAL = 60;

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
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...APP_OPTIONS,
    bufferLogs: true,
  });
  app.disable('x-powered-by');
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  await app.listen(config.apiPort);
}

await bootstrap();
