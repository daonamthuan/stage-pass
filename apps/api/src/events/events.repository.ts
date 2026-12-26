import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { Event, Prisma } from '../generated/prisma/client.js';
import type { EventCursor } from './event-cursor.js';

export type NewEvent = Omit<Event, 'id' | 'status'>;

function startingAfter(cursor: EventCursor | undefined): Prisma.EventWhereInput {
  const now = new Date();
  // A cursor in the past counts as none: every upcoming event comes after it.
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
    return this.prisma.event.create({ data: { ...event, status: 'draft' } });
  }

  async findUpcoming(count: number, cursor?: EventCursor): Promise<Event[]> {
    return this.prisma.event.findMany({
      where: { status: 'published', ...startingAfter(cursor) },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: count,
    });
  }

  async findPublished(id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id, status: 'published' } });
  }
}
