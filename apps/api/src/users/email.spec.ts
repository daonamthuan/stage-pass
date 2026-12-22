import { normalizeEmail } from './email.js';

describe('normalizeEmail (FR-002)', () => {
  it.each([
    ['surrounding whitespace', ' \tana@example.com\n '],
    ['mixed case', 'Ana@Example.COM'],
    ['both', '  ANA@example.com '],
    ['an already normalized address', 'ana@example.com'],
  ])('normalizes %s', (_case, email) => {
    expect(normalizeEmail(email)).toBe('ana@example.com');
  });
});
