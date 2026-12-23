import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';

import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { genReqId } from './correlation-id.js';
import { serializeError } from './error-serializer.js';
import { LOG_DESTINATION } from './log-destination.js';
import { LogDestinationModule } from './log-destination.module.js';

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
            // Without quietReqLogger, pino-http ignores the reqId key and no line carries correlationId.
            quietReqLogger: true,
            customAttributeKeys: { reqId: 'correlationId' },
            redact: ['req.headers.authorization', 'req.headers.cookie'],
            serializers: { err: serializeError },
          },
          destination,
        ],
      }),
    }),
  ],
})
export class LoggingModule {}
