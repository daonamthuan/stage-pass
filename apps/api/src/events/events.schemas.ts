import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { SellingMode } from '../generated/prisma/client.js';

const MAX_TEXT_LENGTH = 200;
const MAX_SEATS_PER_ORDER = 10;
const LAST_YEAR = 9999;
const PLAIN_TEXT_LINE = /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]*$/u;

export const EventParamsSchema = z.object({ eventId: z.guid() }).strict();
export type EventParams = z.infer<typeof EventParamsSchema>;

const TextLineSchema = z
  .string()
  .max(MAX_TEXT_LENGTH)
  .trim()
  .min(1)
  .regex(PLAIN_TEXT_LINE, VALIDATION_MESSAGES.plainTextLine);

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
