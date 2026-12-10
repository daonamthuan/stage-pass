import { Module } from '@nestjs/common';

import { LOG_DESTINATION } from './log-destination.js';

/** Provides the log stream: stdout in the app; integration tests override LOG_DESTINATION. */
@Module({
  providers: [{ provide: LOG_DESTINATION, useValue: process.stdout }],
  exports: [LOG_DESTINATION],
})
export class LogDestinationModule {}
