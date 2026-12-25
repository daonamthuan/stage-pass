import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { EventCursorSchema } from './event-cursor.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// `z.coerce.number()` would also read `0x10` and `1e1`.
const PageSizeSchema = z
  .string(VALIDATION_MESSAGES.wholeNumber)
  .regex(/^\d+$/, VALIDATION_MESSAGES.wholeNumber)
  .transform(Number)
  .pipe(z.number().min(1).max(MAX_PAGE_SIZE));

export const ListEventsQuerySchema = z
  .object({
    limit: PageSizeSchema.default(DEFAULT_PAGE_SIZE),
    cursor: EventCursorSchema.optional(),
  })
  .strict();
export type ListEventsQuery = z.infer<typeof ListEventsQuerySchema>;

export const EventParamsSchema = z.object({ eventId: z.guid() }).strict();
export type EventParams = z.infer<typeof EventParamsSchema>;
