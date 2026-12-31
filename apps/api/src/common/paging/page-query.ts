import { z } from 'zod';

import { VALIDATION_MESSAGES } from '../validation/validation-messages.js';
import { PageCursorSchema } from './page-cursor.js';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const PageSizeSchema = z
  .string(VALIDATION_MESSAGES.wholeNumber)
  .regex(/^\d+$/, VALIDATION_MESSAGES.wholeNumber)
  .transform(Number)
  .pipe(z.number().min(1).max(MAX_PAGE_SIZE));

export const PageQuerySchema = z.strictObject({
  limit: PageSizeSchema.default(DEFAULT_PAGE_SIZE),
  cursor: PageCursorSchema.optional(),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;
