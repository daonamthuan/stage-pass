import { z } from 'zod';

import {
  hasAllowedPasswordLength,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from '../auth/password-policy.js';
import { isEmailAddress, MAX_EMAIL_LENGTH, normalizeEmail } from '../users/email.js';

// Error messages never contain the values, which may be secrets.

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
export const NODE_ENVS = ['development', 'test', 'production'] as const;

const DEFAULT_API_PORT = 3000;
const MAX_PORT = 65_535;
const MIN_SECRET_LENGTH = 32;

export type LogLevel = (typeof LOG_LEVELS)[number];
export type NodeEnv = (typeof NODE_ENVS)[number];

export interface InitialAdminConfig {
  email: string;
  password: string;
}

export interface AppConfig {
  databaseUrl: string;
  apiPort: number;
  logLevel: LogLevel;
  nodeEnv: NodeEnv;
  jwtAccessSecret: string;
  initialAdmin?: InitialAdminConfig;
}

export interface EnvIssue {
  variable: string;
  message: string;
}

export class EnvValidationError extends Error {
  override readonly name = 'EnvValidationError';
  readonly variables: readonly string[];

  constructor(readonly issues: readonly EnvIssue[]) {
    super(
      `Invalid configuration: ${issues.map((issue) => `${issue.variable} ${issue.message}`).join('; ')}`,
    );
    this.variables = [...new Set(issues.map((issue) => issue.variable))];
  }
}

const POSTGRES_URL_PREFIX = 'postgresql://';

/** The prefix check matters: `new URL('postgresql:stagepass')` also parses, but has no host. */
function isPostgresUrl(value: string): boolean {
  if (!value.startsWith(POSTGRES_URL_PREFIX)) {
    return false;
  }
  try {
    return new URL(value).hostname !== '';
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    DATABASE_URL: z
      .string({ error: 'is required' })
      .refine(isPostgresUrl, { error: 'must be a postgresql:// URL with a host' }),
    API_PORT: z.coerce
      .number({ error: 'must be a whole number' })
      .int({ error: 'must be a whole number' })
      .min(1, { error: `must be between 1 and ${String(MAX_PORT)}` })
      .max(MAX_PORT, { error: `must be between 1 and ${String(MAX_PORT)}` })
      .default(DEFAULT_API_PORT),
    LOG_LEVEL: z
      .enum(LOG_LEVELS, { error: `must be one of ${LOG_LEVELS.join(', ')}` })
      .default('info'),
    NODE_ENV: z
      .enum(NODE_ENVS, { error: `must be one of ${NODE_ENVS.join(', ')}` })
      .default('development'),
    JWT_ACCESS_SECRET: z.string({ error: 'is required' }).min(MIN_SECRET_LENGTH, {
      error: `must be at least ${String(MIN_SECRET_LENGTH)} characters long`,
    }),
    INITIAL_ADMIN_EMAIL: z
      .string()
      .refine((email) => isEmailAddress(normalizeEmail(email)), {
        error: `must be a valid email address of at most ${String(MAX_EMAIL_LENGTH)} characters`,
      })
      .optional(),
    INITIAL_ADMIN_PASSWORD: z
      .string()
      .refine(hasAllowedPasswordLength, {
        error: `must be ${String(MIN_PASSWORD_LENGTH)} to ${String(MAX_PASSWORD_LENGTH)} characters long`,
      })
      .optional(),
  })
  // `when` runs both checks even if another variable is invalid, so one error names them all.
  .refine(
    (env) => env.INITIAL_ADMIN_EMAIL === undefined || env.INITIAL_ADMIN_PASSWORD !== undefined,
    {
      path: ['INITIAL_ADMIN_PASSWORD'],
      error: 'is required when INITIAL_ADMIN_EMAIL is set',
      when: () => true,
    },
  )
  .refine(
    (env) => env.INITIAL_ADMIN_PASSWORD === undefined || env.INITIAL_ADMIN_EMAIL !== undefined,
    {
      path: ['INITIAL_ADMIN_EMAIL'],
      error: 'is required when INITIAL_ADMIN_PASSWORD is set',
      when: () => true,
    },
  )
  .transform((env): AppConfig => ({
    databaseUrl: env.DATABASE_URL,
    apiPort: env.API_PORT,
    logLevel: env.LOG_LEVEL,
    nodeEnv: env.NODE_ENV,
    jwtAccessSecret: env.JWT_ACCESS_SECRET,
    ...(env.INITIAL_ADMIN_EMAIL !== undefined &&
      env.INITIAL_ADMIN_PASSWORD !== undefined && {
        initialAdmin: { email: env.INITIAL_ADMIN_EMAIL, password: env.INITIAL_ADMIN_PASSWORD },
      }),
  }));

export function parseEnv(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => ({
        variable: String(issue.path[0] ?? '(environment)'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
