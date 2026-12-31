import { EventStatus } from '../generated/prisma/client.js';

const ALLOWED_CHANGES: Record<EventStatus, readonly EventStatus[]> = {
  draft: [EventStatus.published],
  published: [],
};

export function assertStatusChange(from: EventStatus, to: EventStatus): void {
  if (!ALLOWED_CHANGES[from].includes(to)) {
    throw new Error(`An event cannot change from ${from} to ${to}.`);
  }
}
