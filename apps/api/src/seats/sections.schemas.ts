import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { textLine } from '../common/validation/text-line.js';
import { VALIDATION_MESSAGES } from '../common/validation/validation-messages.js';
import { SeatingType } from '../generated/prisma/client.js';

const MAX_NAME_LENGTH = 100;
const MAX_PRICE = 100_000_000;
const MAX_ROWS = 200;
const MAX_SEATS = 10_000;

const SeatCountSchema = z.int().min(1).max(MAX_SEATS);

const COMMON_FIELDS = {
  name: textLine(MAX_NAME_LENGTH),
  price: z.int().min(1).max(MAX_PRICE),
};

export function totalSeats(rows: number[]): number {
  return rows.reduce((total, seats) => total + seats, 0);
}

export const CreateSectionRequestSchema = z.discriminatedUnion('seatingType', [
  z.strictObject({
    ...COMMON_FIELDS,
    seatingType: z.literal(SeatingType.seated),
    // The length first: otherwise 50,000 wrong rows get an answer with 50,000 errors.
    rows: z
      .array(z.custom<number>())
      .min(1)
      .max(MAX_ROWS)
      .pipe(
        z
          .array(SeatCountSchema)
          .refine(
            (rows) => totalSeats(rows) <= MAX_SEATS,
            VALIDATION_MESSAGES.atMostSeatsTogether(MAX_SEATS),
          ),
      ),
  }),
  z.strictObject({
    ...COMMON_FIELDS,
    seatingType: z.literal(SeatingType.standing),
    places: SeatCountSchema,
  }),
]) satisfies z.ZodType<unknown, components['schemas']['CreateSectionRequest']>;
export type CreateSectionRequest = z.output<typeof CreateSectionRequestSchema>;
