import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { json } from 'express';

/** Runs after the logger, so a refused body still gets a correlation ID and a log line (AC-01.8). */
@Module({})
export class BodyParsingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(json()).forRoutes('{*path}');
  }
}
