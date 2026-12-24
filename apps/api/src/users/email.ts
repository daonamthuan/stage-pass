import { z } from 'zod';

const MAX_EMAIL_LENGTH = 254;

// Zod's own pattern refuses an international last part (`.xn--p1ai`) and an apostrophe right
// before the `@`, and accepts a domain part that ends with a hyphen.
const EMAIL_ADDRESS =
  /^(?:[a-z0-9_'+-]+\.)*[a-z0-9_'+-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]*[a-z0-9])$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Expects a normalized address. */
export const EmailAddressSchema = z.email({ pattern: EMAIL_ADDRESS }).max(MAX_EMAIL_LENGTH);
