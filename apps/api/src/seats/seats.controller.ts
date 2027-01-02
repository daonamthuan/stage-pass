import { Controller, Get, Param } from '@nestjs/common';

import { Public } from '../common/access/public.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import type { SeatMap } from './seat-map.js';
import { type EventParams, EventParamsSchema } from './seats.schemas.js';
import { SeatsService } from './seats.service.js';

@Controller('events/:eventId/seats')
export class SeatsController {
  constructor(private readonly seatsService: SeatsService) {}

  @Public()
  @Get()
  async getSeatMap(
    @Param(new ZodValidationPipe(EventParamsSchema)) { eventId }: EventParams,
  ): Promise<SeatMap> {
    return this.seatsService.getSeatMap(eventId);
  }
}
