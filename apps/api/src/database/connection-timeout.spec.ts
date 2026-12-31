import { Prisma } from '../generated/prisma/client.js';
import { isConnectionTimeout } from './connection-timeout.js';

const NOT_STARTED = 'Transaction API error: Unable to start a transaction in the given time.';

function prismaError(message: string, code: string): Error {
  return new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: 'any' });
}

describe('isConnectionTimeout', () => {
  it.each([
    [
      'a query that waited for a free connection',
      new Error('timeout exceeded when trying to connect'),
    ],
    [
      'a new connection without a reaction',
      new Error('Connection terminated due to connection timeout'),
    ],
    ['a transaction that could not start', prismaError(NOT_STARTED, 'P2028')],
  ])('AC-46.1: recognizes %s', (_case, error) => {
    expect(isConnectionTimeout(error)).toBe(true);
  });

  it.each([
    ['a transaction that took too long', prismaError('Transaction already closed', 'P2028')],
    ['another error of Prisma that quotes the text', prismaError(NOT_STARTED, 'P2010')],
    ['a query that took too long', new Error('Query read timeout')],
    ['a refused connection', prismaError("Can't reach database server", 'P1001')],
    ['a text', 'timeout exceeded when trying to connect'],
    ['nothing', undefined],
  ])('AC-46.5: does not take %s for it', (_case, error) => {
    expect(isConnectionTimeout(error)).toBe(false);
  });
});
