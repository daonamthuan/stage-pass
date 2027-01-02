import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';

import type { AuthenticatedUser } from '../common/access/authenticated-user.js';
import { CurrentUser } from '../common/access/current-user.decorator.js';
import { Public } from '../common/access/public.decorator.js';
import { Roles } from '../common/access/roles.decorator.js';
import { type PageQuery, PageQuerySchema } from '../common/paging/page-query.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { Role } from '../generated/prisma/client.js';
import {
  type CreateEventRequest,
  CreateEventRequestSchema,
  type EventParams,
  EventParamsSchema,
} from './events.schemas.js';
import { EventsService } from './events.service.js';
import type { OrganizerEvent } from './organizer-event.js';
import type { EventPage, PublishedEvent } from './published-event.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Roles(Role.organizer)
  @Post()
  async create(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateEventRequestSchema)) details: CreateEventRequest,
  ): Promise<OrganizerEvent> {
    return this.eventsService.createDraft(userId, details);
  }

  @Roles(Role.organizer)
  @Post(':eventId/publish')
  @HttpCode(HttpStatus.OK)
  async publish(
    @CurrentUser() { userId }: AuthenticatedUser,
    @Param(new ZodValidationPipe(EventParamsSchema)) { eventId }: EventParams,
  ): Promise<OrganizerEvent> {
    return this.eventsService.publish(userId, eventId);
  }

  @Public()
  @Get()
  async list(@Query(new ZodValidationPipe(PageQuerySchema)) query: PageQuery): Promise<EventPage> {
    return this.eventsService.listUpcoming(query);
  }

  @Public()
  @Get(':eventId')
  async getOne(
    @Param(new ZodValidationPipe(EventParamsSchema)) { eventId }: EventParams,
  ): Promise<PublishedEvent> {
    return this.eventsService.getPublished(eventId);
  }
}
