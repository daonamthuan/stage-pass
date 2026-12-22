import { pino, stdSerializers } from 'pino';

import { Prisma } from '../generated/prisma/client.js';
import { serializeError } from './error-serializer.js';

const ROW = 'Failing row contains (ana@example.com, $argon2id$leaky)';
const ARGUMENTS = '{ data: { passwordHash: "$argon2id$leaky" } }';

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

describe('serializeError (FR-005)', () => {
  it('FR-005: keeps what identifies an error and drops the row a database error carries', () => {
    const error = Object.assign(new Error('violates check constraint "x"'), {
      code: 'P2004',
      meta: { driverAdapterError: { cause: { detail: ROW } } },
    });

    const { text, err } = logged(error);

    expect(text).not.toContain('leaky');
    expect(err).toEqual({
      type: 'Error',
      message: error.message,
      stack: error.stack,
      code: 'P2004',
    });
  });

  it.each([
    ['on its own', (error: Error): Error => error],
    ['as a cause', (error: Error): Error => new Error('Registration failed', { cause: error })],
  ])('FR-005: hides the arguments that a Prisma validation error prints, %s', (_case, wrap) => {
    const error = new Prisma.PrismaClientValidationError(
      `Invalid invocation:\n${ARGUMENTS}\nInvalid value for role.`,
      { clientVersion: 'any' },
    );

    const { text, err } = logged(wrap(error));

    expect(text).not.toContain('leaky');
    expect(err.message).toContain('PrismaClientValidationError');
    expect(err.stack).toContain('error-serializer.spec');
  });

  it.each([['a string'], [null], [42]])('survives a thrown value that is no error: %j', (value) => {
    expect(() => logged(value)).not.toThrow();
  });
});
