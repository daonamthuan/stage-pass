// Pino's `*` matches exactly one level, so the top level is listed too.
export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  'passwordHash',
  'refreshToken',
  'accessToken',
  '*.password',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
] as const;
