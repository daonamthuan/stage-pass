import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Public } from '../common/access/public.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import {
  type CreateEventRequest,
  CreateEventRequestSchema,
  type EventParams,
  EventParamsSchema,
  type ListEventsQuery,
  ListEventsQuerySchema,
} from './events.schemas.js';
import { EventsService } from './events.service.js';
import type { OrganizerEvent } from './organizer-event.js';
import type { EventPage, PublishedEvent } from './published-event.js';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Roles('organizer')
  @Post()
  async create(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateEventRequestSchema)) details: CreateEventRequest,
  ): Promise<OrganizerEvent> {
    return this.events.createDraft(userId, details);
  }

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
