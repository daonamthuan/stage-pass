import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import { type Event, EventStatus, type Prisma } from '../generated/prisma/client.js';
import type { EventCursor } from './event-cursor.js';
import { assertStatusChange } from './event-status.js';

export type NewEvent = Pick<
  Event,
  'organizerId' | 'name' | 'venue' | 'startsAt' | 'sellingMode' | 'maxSeatsPerOrder'
>;

function startingAfter(cursor: EventCursor | undefined): Prisma.EventWhereInput {
  const now = new Date();
  if (cursor === undefined || cursor.startsAt <= now) {
    return { startsAt: { gt: now } };
  }
  const { startsAt, id } = cursor;
  return {
    startsAt: { gte: startsAt },
    OR: [{ startsAt: { gt: startsAt } }, { id: { gt: id } }],
  };
}

@Injectable()
export class EventsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createDraft(event: NewEvent): Promise<Event> {
    const { organizerId } = event;
    return this.prisma.event.create({
      data: { ...event, status: EventStatus.draft, createdBy: organizerId, updatedBy: organizerId },
    });
  }

  async findUpcoming(count: number, cursor?: EventCursor): Promise<Event[]> {
    return this.prisma.event.findMany({
      where: { status: EventStatus.published, ...startingAfter(cursor) },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: count,
    });
  }

  async findPublished(id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id, status: EventStatus.published } });
  }

  async findOwn(organizerId: string, id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id, organizerId } });
  }

  async changeStatus(
    { id, status }: Pick<Event, 'id' | 'status'>,
    newStatus: EventStatus,
    userId: string,
  ): Promise<void> {
    assertStatusChange(status, newStatus);
    await this.prisma.event.updateMany({
      where: { id, status },
      data: { status: newStatus, updatedBy: userId },
    });
  }
}
