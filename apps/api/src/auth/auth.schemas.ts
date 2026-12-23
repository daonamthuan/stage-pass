import type { components } from '@stagepass/contracts';
import { z } from 'zod';

import { isEmailAddress, MAX_EMAIL_LENGTH, normalizeEmail } from '../users/email.js';
import {
  hasAllowedPasswordLength,
  isPasswordTooLong,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from './password-policy.js';

/** Longer than a valid address, so surrounding spaces do not push one over the limit. */
const MAX_RAW_EMAIL_LENGTH = 320;
const MAX_REFRESH_TOKEN_LENGTH = 128;

const requiredString = z
  .string({ error: 'is required and must be a string' })
  .min(1, { error: 'must not be empty' });

const normalizedEmailSchema = requiredString
  .max(MAX_RAW_EMAIL_LENGTH, {
    error: `must be at most ${String(MAX_RAW_EMAIL_LENGTH)} characters long`,
  })
  .transform(normalizeEmail);

const newEmailSchema = normalizedEmailSchema.refine(isEmailAddress, {
  error: `must be a valid email address of at most ${String(MAX_EMAIL_LENGTH)} characters`,
});

const newPasswordSchema = z
  .string({ error: 'is required and must be a string' })
  .refine(hasAllowedPasswordLength, {
    error: `must be ${String(MIN_PASSWORD_LENGTH)} to ${String(MAX_PASSWORD_LENGTH)} characters long`,
  });

// Counts characters like the contract does; `max` would count UTF-16 units.
const refreshTokenSchema = requiredString.refine(
  (token) => Array.from(token).length <= MAX_REFRESH_TOKEN_LENGTH,
  { error: `must be at most ${String(MAX_REFRESH_TOKEN_LENGTH)} characters long` },
);

export const RegisterRequestSchema = z.strictObject({
  email: newEmailSchema,
  password: newPasswordSchema,
}) satisfies z.ZodType<components['schemas']['RegisterRequest']>;

export type RegisterRequest = z.output<typeof RegisterRequestSchema>;

/** A malformed email passes here and fails as wrong credentials, which reveals nothing. */
export const LoginRequestSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: requiredString.refine((password) => !isPasswordTooLong(password), {
    error: `must be at most ${String(MAX_PASSWORD_LENGTH)} characters long`,
  }),
}) satisfies z.ZodType<components['schemas']['LoginRequest']>;

export type LoginRequest = z.output<typeof LoginRequestSchema>;

/** A malformed token passes here and gets the same answer as an unknown one. */
export const RefreshRequestSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
}) satisfies z.ZodType<components['schemas']['RefreshRequest']>;

export type RefreshRequest = z.output<typeof RefreshRequestSchema>;

export const LogoutRequestSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
}) satisfies z.ZodType<components['schemas']['LogoutRequest']>;

export type LogoutRequest = z.output<typeof LogoutRequestSchema>;
