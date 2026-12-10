/**
 * Injection token for the stream that Pino writes log lines to. The logging module
 * provides `process.stdout`; integration tests override it with an in-memory stream
 * to assert on the log output (AC-01.8).
 */
export const LOG_DESTINATION = Symbol('LOG_DESTINATION');
