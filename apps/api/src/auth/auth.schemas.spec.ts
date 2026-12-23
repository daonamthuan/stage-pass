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

function isAccepted(change: object): boolean {
  return RegisterRequestSchema.safeParse({ ...VALID, ...change }).success;
}

describe('RegisterRequestSchema: contract boundaries (research R6)', () => {
  it('accepts a 320-character raw email that normalizes to 254 characters', () => {
    const address = addressOfLength(254);
    const raw = address.toUpperCase().padStart(300).padEnd(320);

    const result = RegisterRequestSchema.parse({ ...VALID, email: raw });

    expect(address).toHaveLength(254);
    expect(raw).toHaveLength(320);
    expect(result.email).toBe(address);
  });

  it.each([
    ['321 raw characters', addressOfLength(254).padEnd(321)],
    ['255 characters after normalizing', addressOfLength(255)],
    ['only spaces', '     '],
    ['no domain', 'ana@'],
  ])('refuses an email with %s, with one error', (_case, email) => {
    const result = RegisterRequestSchema.safeParse({ ...VALID, email });

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['email']]);
  });

  it.each([
    [7, false],
    [8, true],
    [128, true],
    [129, false],
  ])('a password of %i characters: accepted = %s', (length, expected) => {
    expect(isAccepted({ password: 'a'.repeat(length) })).toBe(expected);
    expect(isAccepted({ password: '🎫'.repeat(length) })).toBe(expected);
  });

  it('keeps the password exactly as sent', () => {
    const password = ' Spaces And Case ';

    expect(RegisterRequestSchema.parse({ ...VALID, password }).password).toBe(password);
  });

  it('refuses unknown fields', () => {
    expect(isAccepted({ role: 'admin' })).toBe(false);
  });
});

describe('LoginRequestSchema: contract boundaries (research R6)', () => {
  it.each([
    ['a malformed email', { email: 'a' }, true],
    ['a 320-character email', { email: 'a'.repeat(320) }, true],
    ['a 321-character email', { email: 'a'.repeat(321) }, false],
    ['an empty email', { email: '' }, false],
    ['a 1-character password', { password: 'a' }, true],
    ['a 128-character password', { password: '🎫'.repeat(128) }, true],
    ['a 129-character password', { password: 'a'.repeat(129) }, false],
    ['an empty password', { password: '' }, false],
    ['an unknown field', { role: 'admin' }, false],
  ])('%s: accepted = %s', (_case, change, expected) => {
    expect(LoginRequestSchema.safeParse({ ...VALID, ...change }).success).toBe(expected);
  });

  it('normalizes the email', () => {
    expect(LoginRequestSchema.parse({ ...VALID, email: ' ANA@Example.com' }).email).toBe(
      'ana@example.com',
    );
  });
});

describe.each([
  ['RefreshRequestSchema', RefreshRequestSchema],
  ['LogoutRequestSchema', LogoutRequestSchema],
])('%s: contract boundaries (research R6)', (_name, schema) => {
  it.each([
    ['a 1-character token', { refreshToken: 'a' }, true],
    ['a 128-character token', { refreshToken: '🎫'.repeat(128) }, true],
    ['a 129-character token', { refreshToken: 'a'.repeat(129) }, false],
    ['an empty token', { refreshToken: '' }, false],
    ['a token that is not a string', { refreshToken: 1 }, false],
    ['no token', {}, false],
    ['an unknown field', { refreshToken: 'a', userId: 'b' }, false],
  ])('%s: accepted = %s', (_case, body, expected) => {
    expect(schema.safeParse(body).success).toBe(expected);
  });
});
