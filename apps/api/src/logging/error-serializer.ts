interface LoggedError {
  type: string;
  message: string;
  stack: string;
  code?: unknown;
}

interface SerializedError extends LoggedError {
  raw: ErrorInChain;
}

interface ErrorInChain {
  name?: string;
  message: string;
  stack?: string;
  code?: unknown;
  cause?: unknown;
  meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
}

const PRINTS_ARGUMENTS = 'PrismaClientValidationError';
const DATA_EXCEPTION_CLASS = '22'; // SQLSTATE class: Postgres quotes the value it cannot convert
const UNREADABLE_ROW = 'P2023'; // Prisma quotes the value, or the whole row, it cannot read
const NOT_LOGGED = 'message not logged, because it can quote data.';

function isErrorLike(value: unknown): value is ErrorInChain {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof value.message === 'string'
  );
}

function isSerializedError(value: unknown): value is SerializedError {
  return isErrorLike(value) && 'raw' in value;
}

function withCauses(error: ErrorInChain): ErrorInChain[] {
  const chain = new Set<ErrorInChain>();
  let current: unknown = error;
  while (isErrorLike(current) && !chain.has(current)) {
    chain.add(current);
    current = current.cause;
  }
  return [...chain];
}

/** What to log for an error whose own message quotes data; undefined when it quotes none. */
function replacementFor({ name = 'Error', code, meta }: ErrorInChain): string | undefined {
  const sqlState = meta?.driverAdapterError?.cause?.originalCode;
  if (typeof sqlState === 'string' && sqlState.startsWith(DATA_EXCEPTION_CLASS)) {
    return `${name}, SQLSTATE ${sqlState}: ${NOT_LOGGED}`;
  }
  if (code === UNREADABLE_ROW) {
    return `${name}, code ${UNREADABLE_ROW}: ${NOT_LOGGED}`;
  }
  return name === PRINTS_ARGUMENTS ? `${name}: ${NOT_LOGGED}` : undefined;
}

/** Cuts the message out first, because the data in it can look like a stack frame. */
function framesOf({ message, stack = '' }: ErrorInChain): string {
  return stack
    .replace(message, '')
    .split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}

/** Takes the output of Pino's own serializer, which copies every property of an error. */
export function serializeError(error: unknown): LoggedError {
  if (!isSerializedError(error)) {
    const message = typeof error === 'string' ? error : 'The thrown value is not an error.';
    return { type: typeof error, message, stack: '' };
  }
  const { type, message, stack, code } = error;
  const chain = withCauses(error.raw);
  const replacement = chain.map(replacementFor).find((text) => text !== undefined);
  return {
    type,
    message: replacement ?? message,
    stack: replacement === undefined ? stack : chain.map(framesOf).join('\ncaused by:\n'),
    ...(code !== undefined && { code }),
  };
}
