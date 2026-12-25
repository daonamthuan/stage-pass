import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { EmailAddressSchema, normalizeEmail } from '../users/email.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './password-policy.js';

/** Longer than a valid address, so surrounding spaces do not push one over the limit. */
const MAX_RAW_EMAIL_LENGTH = 320;

const EmailSchema = z
  .string()
  .max(MAX_RAW_EMAIL_LENGTH)
  .transform(normalizeEmail)
  .pipe(EmailAddressSchema);

export const RegisterRequestSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
}) satisfies z.ZodType<components['schemas']['RegisterRequest']>;

export type RegisterRequest = z.output<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.strictObject({
  email: EmailSchema,
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
}) satisfies z.ZodType<components['schemas']['LoginRequest']>;

export type LoginRequest = z.output<typeof LoginRequestSchema>;
