import { z } from 'zod';

export const MAX_EMAIL_LENGTH = 254;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Expects a normalized address. */
export function isEmailAddress(email: string): boolean {
  return z.email().max(MAX_EMAIL_LENGTH).safeParse(email).success;
}
