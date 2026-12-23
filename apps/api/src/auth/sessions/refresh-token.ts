import { createHash, randomBytes } from 'node:crypto';

const REFRESH_TOKEN_BYTES = 32;
/** 32 bytes in base64url. */
const REFRESH_TOKEN = /^[\w-]{43}$/;

export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/** False for a value that the server cannot have issued. */
export function isRefreshToken(value: string): boolean {
  return REFRESH_TOKEN.test(value);
}

/** A fast hash is enough: 256 random bits cannot be guessed, unlike a password. */
export function digestRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
