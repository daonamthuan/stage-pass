import { randomUUID } from 'node:crypto';

import type { PrismaService } from '../../src/database/prisma.service.js';
import type { Event, Prisma } from '../../src/generated/prisma/client.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

/** A published event that starts tomorrow, unless the test says otherwise. */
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
      ...event,
    },
  });
}
