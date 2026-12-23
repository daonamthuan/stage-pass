import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

const JSON_TYPE = 'application/json';

function isDeclaredAsJson(request: Request): boolean {
  const [mediaType = ''] = (request.headers['content-type'] ?? '').split(';');
  return mediaType.trim().toLowerCase() === JSON_TYPE;
}

/** The parser reads an empty body as `{}`, but skips a request that has no length header at all. */
function readMissingJsonAsEmpty(request: Request, _response: Response, next: NextFunction): void {
  if (request.body === undefined && isDeclaredAsJson(request)) {
    Object.assign(request, { body: {} });
  }
  next();
}

/**
 * Runs after the logger, so a refused body still gets a correlation ID and a log line: the module
 * of nestjs-pino is global, and NestJS applies the middleware of global modules first.
 */
@Module({})
export class BodyParsingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(json({ type: JSON_TYPE }), readMissingJsonAsEmpty).forRoutes('{*path}');
  }
}
