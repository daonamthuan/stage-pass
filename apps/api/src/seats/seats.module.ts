import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { EventsModule } from '../events/events.module.js';
import { SeatsController } from './seats.controller.js';
import { SeatsRepository } from './seats.repository.js';
import { SeatsService } from './seats.service.js';
import { SectionsController } from './sections.controller.js';
import { SectionsRepository } from './sections.repository.js';
import { SectionsService } from './sections.service.js';

@Module({
  imports: [DatabaseModule, EventsModule],
  controllers: [SeatsController, SectionsController],
  providers: [SeatsRepository, SeatsService, SectionsRepository, SectionsService],
  exports: [SeatsService],
})
export class SeatsModule {}
