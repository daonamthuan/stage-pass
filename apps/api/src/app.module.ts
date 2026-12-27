import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AuthModule } from './auth/auth.module.js';
import { BookingModule } from './booking/booking.module.js';
import { ProblemDetailsFilter } from './common/errors/problem-details.filter.js';
import { BodyParsingModule } from './common/http/body-parsing.module.js';
import { ConfigModule } from './config/config.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { LoggingModule } from './logging/logging.module.js';
import { SeatsModule } from './seats/seats.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    BodyParsingModule,
    AuthModule,
    EventsModule,
    SeatsModule,
    BookingModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: ProblemDetailsFilter }],
})
export class AppModule {}
