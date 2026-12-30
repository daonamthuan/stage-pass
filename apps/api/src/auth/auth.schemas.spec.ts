import { validationMessage } from '../common/validation/validation-messages.js';
import {
  LoginRequestSchema,
  LogoutRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
} from './auth.schemas.js';

const VALID = { email: 'ana@example.com', password: 'a valid password' };

function addressOfLength(length: number): string {
  const suffix = `.${'b'.repeat(60)}.${'c'.repeat(60)}.example.com`;
  const local = 'a'.repeat(60);
  const label = 'd'.repeat(length - suffix.length - local.length - 1);
  return `${local}@${label}${suffix}`;
}

function isAccepted(change: Partial<typeof VALID>): boolean {
  return RegisterRequestSchema.safeParse({ ...VALID, ...change }).success;
}

describe('RegisterRequestSchema', () => {
  it('AC-07.3: accepts a 320-character email that is a 254-character address without its spaces', () => {
    const address = addressOfLength(254);
    const sent = address.toUpperCase().padStart(300).padEnd(320);

    expect(sent).toHaveLength(320);
    expect(RegisterRequestSchema.parse({ ...VALID, email: sent }).email).toBe(address);
  });

  it.each([
    ['321 characters as sent', addressOfLength(254).padEnd(321)],
    ['an address of 255 characters', addressOfLength(255)],
    ['only spaces', '     '],
    ['no text', ''],
    ['no domain', 'ana@'],
    ['a last part with a digit', 'ana@example.c0m'],
    ['a domain part that ends with a hyphen', 'ana@example-.com'],
    ['two dots in a row', 'a..na@example.com'],
    ['an accented letter', 'ân@example.com'],
    ['a sign that is not allowed', 'a!na@example.com'],
    ['a NUL character', 'a\0na@example.com'],
  ])('AC-07.3, AC-08.3: refuses an email with %s, with one error', (_case, email) => {
    for (const schema of [RegisterRequestSchema, LoginRequestSchema]) {
      const { error } = schema.safeParse({ ...VALID, email });

      expect(error?.issues.map(({ path }) => path)).toEqual([['email']]);
    }
  });

  it.each([
    "o'brien+tickets@example.com",
    "ana'@example.com",
    'a.na-b_c@example.com',
    'ana@xn--v-d-ova.vn',
    'ana@xn--e1afmkfd.xn--p1ai',
  ])('AC-07.3: accepts the unusual address %s', (email) => {
    expect(isAccepted({ email })).toBe(true);
  });

  it.each([
    [7, false],
    [8, true],
    [128, true],
    [129, false],
  ])('AC-07.3: a password of %i characters is accepted: %s', (length, expected) => {
    expect(isAccepted({ password: 'a'.repeat(length) })).toBe(expected);
    expect(isAccepted({ password: '🎫'.repeat(length) })).toBe(expected);
  });

  it('AC-07.3: says what each field must look like', () => {
    const body = { email: 'ana', password: 'short' };

    const { error } = RegisterRequestSchema.safeParse(body, { error: validationMessage });

    expect(error?.issues.map(({ message }) => message)).toEqual([
      'must be a valid email address',
      'must be at least 8 characters long',
    ]);
  });

  it('AC-07.3: keeps the spaces and the case of a password', () => {
    const password = ' Secret ';

    expect(RegisterRequestSchema.parse({ ...VALID, password }).password).toBe(password);
  });
});

describe('LoginRequestSchema', () => {
  function isLoginAccepted(change: Partial<typeof VALID>): boolean {
    return LoginRequestSchema.safeParse({ ...VALID, ...change }).success;
  }

  it.each([
    [0, false],
    [1, true],
    [128, true],
    [129, false],
  ])('AC-08.3: a password of %i characters is accepted: %s', (length, expected) => {
    expect(isLoginAccepted({ password: 'a'.repeat(length) })).toBe(expected);
    expect(isLoginAccepted({ password: '🎫'.repeat(length) })).toBe(expected);
  });

  it('AC-08.1: accepts a 320-character email and normalizes it like a registration', () => {
    const address = addressOfLength(254);
    const sent = address.toUpperCase().padStart(300).padEnd(320);

    expect(LoginRequestSchema.parse({ ...VALID, email: sent }).email).toBe(address);
  });

  it('AC-08.3: refuses a field it does not know', () => {
    expect(LoginRequestSchema.safeParse({ ...VALID, role: 'admin' }).success).toBe(false);
  });
});

describe.each([
  ['RefreshRequestSchema', 'AC-12.4', RefreshRequestSchema],
  ['LogoutRequestSchema', 'AC-41.4', LogoutRequestSchema],
])('%s', (_name, criterion, schema) => {
  it.each([
    [0, false],
    [1, true],
    [128, true],
    [129, false],
  ])(`${criterion}: a refresh token of %i characters is accepted: %s`, (length, expected) => {
    for (const refreshToken of ['a'.repeat(length), '🎫'.repeat(length)]) {
      expect(schema.safeParse({ refreshToken }).success).toBe(expected);
    }
  });

  it(`${criterion}: refuses a field it does not know`, () => {
    const body = { refreshToken: 'a', remember: true };

    expect(schema.safeParse(body).success).toBe(false);
  });
});
