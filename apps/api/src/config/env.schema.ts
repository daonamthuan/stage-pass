import { z } from 'zod';

import { RegisterRequestSchema } from '../auth/auth.schemas.js';
import {
  VALIDATION_MESSAGES,
  validationMessage,
} from '../common/validation/validation-messages.js';

// Error messages never contain the values, which may be secrets.

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
export const NODE_ENVS = ['development', 'test', 'production'] as const;

const DEFAULT_API_PORT = 3000;
const MAX_PORT = 65_535;
const MIN_SECRET_LENGTH = 32;

export type LogLevel = (typeof LOG_LEVELS)[number];
export type NodeEnv = (typeof NODE_ENVS)[number];

export interface InitialAdmin {
  email: string;
  password: string;
}

export interface AppConfig {
  databaseUrl: string;
  apiPort: number;
  logLevel: LogLevel;
  nodeEnv: NodeEnv;
  jwtAccessSecret: string;
  initialAdmin?: InitialAdmin;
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
    DATABASE_URL: z.string().refine(isPostgresUrl, { error: VALIDATION_MESSAGES.postgresUrl }),
    API_PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_API_PORT),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    NODE_ENV: z.enum(NODE_ENVS).default('development'),
    JWT_ACCESS_SECRET: z.string().min(MIN_SECRET_LENGTH),
    INITIAL_ADMIN_EMAIL: RegisterRequestSchema.shape.email.optional(),
    INITIAL_ADMIN_PASSWORD: RegisterRequestSchema.shape.password.optional(),
  })
  .refine(
    (env) => env.INITIAL_ADMIN_EMAIL === undefined || env.INITIAL_ADMIN_PASSWORD !== undefined,
    {
      path: ['INITIAL_ADMIN_PASSWORD'],
      error: VALIDATION_MESSAGES.requiredWith('INITIAL_ADMIN_EMAIL'),
      when: () => true,
    },
  )
  .refine(
    (env) => env.INITIAL_ADMIN_PASSWORD === undefined || env.INITIAL_ADMIN_EMAIL !== undefined,
    {
      path: ['INITIAL_ADMIN_EMAIL'],
      error: VALIDATION_MESSAGES.requiredWith('INITIAL_ADMIN_PASSWORD'),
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
  const result = envSchema.safeParse(env, { error: validationMessage });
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
