import { Injectable } from '@nestjs/common';

import type { Prisma, Section } from '../generated/prisma/client.js';
import { rowLabel } from './row-label.js';

const ADD_SECTION_LOCK = 29;

export type NewSection = Pick<Section, 'eventId' | 'name' | 'price' | 'seatingType'> & {
  organizerId: string;
};

export interface NewSeatedRows {
  sectionId: string;
  rows: number[];
  organizerId: string;
}

export interface NewStandingPlaces {
  sectionId: string;
  places: number;
  organizerId: string;
}

@Injectable()
export class SectionsRepository {
  /** Without it, sections added at the same moment pass the limits of the event together. */
  async lockSectionsOf(tx: Prisma.TransactionClient, eventId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADD_SECTION_LOCK}::int, hashtext(${eventId}))`;
  }

  async findNames(tx: Prisma.TransactionClient, eventId: string): Promise<string[]> {
    const sections = await tx.section.findMany({ where: { eventId }, select: { name: true } });
    return sections.map(({ name }) => name);
  }

  async countSeats(tx: Prisma.TransactionClient, eventId: string): Promise<number> {
    return tx.seat.count({ where: { section: { eventId } } });
  }

  async create(
    tx: Prisma.TransactionClient,
    { organizerId, ...section }: NewSection,
  ): Promise<Section> {
    return tx.section.create({
      data: { ...section, createdBy: organizerId, updatedBy: organizerId },
    });
  }

  /** SQL, because `createMany` with 5,000 seats stops the whole API for about a second. */
  async createSeatedRows(
    tx: Prisma.TransactionClient,
    { sectionId, rows, organizerId }: NewSeatedRows,
  ): Promise<number> {
    const labels = rows.map((_seats, index) => rowLabel(index + 1));
    return tx.$executeRaw`
      INSERT INTO seats (section_id, row, row_position, number, created_by, updated_by)
      SELECT
        ${sectionId}::uuid,
        rows.label,
        rows.position,
        number,
        ${organizerId}::uuid,
        ${organizerId}::uuid
      FROM unnest(${labels}::text[], ${rows}::int[])
        WITH ORDINALITY AS rows (label, seats, position)
      CROSS JOIN generate_series(1, rows.seats) AS number`;
  }

  async createStandingPlaces(
    tx: Prisma.TransactionClient,
    { sectionId, places, organizerId }: NewStandingPlaces,
  ): Promise<number> {
    return tx.$executeRaw`
      INSERT INTO seats (section_id, created_by, updated_by)
      SELECT ${sectionId}::uuid, ${organizerId}::uuid, ${organizerId}::uuid
      FROM generate_series(1, ${places}::int)`;
  }
}
