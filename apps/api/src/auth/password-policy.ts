export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/** Counts characters, not UTF-16 units. */
function lengthOf(password: string): number {
  return Array.from(password).length;
}

export function isPasswordTooLong(password: string): boolean {
  return lengthOf(password) > MAX_PASSWORD_LENGTH;
}

export function hasAllowedPasswordLength(password: string): boolean {
  return lengthOf(password) >= MIN_PASSWORD_LENGTH && !isPasswordTooLong(password);
}
