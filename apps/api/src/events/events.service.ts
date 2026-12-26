import { Injectable } from '@nestjs/common';

import { NotFoundException } from '../common/errors/problem.exception.js';
import { encodeEventCursor } from './event-cursor.js';
import { EventsRepository } from './events.repository.js';
import type { CreateEventRequest, ListEventsQuery } from './events.schemas.js';
import { type OrganizerEvent, toOrganizerEvent } from './organizer-event.js';
import { type EventPage, type PublishedEvent, toPublishedEvent } from './published-event.js';

@Injectable()
export class EventsService {
  constructor(private readonly events: EventsRepository) {}

  async createDraft(organizerId: string, details: CreateEventRequest): Promise<OrganizerEvent> {
    return toOrganizerEvent(await this.events.createDraft({ ...details, organizerId }));
  }

  async listUpcoming({ limit, cursor }: ListEventsQuery): Promise<EventPage> {
    // One more than the page holds tells whether there is a next page.
    const found = await this.events.findUpcoming(limit + 1, cursor);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    const hasNextPage = found.length > limit && last !== undefined;
    return {
      items: page.map(toPublishedEvent),
      nextCursor: hasNextPage ? encodeEventCursor(last) : null,
    };
  }

  async getPublished(eventId: string): Promise<PublishedEvent> {
    const event = await this.events.findPublished(eventId);
    if (event === null) {
      throw new NotFoundException();
    }
    return toPublishedEvent(event);
  }
}
