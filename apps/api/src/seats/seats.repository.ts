import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { SectionWithAvailability, SectionWithSeats } from './seat-map.js';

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
}
