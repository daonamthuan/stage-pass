import { Controller, Get, Param, Query } from '@nestjs/common';

import { Public } from '../common/access/public.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type EventParams,
  EventParamsSchema,
  type ListEventsQuery,
  ListEventsQuerySchema,
} from './events.schemas.js';
import { EventsService } from './events.service.js';
import type { EventPage, PublishedEvent } from './published-event.js';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Public()
  @Get()
  async list(
    @Query(new ZodValidationPipe(ListEventsQuerySchema)) query: ListEventsQuery,
  ): Promise<EventPage> {
    return this.events.listUpcoming(query);
  }

  @Public()
  @Get(':eventId')
  async getOne(
    @Param(new ZodValidationPipe(EventParamsSchema)) { eventId }: EventParams,
  ): Promise<PublishedEvent> {
    return this.events.getPublished(eventId);
  }
}
