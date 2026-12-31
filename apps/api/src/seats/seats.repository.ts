import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, Seat, SeatStatus, Section } from '../generated/prisma/client.js';
import type { SectionWithAvailability, SectionWithSeats } from './seat-map.js';

export interface SeatSelection {
  eventId: string;
  seatIds: string[];
}

export interface SeatStatusChange {
  seatIds: string[];
  status: SeatStatus;
  updatedBy: string;
}

export interface SeatLocation extends Pick<Seat, 'id' | 'row' | 'number'> {
  sectionName: string;
}

export interface HeldSeat extends SeatLocation, Pick<Section, 'price'> {}

export interface LockedSeat extends HeldSeat {
  status: SeatStatus;
}

@Injectable()
export class SeatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findSectionsWithSeats(eventId: string): Promise<SectionWithSeats[]> {
    return this.prisma.section.findMany({
      where: { eventId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        price: true,
        seatingType: true,
        seats: {
          orderBy: [{ rowPosition: 'asc' }, { number: 'asc' }],
          select: { id: true, row: true, number: true, status: true },
        },
      },
    });
  }

  async findSectionsWithAvailability(eventId: string): Promise<SectionWithAvailability[]> {
    // The order makes Postgres use the index. With EXISTS it can read the whole table instead.
    return this.prisma.$queryRaw<SectionWithAvailability[]>`
      SELECT
        id,
        name,
        price,
        seating_type AS "seatingType",
        (
          SELECT true
          FROM seats
          WHERE section_id = sections.id AND status = 'available'
          ORDER BY row_position, number
          LIMIT 1
        ) IS TRUE AS available
      FROM sections
      WHERE event_id = ${eventId}::uuid
      ORDER BY name`;
  }

  async findLocations(seatIds: string[]): Promise<SeatLocation[]> {
    const seats = await this.prisma.seat.findMany({
      where: { id: { in: seatIds } },
      orderBy: [
        { section: { name: 'asc' } },
        { rowPosition: 'asc' },
        { number: 'asc' },
        { id: 'asc' },
      ],
      select: { id: true, row: true, number: true, section: { select: { name: true } } },
    });
    return seats.map(({ section, ...seat }) => ({ ...seat, sectionName: section.name }));
  }

  /**
   * The caller checks the status: in the `WHERE`, a seat that was taken while this query waited
   * would look like one that does not exist. Without `OF seats`, everyone in a section would queue.
   */
  async lockSeats(
    tx: Prisma.TransactionClient,
    { eventId, seatIds }: SeatSelection,
  ): Promise<LockedSeat[]> {
    return tx.$queryRaw<LockedSeat[]>`
      WITH locked AS (
        SELECT
          seats.id,
          seats.row,
          seats.row_position,
          seats.number,
          seats.status,
          sections.name,
          sections.price
        FROM seats
        JOIN sections ON sections.id = seats.section_id
        WHERE seats.id = ANY(${seatIds}::uuid[]) AND sections.event_id = ${eventId}::uuid
        -- Order of the locks, against deadlocks. The outer one only sorts the answer.
        ORDER BY seats.id
        FOR UPDATE OF seats
      )
      SELECT id, row, number, status, name AS "sectionName", price
      FROM locked
      ORDER BY name, row_position, number`;
  }

  async setStatus(
    tx: Prisma.TransactionClient,
    { seatIds, status, updatedBy }: SeatStatusChange,
  ): Promise<void> {
    await tx.seat.updateMany({ where: { id: { in: seatIds } }, data: { status, updatedBy } });
  }
}
