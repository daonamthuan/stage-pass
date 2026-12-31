import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import { ConflictException, NotFoundException } from '../common/errors/problem.exception.js';
import { EventsService } from '../events/events.service.js';
import type { PublishedEvent } from '../events/published-event.js';
import { type Prisma, SeatStatus, SellingMode } from '../generated/prisma/client.js';
import {
  type SeatMap,
  type SeatMapSection,
  toSectionWithoutSeats,
  toSectionWithSeats,
} from './seat-map.js';
import { canChangeSeatStatus } from './seat-status.js';
import {
  type HeldSeat,
  type SeatLocation,
  type SeatSelection,
  SeatsRepository,
} from './seats.repository.js';

export interface SeatHold extends SeatSelection {
  customerId: string;
}

@Injectable()
export class SeatsService {
  constructor(
    private readonly eventsService: EventsService,
    private readonly seatsRepo: SeatsRepository,
  ) {}

  async getSeatMap(eventId: string): Promise<SeatMap> {
    const event = await this.eventsService.getPublished(eventId);
    return { sections: await this.listSections(event) };
  }

  async listSections({
    id,
    sellingMode,
  }: Pick<PublishedEvent, 'id' | 'sellingMode'>): Promise<SeatMapSection[]> {
    if (sellingMode === SellingMode.by_seat) {
      const sections = await this.seatsRepo.findSectionsWithSeats(id);
      return sections.map(toSectionWithSeats);
    }
    const sections = await this.seatsRepo.findSectionsWithAvailability(id);
    return sections.map(toSectionWithoutSeats);
  }

  async findLocations(seatIds: string[]): Promise<SeatLocation[]> {
    return this.seatsRepo.findLocations(seatIds);
  }

  async hold(
    tx: Prisma.TransactionClient,
    { eventId, seatIds, customerId }: SeatHold,
  ): Promise<HeldSeat[]> {
    const seats = await this.seatsRepo.lockSeats(tx, { eventId, seatIds });
    if (seats.length !== seatIds.length) {
      throw new NotFoundException();
    }
    if (!seats.every(({ status }) => canChangeSeatStatus(status, SeatStatus.held))) {
      throw new ConflictException(ERROR_MESSAGES.seatUnavailable, 'SEAT_UNAVAILABLE');
    }
    await this.seatsRepo.setStatus(tx, {
      seatIds: seats.map(({ id }) => id),
      status: SeatStatus.held,
      updatedBy: customerId,
    });
    return seats;
  }
}
