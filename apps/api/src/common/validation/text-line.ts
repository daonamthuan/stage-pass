import { z } from 'zod';

import { VALIDATION_MESSAGES } from './validation-messages.js';

const PLAIN_TEXT_LINE = /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]*$/u;

export function textLine(maxLength: number): z.ZodString {
  return z
    .string()
    .max(maxLength)
    .trim()
    .min(1)
    .regex(PLAIN_TEXT_LINE, VALIDATION_MESSAGES.plainTextLine);
}
