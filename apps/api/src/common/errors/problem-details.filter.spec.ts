import { jest } from '@jest/globals';
import { type ArgumentsHost, HttpException } from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';

import { NotFoundException } from './problem.exception.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';

const CORRELATION_ID = 'request-1';
const SECRET = 'hunter2';

class FakeResponse {
  statusCode = 200;
  body: unknown;
  isDestroyed = false;

  constructor(
    readonly headersSent = false,
    readonly writableEnded = false,
  ) {}

  getHeader(): string {
    return CORRELATION_ID;
  }

  setHeader(): this {
    return this;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(body: unknown): this {
    this.body = body;
    return this;
  }

  destroy(): this {
    this.isDestroyed = true;
    return this;
  }
}

function handle(exception: unknown, response = new FakeResponse()): jest.Mock {
  const logError = jest.fn();
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new ProblemDetailsFilter({ error: logError } as unknown as PinoLogger).catch(exception, host);
  return logError;
}

describe('ProblemDetailsFilter', () => {
  it.each([
    ['a thrown value that is no error', `the password is ${SECRET}`],
    ['a framework exception with a 5xx status', new HttpException(SECRET, 503)],
  ])('AC-06.5: answers %s with a bare INTERNAL_ERROR and logs it once', (_case, thrown) => {
    const response = new FakeResponse();

    const logError = handle(thrown, response);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({
      status: 500,
      title: expect.any(String) as string,
      code: 'INTERNAL_ERROR',
      correlationId: CORRELATION_ID,
    });
    expect(logError.mock.calls).toEqual([[{ err: thrown }, expect.any(String)]]);
  });

  it.each([
    ['an unexpected failure', new Error('failed halfway')],
    ['an error of the client', new NotFoundException()],
  ])('AC-06.5: only logs %s and breaks off an answer that has started', (_case, thrown) => {
    const response = new FakeResponse(true);

    const logError = handle(thrown, response);

    expect(logError.mock.calls).toEqual([[{ err: thrown }, expect.any(String)]]);
    expect(response.isDestroyed).toBe(true);
    expect(response.body).toBeUndefined();
  });

  it('AC-06.5: only logs a failure after the whole answer was written', () => {
    const response = new FakeResponse(true, true);

    expect(handle(new Error('failed afterwards'), response)).toHaveBeenCalledTimes(1);
    expect(response.isDestroyed).toBe(false);
  });

  it('AC-06.5: does not log an error that the client caused', () => {
    expect(handle(new NotFoundException())).not.toHaveBeenCalled();
  });
});
