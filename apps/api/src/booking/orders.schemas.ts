import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';

const MAX_SEATS = 10;

function namesEachSeatOnce(seatIds: string[]): boolean {
  return new Set(seatIds).size === seatIds.length;
}

export const CreateOrderRequestSchema = z.strictObject({
  eventId: z.guid(),
  seatIds: z
    .array(z.guid().toLowerCase())
    .min(1, VALIDATION_MESSAGES.atLeastOneSeat)
    .max(MAX_SEATS, VALIDATION_MESSAGES.atMostSeats(MAX_SEATS))
    .refine(namesEachSeatOnce, VALIDATION_MESSAGES.noSeatTwice),
}) satisfies z.ZodType<unknown, components['schemas']['CreateOrderRequest']>;
export type CreateOrderRequest = z.output<typeof CreateOrderRequestSchema>;
