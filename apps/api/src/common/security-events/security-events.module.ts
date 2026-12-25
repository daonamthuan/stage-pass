import { Module } from '@nestjs/common';

import { SecurityEventLogger } from './security-event.logger.js';

@Module({
  providers: [SecurityEventLogger],
  exports: [SecurityEventLogger],
})
export class SecurityEventsModule {}
