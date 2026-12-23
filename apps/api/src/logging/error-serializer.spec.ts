import { pino, stdSerializers } from 'pino';

import { Prisma } from '../generated/prisma/client.js';
import { serializeError } from './error-serializer.js';

const SECRET = 'hunter2';

function logged(err: unknown): { text: string; err: Record<string, unknown> } {
  let text = '';
  const write = (line: string): void => {
    text += line;
  };
  // pino-http applies Pino's own serializer first, so this does too.
  const serializers = { err: (value: Error) => serializeError(stdSerializers.err(value)) };
  pino({ serializers }, { write }).error({ err }, 'Unexpected error');
  return { text, err: (JSON.parse(text) as { err: Record<string, unknown> }).err };
}

function databaseError(message: string, sqlState: string): Error {
  return new Prisma.PrismaClientKnownRequestError(message, {
    code: 'P2010',
    clientVersion: 'any',
    meta: {
      driverAdapterError: { cause: { originalCode: sqlState, detail: `Failing row (${SECRET})` } },
    },
  });
}

const WRAPPINGS: [string, (error: Error) => Error][] = [
  ['on its own', (error) => error],
  ['as a cause', (error) => new Error('Registration failed', { cause: error })],
];

describe('serializeError', () => {
  it.each(WRAPPINGS)('AC-06.6: keeps the constraint but not the refused row, %s', (_case, wrap) => {
    const error = databaseError('violates check constraint "price_is_positive"', '23514');

    const { text, err } = logged(wrap(error));

    expect(text).not.toContain(SECRET);
    expect(err.message).toContain('price_is_positive');
    expect(err.stack).toContain('error-serializer.spec');
  });

  it.each(WRAPPINGS)('AC-06.6: hides a value that cannot be converted, %s', (_case, wrap) => {
    // Its second line looks like a stack frame.
    const message = `invalid input syntax for type uuid: "x\n    at ${SECRET}"`;

    const { text, err } = logged(wrap(databaseError(message, '22P02')));

    expect(text).not.toContain(SECRET);
    expect(err.message).toContain('PrismaClientKnownRequestError, SQLSTATE 22P02');
    expect(err.stack).toContain('error-serializer.spec');
  });

  it.each(WRAPPINGS)('AC-06.6: hides a stored value that Prisma cannot read, %s', (_case, wrap) => {
    const error = new Prisma.PrismaClientKnownRequestError(
      `Value '${SECRET}' not found in enum 'Role'`,
      { code: 'P2023', clientVersion: 'any' },
    );

    const { text, err } = logged(wrap(error));

    expect(text).not.toContain(SECRET);
    expect(err.message).toContain('PrismaClientKnownRequestError, code P2023');
    expect(err.stack).toContain('error-serializer.spec');
  });

  it.each(WRAPPINGS)('AC-06.6: hides the arguments of a call Prisma refuses, %s', (_case, wrap) => {
    const error = new Prisma.PrismaClientValidationError(
      `Invalid invocation:\n{ data: { password: "${SECRET}" } }`,
      { clientVersion: 'any' },
    );

    const { text, err } = logged(wrap(error));

    expect(text).not.toContain(SECRET);
    expect(err.message).toContain('PrismaClientValidationError');
    expect(err.stack).toContain('error-serializer.spec');
  });

  it('AC-06.5: keeps the type, message, stack and code of any other error, and nothing else', () => {
    const error = Object.assign(new Error('no space left'), { code: 'ENOSPC', extra: 'dropped' });

    expect(logged(error).err).toEqual({
      type: 'Error',
      message: 'no space left',
      stack: error.stack,
      code: 'ENOSPC',
    });
  });

  it.each([
    ['text', 'text'],
    [null, 'The thrown value is not an error.'],
    [{ reason: 'none' }, 'The thrown value is not an error.'],
  ])('AC-06.5: logs a thrown value that is no error: %j', (thrown, message) => {
    expect(logged(thrown).err).toEqual({ type: typeof thrown, message, stack: '' });
  });
});
