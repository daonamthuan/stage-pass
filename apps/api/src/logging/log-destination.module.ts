import { Module } from '@nestjs/common';

import { LOG_DESTINATION } from './log-destination.js';

@Module({
  providers: [{ provide: LOG_DESTINATION, useValue: process.stdout }],
  exports: [LOG_DESTINATION],
})
export class LogDestinationModule {}
