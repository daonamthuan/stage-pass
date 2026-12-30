import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import { ConflictException, NotFoundException } from '../common/errors/problem.exception.js';
import { EventsService } from '../events/events.service.js';
import type { PublishedEvent } from '../events/published-event.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  type SeatMap,
  type SeatMapSection,
  toSectionWithoutSeats,
  toSectionWithSeats,
} from './seat-map.js';
import { canChangeSeatStatus } from './seat-status.js';
import { type HeldSeat, type SeatSelection, SeatsRepository } from './seats.repository.js';

export interface SeatHold extends SeatSelection {
  customerId: string;
}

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

  async hold(
    tx: Prisma.TransactionClient,
    { eventId, seatIds, customerId }: SeatHold,
  ): Promise<HeldSeat[]> {
    const seats = await this.seats.lockSeats(tx, { eventId, seatIds });
    if (seats.length !== seatIds.length) {
      throw new NotFoundException();
    }
    if (!seats.every(({ status }) => canChangeSeatStatus(status, 'held'))) {
      throw new ConflictException(ERROR_MESSAGES.seatUnavailable, 'SEAT_UNAVAILABLE');
    }
    await this.seats.setStatus(tx, {
      seatIds: seats.map(({ id }) => id),
      status: 'held',
      updatedBy: customerId,
    });
    return seats;
  }
}
