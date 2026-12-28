import { randomUUID } from 'node:crypto';

import type { PrismaService } from '../../src/database/prisma.service.js';
import type { Event, Prisma } from '../../src/generated/prisma/client.js';
import { TEST_USER_ID } from './database.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

export async function createEvent(
  prisma: PrismaService,
  event: Partial<Prisma.EventUncheckedCreateInput> = {},
): Promise<Event> {
  return prisma.event.create({
    data: {
      organizerId: randomUUID(),
      name: 'Spring concert',
      venue: 'Opera House',
      startsAt: daysFromNow(1),
      status: 'published',
      sellingMode: 'by_seat',
      maxSeatsPerOrder: 4,
      createdBy: TEST_USER_ID,
      updatedBy: TEST_USER_ID,
      ...event,
    },
  });
}
