import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

const JSON_TYPE = 'application/json';

function isDeclaredAsJson(request: Request): boolean {
  const [mediaType = ''] = (request.headers['content-type'] ?? '').split(';');
  return mediaType.trim().toLowerCase() === JSON_TYPE;
}

function readMissingJsonAsEmpty(request: Request, _response: Response, next: NextFunction): void {
  if (request.body === undefined && isDeclaredAsJson(request)) {
    Object.assign(request, { body: {} });
  }
  next();
}

@Module({})
export class BodyParsingModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(json({ type: JSON_TYPE }), readMissingJsonAsEmpty).forRoutes('{*path}');
  }
}
