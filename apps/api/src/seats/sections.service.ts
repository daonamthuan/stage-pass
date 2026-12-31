import { Injectable } from '@nestjs/common';

import { ERROR_MESSAGES } from '../common/errors/error-messages.js';
import { BadRequestException, ConflictException } from '../common/errors/problem.exception.js';
import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { PrismaService } from '../database/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import type { OrganizerEvent } from '../events/organizer-event.js';
import { type Prisma, SeatingType, SellingMode } from '../generated/prisma/client.js';
import { type OrganizerSection, toOrganizerSection } from './organizer-section.js';
import { SectionsRepository } from './sections.repository.js';
import { type CreateSectionRequest, totalSeats } from './sections.schemas.js';

const MAX_SECTIONS = 200;
const MAX_SEATS_BY_SEAT = 5000;
const MAX_SEATS_BY_SECTION = 50_000;

/**
 * Set here because a database can have another default: with `REPEATABLE READ`, a request that
 * waited for the lock would not count the seats that were added meanwhile.
 */
const ADD_ISOLATION = { isolationLevel: 'ReadCommitted' } as const;

function seatCountOf(section: CreateSectionRequest): number {
  return section.seatingType === SeatingType.seated ? totalSeats(section.rows) : section.places;
}

@Injectable()
export class SectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly sectionsRepo: SectionsRepository,
  ) {}

  async add(
    organizerId: string,
    eventId: string,
    request: CreateSectionRequest,
  ): Promise<OrganizerSection> {
    const event = await this.eventsService.getOwn(organizerId, eventId);
    if (event.sellingMode === SellingMode.by_seat && request.seatingType === SeatingType.standing) {
      throw new BadRequestException([
        { field: 'seatingType', message: VALIDATION_MESSAGES.notStanding },
      ]);
    }
    const { name, price, seatingType } = request;
    return this.prisma.$transaction(async (tx) => {
      // Not `eventId`: the same ID in upper case would give another lock.
      await this.sectionsRepo.lockSectionsOf(tx, event.id);
      await this.assertFits(tx, event, request);
      const section = await this.sectionsRepo.create(tx, {
        eventId: event.id,
        name,
        price,
        seatingType,
        organizerId,
      });
      const owner = { sectionId: section.id, organizerId };
      const seatCount =
        request.seatingType === SeatingType.seated
          ? await this.sectionsRepo.createSeatedRows(tx, { ...owner, rows: request.rows })
          : await this.sectionsRepo.createStandingPlaces(tx, { ...owner, places: request.places });
      return toOrganizerSection(section, seatCount);
    }, ADD_ISOLATION);
  }

  private async assertFits(
    tx: Prisma.TransactionClient,
    { id, sellingMode }: OrganizerEvent,
    request: CreateSectionRequest,
  ): Promise<void> {
    const names = await this.sectionsRepo.findNames(tx, id);
    if (names.includes(request.name)) {
      throw new ConflictException(ERROR_MESSAGES.sectionNameTaken, 'SECTION_NAME_TAKEN');
    }
    if (names.length >= MAX_SECTIONS) {
      throw new ConflictException(
        ERROR_MESSAGES.eventLimitReached,
        'EVENT_LIMIT_REACHED',
        ERROR_MESSAGES.atMostSections(MAX_SECTIONS),
      );
    }
    const maxSeats = sellingMode === SellingMode.by_seat ? MAX_SEATS_BY_SEAT : MAX_SEATS_BY_SECTION;
    if ((await this.sectionsRepo.countSeats(tx, id)) + seatCountOf(request) > maxSeats) {
      throw new ConflictException(
        ERROR_MESSAGES.eventLimitReached,
        'EVENT_LIMIT_REACHED',
        ERROR_MESSAGES.atMostSeats(maxSeats),
      );
    }
  }
}
