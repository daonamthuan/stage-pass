import { Injectable } from '@nestjs/common';

import { EventsService } from '../events/events.service.js';
import type { PublishedEvent } from '../events/published-event.js';
import {
  type SeatMap,
  type SeatMapSection,
  toSectionWithoutSeats,
  toSectionWithSeats,
} from './seat-map.js';
import { SeatsRepository } from './seats.repository.js';

@Injectable()
export class SeatsService {
  constructor(
    private readonly events: EventsService,
    private readonly seats: SeatsRepository,
  ) {}

  async getSeatMap(eventId: string): Promise<SeatMap> {
    const event = await this.events.getPublished(eventId);
    return { sections: await this.listSections(event) };
  }

  async listSections({
    id,
    sellingMode,
  }: Pick<PublishedEvent, 'id' | 'sellingMode'>): Promise<SeatMapSection[]> {
    if (sellingMode === 'by_seat') {
      const sections = await this.seats.findSectionsWithSeats(id);
      return sections.map(toSectionWithSeats);
    }
    const sections = await this.seats.findSectionsWithAvailability(id);
    return sections.map(toSectionWithoutSeats);
  }
}
