import type { components } from '@stagepass/contracts';

import type { Event } from '../generated/prisma/client.js';

export type PublishedEvent = components['schemas']['PublishedEvent'];
export type EventPage = components['schemas']['EventPage'];

export function toPublishedEvent(event: Event): PublishedEvent {
  const { id, name, venue, startsAt, sellingMode, maxSeatsPerOrder } = event;
  return { id, name, venue, startsAt: startsAt.toISOString(), sellingMode, maxSeatsPerOrder };
}
