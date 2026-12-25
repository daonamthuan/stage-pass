import { readFileSync } from 'node:fs';

import { EnvValidationError, parseEnv } from './env.schema.js';

// FR-007: configuration is validated at start-up, and every bad variable is named.
// No AC covers it, so the tests carry the FR code (plan.md).

const SECRET = 'unit-tests-only-jwt-access-secret-value';
const ADMIN_EMAIL = 'admin@example.com';
const ADMIN_PASSWORD = 'first-password';

const VALID_ENV = {
  DATABASE_URL: 'postgresql://stagepass:change-me@localhost:5432/stagepass',
  API_PORT: '3000',
  LOG_LEVEL: 'info',
  NODE_ENV: 'development',
  JWT_ACCESS_SECRET: SECRET,
};

const REQUIRED_ENV = {
  DATABASE_URL: VALID_ENV.DATABASE_URL,
  JWT_ACCESS_SECRET: SECRET,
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
      jwtAccessSecret: SECRET,
    });
  });

  it('FR-007: applies the documented defaults when optional variables are missing', () => {
    expect(parseEnv(REQUIRED_ENV)).toEqual({
      databaseUrl: VALID_ENV.DATABASE_URL,
      apiPort: 3000,
      logLevel: 'info',
      nodeEnv: 'development',
      jwtAccessSecret: SECRET,
    });
  });

  it('FR-007: reports a missing DATABASE_URL and an out-of-range API_PORT by name in one error', () => {
    const error = catchError(() => parseEnv({ API_PORT: '70000', JWT_ACCESS_SECRET: SECRET }));

    expect(error).toBeInstanceOf(EnvValidationError);
    const { variables } = error as EnvValidationError;
    expect([...variables].sort()).toEqual(['API_PORT', 'DATABASE_URL']);
    expect((error as Error).message).toBe(
      'Invalid configuration: DATABASE_URL is required; API_PORT must be at most 65535',
    );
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

  it.each([
    ['missing', undefined, 'is required'],
    ['31 characters long', 'k'.repeat(31), 'must be at least 32 characters long'],
  ])(
    'AC-08.7: refuses a secret that is %s, with the name and without the value',
    (_case, secret, message) => {
      const error = catchError(() => parseEnv({ ...VALID_ENV, JWT_ACCESS_SECRET: secret }));

      expect((error as Error).message).toBe(`Invalid configuration: JWT_ACCESS_SECRET ${message}`);
    },
  );

  it('AC-08.7: accepts a secret of 32 characters', () => {
    const secret = 'k'.repeat(32);

    expect(parseEnv({ ...VALID_ENV, JWT_ACCESS_SECRET: secret }).jwtAccessSecret).toBe(secret);
  });

  it('AC-08.7: refuses the placeholder of .env.example', () => {
    const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
    const placeholder = /^JWT_ACCESS_SECRET=(.*)$/m.exec(example)?.[1];

    expect(placeholder).toBeDefined();
    const error = catchError(() => parseEnv({ ...VALID_ENV, JWT_ACCESS_SECRET: placeholder }));
    expect((error as EnvValidationError).variables).toEqual(['JWT_ACCESS_SECRET']);
  });

  it('AC-11.6: has no initial admin when neither variable is set', () => {
    expect(parseEnv(VALID_ENV)).not.toHaveProperty('initialAdmin');
  });

  it.each([8, 128])('AC-11.7: accepts an admin with a password of %i characters', (length) => {
    const password = 'p'.repeat(length);

    const { initialAdmin } = parseEnv({
      ...VALID_ENV,
      INITIAL_ADMIN_EMAIL: ' Admin@Example.com ',
      INITIAL_ADMIN_PASSWORD: password,
    });

    expect(initialAdmin).toEqual({ email: ADMIN_EMAIL, password });
  });

  it.each([
    [
      'an email alone',
      { INITIAL_ADMIN_EMAIL: ADMIN_EMAIL },
      'INITIAL_ADMIN_PASSWORD is required when INITIAL_ADMIN_EMAIL is set',
    ],
    [
      'a password alone',
      { INITIAL_ADMIN_PASSWORD: ADMIN_PASSWORD },
      'INITIAL_ADMIN_EMAIL is required when INITIAL_ADMIN_PASSWORD is set',
    ],
    [
      'an empty email',
      { INITIAL_ADMIN_EMAIL: '', INITIAL_ADMIN_PASSWORD: ADMIN_PASSWORD },
      'INITIAL_ADMIN_EMAIL must be a valid email address',
    ],
    [
      'an empty password',
      { INITIAL_ADMIN_EMAIL: ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD: '' },
      'INITIAL_ADMIN_PASSWORD must be at least 8 characters long',
    ],
    [
      'an empty email alone',
      { INITIAL_ADMIN_EMAIL: '' },
      'INITIAL_ADMIN_EMAIL must be a valid email address; INITIAL_ADMIN_PASSWORD is required when INITIAL_ADMIN_EMAIL is set',
    ],
    [
      'a text that is no email address',
      { INITIAL_ADMIN_EMAIL: 'admin@', INITIAL_ADMIN_PASSWORD: ADMIN_PASSWORD },
      'INITIAL_ADMIN_EMAIL must be a valid email address',
    ],
    [
      'a password of 7 characters',
      { INITIAL_ADMIN_EMAIL: ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD: 'hunter2' },
      'INITIAL_ADMIN_PASSWORD must be at least 8 characters long',
    ],
    [
      'a password of 129 characters',
      { INITIAL_ADMIN_EMAIL: ADMIN_EMAIL, INITIAL_ADMIN_PASSWORD: ADMIN_PASSWORD.padEnd(129, '-') },
      'INITIAL_ADMIN_PASSWORD must be at most 128 characters long',
    ],
    [
      'an email alone and a wrong port',
      { API_PORT: '70000', INITIAL_ADMIN_EMAIL: ADMIN_EMAIL },
      'API_PORT must be at most 65535; INITIAL_ADMIN_PASSWORD is required when INITIAL_ADMIN_EMAIL is set',
    ],
  ])('AC-11.7: refuses %s, with the name and without the value', (_case, env, message) => {
    const error = catchError(() => parseEnv({ ...VALID_ENV, ...env }));

    expect((error as Error).message).toBe(`Invalid configuration: ${message}`);
    for (const value of Object.values<string>(env).filter((text) => text !== '')) {
      expect(JSON.stringify(error)).not.toContain(value);
    }
  });

  it('AC-11.7: refuses the admin of .env.example', () => {
    const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
    const admin = Object.fromEntries(
      Array.from(example.matchAll(/^# (INITIAL_ADMIN_\w+)=(.*)$/gm), ([, name, value]) => [
        name,
        value,
      ]),
    ) as Record<string, string>;

    expect(Object.keys(admin)).toEqual(['INITIAL_ADMIN_EMAIL', 'INITIAL_ADMIN_PASSWORD']);
    const error = catchError(() => parseEnv({ ...VALID_ENV, ...admin }));
    expect((error as EnvValidationError).variables).toEqual(['INITIAL_ADMIN_PASSWORD']);
  });
});
