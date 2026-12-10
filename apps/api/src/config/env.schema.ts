import { z } from 'zod';

// API configuration (data-model.md "API configuration"), validated once at start-up
// (FR-007, SEC-INPUT-001). Error messages never contain the values, which may be secrets.

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
export const NODE_ENVS = ['development', 'test', 'production'] as const;

const DEFAULT_API_PORT = 3000;
const MAX_PORT = 65_535;

export type LogLevel = (typeof LOG_LEVELS)[number];
export type NodeEnv = (typeof NODE_ENVS)[number];

export interface AppConfig {
  databaseUrl: string;
  apiPort: number;
  logLevel: LogLevel;
  nodeEnv: NodeEnv;
}

export interface EnvIssue {
  variable: string;
  message: string;
}

/** Thrown when the environment breaks a rule; lists every bad variable, never their values. */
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

/**
 * A `postgresql://` URL with a host. The prefix check matters: `new URL('postgresql:stagepass')`
 * also parses with protocol `postgresql:`, but has no host.
 */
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

/* eslint-disable @typescript-eslint/naming-convention -- keys are environment variable names */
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
  })
  .transform((env): AppConfig => ({
    databaseUrl: env.DATABASE_URL,
    apiPort: env.API_PORT,
    logLevel: env.LOG_LEVEL,
    nodeEnv: env.NODE_ENV,
  }));
/* eslint-enable @typescript-eslint/naming-convention */

/** Parses the environment into typed config, or throws an EnvValidationError naming every bad variable. */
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
