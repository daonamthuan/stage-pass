/* eslint-disable @typescript-eslint/naming-convention -- keys are environment variable names */
import { EnvValidationError, parseEnv } from './env.schema.js';

// FR-007: configuration is validated at start-up, and every bad variable is named.
// No AC covers it, so the tests carry the FR code (plan.md).

const VALID_ENV = {
  DATABASE_URL: 'postgresql://stagepass:change-me@localhost:5432/stagepass',
  API_PORT: '3000',
  LOG_LEVEL: 'info',
  NODE_ENV: 'development',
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
    });
  });

  it('FR-007: applies the documented defaults when optional variables are missing', () => {
    expect(parseEnv({ DATABASE_URL: VALID_ENV.DATABASE_URL })).toEqual({
      databaseUrl: VALID_ENV.DATABASE_URL,
      apiPort: 3000,
      logLevel: 'info',
      nodeEnv: 'development',
    });
  });

  it('FR-007: reports a missing DATABASE_URL and an out-of-range API_PORT by name in one error', () => {
    const error = catchError(() => parseEnv({ API_PORT: '70000' }));

    expect(error).toBeInstanceOf(EnvValidationError);
    const { variables } = error as EnvValidationError;
    expect([...variables].sort()).toEqual(['API_PORT', 'DATABASE_URL']);
    expect((error as Error).message).toContain('API_PORT');
    expect((error as Error).message).toContain('DATABASE_URL');
  });

  it('FR-007: rejects a DATABASE_URL that is not a postgresql:// URL', () => {
    const error = catchError(() => parseEnv({ DATABASE_URL: 'mysql://user:pass@localhost/db' }));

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
});
