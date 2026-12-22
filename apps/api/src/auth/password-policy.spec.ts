import { hasAllowedPasswordLength } from './password-policy.js';

describe('password policy (FR-003)', () => {
  it.each([
    [7, false],
    [8, true],
    [128, true],
    [129, false],
  ])('a password of %i characters: allowed = %s', (length, isAllowed) => {
    expect(hasAllowedPasswordLength('a'.repeat(length))).toBe(isAllowed);
    // One character, but two UTF-16 units.
    expect(hasAllowedPasswordLength('🎫'.repeat(length))).toBe(isAllowed);
  });

  it('counts surrounding spaces, which are part of the password', () => {
    expect(hasAllowedPasswordLength(' secret ')).toBe(true);
  });
});
