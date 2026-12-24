import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { EmailAddressSchema, normalizeEmail } from '../users/email.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './password-policy.js';

/** Longer than a valid address, so surrounding spaces do not push one over the limit. */
const MAX_RAW_EMAIL_LENGTH = 320;

export const RegisterRequestSchema = z.strictObject({
  email: z.string().max(MAX_RAW_EMAIL_LENGTH).transform(normalizeEmail).pipe(EmailAddressSchema),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
}) satisfies z.ZodType<components['schemas']['RegisterRequest']>;

export type RegisterRequest = z.output<typeof RegisterRequestSchema>;
