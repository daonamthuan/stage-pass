import type { components } from '@stagepass/contracts';

import type { Event } from '../generated/prisma/client.js';

export type OrganizerEvent = components['schemas']['OrganizerEvent'];

export function toOrganizerEvent(event: Event): OrganizerEvent {
  const { id, name, venue, startsAt, status, sellingMode, maxSeatsPerOrder } = event;
  return {
    id,
    name,
    venue,
    startsAt: startsAt.toISOString(),
    status,
    sellingMode,
    maxSeatsPerOrder,
  };
}
