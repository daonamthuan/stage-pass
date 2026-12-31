import { Injectable } from '@nestjs/common';

import { NotFoundException } from '../common/errors/problem.exception.js';
import { EventStatus } from '../generated/prisma/client.js';
import { encodeEventCursor } from './event-cursor.js';
import { EventsRepository } from './events.repository.js';
import type { CreateEventRequest, ListEventsQuery } from './events.schemas.js';
import { type OrganizerEvent, toOrganizerEvent } from './organizer-event.js';
import { type EventPage, type PublishedEvent, toPublishedEvent } from './published-event.js';

@Injectable()
export class EventsService {
  constructor(private readonly eventsRepo: EventsRepository) {}

  async createDraft(organizerId: string, details: CreateEventRequest): Promise<OrganizerEvent> {
    return toOrganizerEvent(await this.eventsRepo.createDraft({ ...details, organizerId }));
  }

  async getOwn(organizerId: string, eventId: string): Promise<OrganizerEvent> {
    const event = await this.eventsRepo.findOwn(organizerId, eventId);
    if (event === null) {
      throw new NotFoundException();
    }
    return toOrganizerEvent(event);
  }

  async publish(organizerId: string, eventId: string): Promise<OrganizerEvent> {
    const event = await this.getOwn(organizerId, eventId);
    if (event.status === EventStatus.published) {
      return event;
    }
    await this.eventsRepo.changeStatus(event, EventStatus.published, organizerId);
    return { ...event, status: EventStatus.published };
  }

  async listUpcoming({ limit, cursor }: ListEventsQuery): Promise<EventPage> {
    const found = await this.eventsRepo.findUpcoming(limit + 1, cursor);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    const hasNextPage = found.length > limit && last !== undefined;
    return {
      items: page.map(toPublishedEvent),
      nextCursor: hasNextPage ? encodeEventCursor(last) : null,
    };
  }

  async getPublished(eventId: string): Promise<PublishedEvent> {
    const event = await this.eventsRepo.findPublished(eventId);
    if (event === null) {
      throw new NotFoundException();
    }
    return toPublishedEvent(event);
  }
}
