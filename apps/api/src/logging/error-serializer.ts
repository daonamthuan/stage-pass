interface LoggedError {
  type: string;
  message: string;
  stack: string;
  code?: unknown;
}

const PRINTS_ARGUMENTS = 'PrismaClientValidationError';

function isLoggedError(error: unknown): error is LoggedError {
  return typeof error === 'object' && error !== null && 'message' in error && 'stack' in error;
}

function framesOf(stack: string): string {
  return stack
    .split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}

/**
 * Takes the output of Pino's own serializer. Database errors quote the row being written, which
 * may hold a password hash (research R12).
 */
export function serializeError(error: unknown): LoggedError {
  if (!isLoggedError(error)) {
    return { type: typeof error, message: 'The thrown value is not an error.', stack: '' };
  }
  const { type, message, stack, code } = error;
  if (stack.includes(PRINTS_ARGUMENTS)) {
    return {
      type,
      message: `${PRINTS_ARGUMENTS}: message not logged, because it prints the query's arguments.`,
      stack: framesOf(stack),
    };
  }
  return { type, message, stack, ...(code !== undefined && { code }) };
}
