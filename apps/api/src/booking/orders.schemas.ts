import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';

export const CreateOrderRequestSchema = z.strictObject({
  eventId: z.guid(),
  seatIds: z.array(z.guid()).length(1, VALIDATION_MESSAGES.oneSeat),
}) satisfies z.ZodType<unknown, components['schemas']['CreateOrderRequest']>;
export type CreateOrderRequest = z.output<typeof CreateOrderRequestSchema>;
