import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { EventsModule } from '../events/events.module.js';
import { SeatsModule } from '../seats/seats.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [DatabaseModule, EventsModule, SeatsModule],
  controllers: [OrdersController],
  providers: [OrdersRepository, OrdersService],
})
export class BookingModule {}
