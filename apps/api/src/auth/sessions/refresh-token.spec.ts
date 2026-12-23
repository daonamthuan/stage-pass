import { digestRefreshToken, generateRefreshToken, isRefreshToken } from './refresh-token.js';

describe('refresh tokens (research R3)', () => {
  it('generates a different 43-character base64url token each time', () => {
    const tokens = Array.from({ length: 100 }, generateRefreshToken);

    expect(new Set(tokens).size).toBe(100);
    expect(tokens.every((token) => /^[\w-]{43}$/.test(token))).toBe(true);
  });

  it('AC-02.22: recognizes only values that it could have generated', () => {
    const token = generateRefreshToken();

    expect(isRefreshToken(token)).toBe(true);
    for (const value of ['abc', `${token}A`, `${token}\n`, `${token.slice(1)}=`, '\0'.repeat(43)]) {
      expect(isRefreshToken(value)).toBe(false);
    }
  });

  it('AC-02.26: a digest is 64 hex characters and never equals its token', () => {
    const token = generateRefreshToken();
    const digest = digestRefreshToken(token);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toBe(token);
    expect(digestRefreshToken(token)).toBe(digest);
  });

  it('is SHA-256', () => {
    expect(digestRefreshToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
