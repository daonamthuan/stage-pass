import { readFileSync } from 'node:fs';
import path from 'node:path';

import { EnvValidationError, parseEnv } from './env.schema.js';

const MIN_SECRET_LENGTH = 32;

const VALID_ENV = {
  DATABASE_URL: 'postgresql://stagepass:change-me@localhost:5432/stagepass',
  API_PORT: '3000',
  LOG_LEVEL: 'info',
  NODE_ENV: 'development',
  JWT_ACCESS_SECRET: 's'.repeat(MIN_SECRET_LENGTH),
};

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the function to throw.');
}

describe('parseEnv', () => {
  it('FR-007: parses a valid environment into typed config', () => {
    expect(parseEnv(VALID_ENV)).toEqual({
      databaseUrl: VALID_ENV.DATABASE_URL,
      apiPort: 3000,
      logLevel: 'info',
      nodeEnv: 'development',
      jwtAccessSecret: VALID_ENV.JWT_ACCESS_SECRET,
    });
  });

  it('FR-007: applies the documented defaults when optional variables are missing', () => {
    const { DATABASE_URL, JWT_ACCESS_SECRET } = VALID_ENV;

    expect(parseEnv({ DATABASE_URL, JWT_ACCESS_SECRET })).toEqual({
      databaseUrl: VALID_ENV.DATABASE_URL,
      apiPort: 3000,
      logLevel: 'info',
      nodeEnv: 'development',
      jwtAccessSecret: VALID_ENV.JWT_ACCESS_SECRET,
    });
  });

  it('FR-007: reports a missing DATABASE_URL and an out-of-range API_PORT by name in one error', () => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, DATABASE_URL: undefined, API_PORT: '70000' }),
    );

    expect(error).toBeInstanceOf(EnvValidationError);
    const { variables } = error as EnvValidationError;
    expect([...variables].sort()).toEqual(['API_PORT', 'DATABASE_URL']);
    expect((error as Error).message).toContain('API_PORT');
    expect((error as Error).message).toContain('DATABASE_URL');
  });

  it('FR-007: rejects a DATABASE_URL that is not a postgresql:// URL', () => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, DATABASE_URL: 'mysql://user:pass@localhost/db' }),
    );

    expect((error as EnvValidationError).variables).toEqual(['DATABASE_URL']);
  });

  it.each(['postgresql:stagepass', 'postgresql:///stagepass', 'postgres://u:p@localhost/db'])(
    'FR-007: rejects %s, which is not a postgresql:// URL with a host',
    (databaseUrl) => {
      const error = catchError(() => parseEnv({ ...VALID_ENV, DATABASE_URL: databaseUrl }));

      expect((error as EnvValidationError).variables).toEqual(['DATABASE_URL']);
    },
  );

  it('FR-007: rejects values outside the LOG_LEVEL and NODE_ENV enums', () => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, LOG_LEVEL: 'verbose', NODE_ENV: 'staging' }),
    );

    expect([...(error as EnvValidationError).variables].sort()).toEqual(['LOG_LEVEL', 'NODE_ENV']);
  });

  it('FR-007: never includes variable values in the error, so secrets do not reach the logs', () => {
    const secretUrl = 'mysql://user:super-secret@localhost/db';

    const error = catchError(() => parseEnv({ DATABASE_URL: secretUrl }));

    expect((error as Error).message).not.toContain('super-secret');
    expect(JSON.stringify(error)).not.toContain('super-secret');
  });

  it('FR-009: reports a missing JWT_ACCESS_SECRET by name', () => {
    const error = catchError(() => parseEnv({ ...VALID_ENV, JWT_ACCESS_SECRET: undefined }));

    expect((error as EnvValidationError).variables).toEqual(['JWT_ACCESS_SECRET']);
  });

  it('FR-009: reports a JWT_ACCESS_SECRET shorter than 32 characters by name', () => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, JWT_ACCESS_SECRET: 's'.repeat(MIN_SECRET_LENGTH - 1) }),
    );

    expect((error as EnvValidationError).variables).toEqual(['JWT_ACCESS_SECRET']);
  });

  it('FR-016: returns the initial admin exactly as configured (the seeder normalizes the email)', () => {
    const config = parseEnv({
      ...VALID_ENV,
      INITIAL_ADMIN_EMAIL: ' Admin@Example.com ',
      INITIAL_ADMIN_PASSWORD: 'eight-ch',
    });

    expect(config.initialAdmin).toEqual({ email: ' Admin@Example.com ', password: 'eight-ch' });
  });

  it.each([
    ['INITIAL_ADMIN_EMAIL', { INITIAL_ADMIN_EMAIL: 'admin@example.com' }],
    ['INITIAL_ADMIN_PASSWORD', { INITIAL_ADMIN_PASSWORD: 'long-enough' }],
  ])('FR-016: names both variables when only %s is set', (_variable, admin) => {
    const error = catchError(() => parseEnv({ ...VALID_ENV, ...admin }));

    const { message } = error as EnvValidationError;
    expect(message).toContain('INITIAL_ADMIN_EMAIL');
    expect(message).toContain('INITIAL_ADMIN_PASSWORD');
  });

  it('FR-016: reports a lone INITIAL_ADMIN_EMAIL together with other bad variables', () => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, API_PORT: '70000', INITIAL_ADMIN_EMAIL: 'admin@example.com' }),
    );

    expect([...(error as EnvValidationError).variables].sort()).toEqual([
      'API_PORT',
      'INITIAL_ADMIN_PASSWORD',
    ]);
  });

  it.each([
    ['not an email', 'not-an-email'],
    ['empty', ''],
    ['longer than 254 characters', `admin@${'a'.repeat(60)}.${'b.'.repeat(100)}com`],
  ])('FR-016: reports an INITIAL_ADMIN_EMAIL that is %s by name', (_case, email) => {
    const error = catchError(() =>
      parseEnv({ ...VALID_ENV, INITIAL_ADMIN_EMAIL: email, INITIAL_ADMIN_PASSWORD: 'long-enough' }),
    );

    expect((error as EnvValidationError).variables).toEqual(['INITIAL_ADMIN_EMAIL']);
  });

  // Each emoji is one character but two UTF-16 units.
  it.each([
    ['7 characters', 'seven-c'],
    ['7 emoji', '🎫'.repeat(7)],
    ['129 characters', 'p'.repeat(129)],
  ])('FR-016: reports an INITIAL_ADMIN_PASSWORD of %s by name', (_case, password) => {
    const error = catchError(() =>
      parseEnv({
        ...VALID_ENV,
        INITIAL_ADMIN_EMAIL: 'admin@example.com',
        INITIAL_ADMIN_PASSWORD: password,
      }),
    );

    expect((error as EnvValidationError).variables).toEqual(['INITIAL_ADMIN_PASSWORD']);
  });

  it('FR-016: accepts an INITIAL_ADMIN_PASSWORD of 128 emoji', () => {
    const password = '🎫'.repeat(128);

    const config = parseEnv({
      ...VALID_ENV,
      INITIAL_ADMIN_EMAIL: 'admin@example.com',
      INITIAL_ADMIN_PASSWORD: password,
    });

    expect(config.initialAdmin?.password).toBe(password);
  });

  it('FR-009, FR-016: refuses the secrets of .env.example, so nobody runs with public ones', () => {
    const file = path.resolve(import.meta.dirname, '../../.env.example');
    const example = Object.fromEntries(
      Array.from(
        readFileSync(file, 'utf8').matchAll(/^(?:# )?([A-Z_]+)=(.*)$/gm),
        ([, name, value]) => [name, value],
      ),
    ) as Record<string, string>;

    const { variables } = catchError(() => parseEnv(example)) as EnvValidationError;

    expect([...variables].sort()).toEqual(['INITIAL_ADMIN_PASSWORD', 'JWT_ACCESS_SECRET']);
  });

  it('FR-009, FR-016: never includes the secret, admin email or admin password in the error', () => {
    const error = catchError(() =>
      parseEnv({
        ...VALID_ENV,
        JWT_ACCESS_SECRET: 'leaky-secret',
        INITIAL_ADMIN_EMAIL: 'leaky-email',
        INITIAL_ADMIN_PASSWORD: 'leaky',
      }),
    );

    expect([...(error as EnvValidationError).variables].sort()).toEqual([
      'INITIAL_ADMIN_EMAIL',
      'INITIAL_ADMIN_PASSWORD',
      'JWT_ACCESS_SECRET',
    ]);
    expect((error as Error).message).not.toContain('leaky');
    expect(JSON.stringify(error)).not.toContain('leaky');
  });
});
