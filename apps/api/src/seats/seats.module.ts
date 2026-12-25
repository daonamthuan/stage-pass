import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { EventsModule } from '../events/events.module.js';
import { SeatsController } from './seats.controller.js';
import { SeatsRepository } from './seats.repository.js';
import { SeatsService } from './seats.service.js';

@Module({
  imports: [DatabaseModule, EventsModule],
  controllers: [SeatsController],
  providers: [SeatsRepository, SeatsService],
  exports: [SeatsService],
})
export class SeatsModule {}
