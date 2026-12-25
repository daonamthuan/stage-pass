import { createHash, randomBytes } from 'node:crypto';

const REFRESH_TOKEN_BYTES = 32;

export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/** A fast hash is enough: 256 random bits cannot be guessed, unlike a password. */
export function digestRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
