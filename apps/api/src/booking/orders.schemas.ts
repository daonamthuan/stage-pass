import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { PageCursorSchema } from '../common/paging/page-cursor.js';
import { PageQuerySchema } from '../common/paging/page-query.js';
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

/** Postgres has no year 0 and would answer with an error, a 500 for the caller. */
export const ListOrdersQuerySchema = PageQuerySchema.extend({
  cursor: PageCursorSchema.refine(
    ({ time }) => time.getUTCFullYear() > 0,
    VALIDATION_MESSAGES.notValid,
  ).optional(),
});
export type ListOrdersQuery = z.infer<typeof ListOrdersQuerySchema>;

export const OrderParamsSchema = z.strictObject({ orderId: z.guid() });
export type OrderParams = z.infer<typeof OrderParamsSchema>;
