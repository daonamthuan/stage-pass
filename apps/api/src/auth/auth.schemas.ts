import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { EmailAddressSchema, normalizeEmail } from '../users/email.js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './password-policy.js';

const MAX_RAW_EMAIL_LENGTH = 320;
const MAX_REFRESH_TOKEN_LENGTH = 128;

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

const RefreshTokenSchema = z.string().min(1).max(MAX_REFRESH_TOKEN_LENGTH);

export const RefreshRequestSchema = z.strictObject({
  refreshToken: RefreshTokenSchema,
}) satisfies z.ZodType<components['schemas']['RefreshRequest']>;

export type RefreshRequest = z.output<typeof RefreshRequestSchema>;

export const LogoutRequestSchema = z.strictObject({
  refreshToken: RefreshTokenSchema,
}) satisfies z.ZodType<components['schemas']['LogoutRequest']>;

export type LogoutRequest = z.output<typeof LogoutRequestSchema>;
