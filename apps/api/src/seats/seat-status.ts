import { SeatStatus } from '../generated/prisma/client.js';

const NEXT_STATUSES: Record<SeatStatus, readonly SeatStatus[]> = {
  available: [SeatStatus.held],
  held: [],
};

export function canChangeSeatStatus(from: SeatStatus, to: SeatStatus): boolean {
  return NEXT_STATUSES[from].includes(to);
}
