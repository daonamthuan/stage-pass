import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';

import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { genReqId } from './correlation-id.js';
import { LOG_DESTINATION } from './log-destination.js';
import { LogDestinationModule } from './log-destination.module.js';

/**
 * Structured JSON logs (Pino) with a correlation ID on every request (FR-009, AC-01.8).
 * pino-http writes one completion line per request; credentials in headers are redacted
 * (SEC-LOG-001).
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [LogDestinationModule],
      inject: [APP_CONFIG, LOG_DESTINATION],
      useFactory: (config: AppConfig, destination: DestinationStream) => ({
        pinoHttp: [
          {
            level: config.logLevel,
            genReqId,
            // Bind the ID to the request logger as `correlationId`, so every line logged while
            // handling the request carries it (customAttributeKeys needs quietReqLogger).
            quietReqLogger: true,
            customAttributeKeys: { reqId: 'correlationId' },
            redact: ['req.headers.authorization', 'req.headers.cookie'],
          },
          destination,
        ],
      }),
    }),
  ],
})
export class LoggingModule {}
