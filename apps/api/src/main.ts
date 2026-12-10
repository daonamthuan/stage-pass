import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';

const DEFAULT_PORT = 3000;

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  // Read directly until the Zod-validated config module replaces this (FR-007).
  await app.listen(Number(process.env.API_PORT ?? DEFAULT_PORT));
}

await bootstrap();
