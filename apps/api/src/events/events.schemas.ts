import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { textLine } from '../common/validation/text-line.js';
import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { SellingMode } from '../generated/prisma/client.js';
import { EventCursorSchema } from './event-cursor.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const MAX_TEXT_LENGTH = 200;
const MAX_SEATS_PER_ORDER = 10;
const LAST_YEAR = 9999;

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

const TextLineSchema = textLine(MAX_TEXT_LENGTH);

const StartsAtSchema = z.iso
  .datetime({ offset: true })
  .transform((text) => new Date(text))
  .refine((startsAt) => startsAt > new Date(), VALIDATION_MESSAGES.inFuture)
  .refine(
    (startsAt) => startsAt.getUTCFullYear() <= LAST_YEAR,
    VALIDATION_MESSAGES.notAfterYear(LAST_YEAR),
  );

export const CreateEventRequestSchema = z.strictObject({
  name: TextLineSchema,
  venue: TextLineSchema,
  startsAt: StartsAtSchema,
  sellingMode: z.enum(SellingMode),
  maxSeatsPerOrder: z.int().min(1).max(MAX_SEATS_PER_ORDER),
}) satisfies z.ZodType<unknown, components['schemas']['CreateEventRequest']>;
export type CreateEventRequest = z.output<typeof CreateEventRequestSchema>;
