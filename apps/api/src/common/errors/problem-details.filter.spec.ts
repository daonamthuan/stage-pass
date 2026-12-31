import { jest } from '@jest/globals';
import { type ArgumentsHost, HttpException } from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  type ProblemException,
  UnauthorizedException,
} from './problem.exception.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';

const CORRELATION_ID = 'request-1';
const SECRET = 'hunter2';
const MESSAGE = 'seat.id = 42';
const NO_CONNECTION = new Error('timeout exceeded when trying to connect');

class FakeResponse {
  statusCode = 200;
  body: unknown;
  isDestroyed = false;
  readonly headers = new Map<string, string>();

  constructor(
    readonly headersSent = false,
    readonly writableEnded = false,
  ) {}

  getHeader(): string {
    return CORRELATION_ID;
  }

  setHeader(name: string, value: string): this {
    this.headers.set(name, value);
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

function handleWithLogs(
  exception: unknown,
  response: FakeResponse,
): { logError: jest.Mock; logWarning: jest.Mock } {
  const logError = jest.fn();
  const logWarning = jest.fn();
  const host = {
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => response }),
  } as unknown as ArgumentsHost;
  const logger = { error: logError, warn: logWarning } as unknown as PinoLogger;
  new ProblemDetailsFilter(logger).catch(exception, host);
  return { logError, logWarning };
}

function handle(exception: unknown, response = new FakeResponse()): jest.Mock {
  return handleWithLogs(exception, response).logError;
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
    ['a missing connection', NO_CONNECTION],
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

  it.each<[string, ProblemException, string]>([
    ['404', new NotFoundException(MESSAGE), 'The resource does not exist.'],
    ['403', new ForbiddenException(MESSAGE), 'Your role does not allow this.'],
    ['409', new ConflictException('The seat is taken.', 'TAKEN', MESSAGE), 'The seat is taken.'],
  ])('sends the message of a %s as its detail, and keeps its title', (_status, thrown, title) => {
    const response = new FakeResponse();

    handle(thrown, response);

    expect(response.body).toMatchObject({ title, detail: MESSAGE });
  });

  it('AC-09.3: asks for an access token in the header of a 401', () => {
    const response = new FakeResponse();

    handle(new UnauthorizedException(), response);

    expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
  });

  it('does not ask for an access token when a 401 has its own code', () => {
    const response = new FakeResponse();

    handle(new UnauthorizedException('The login failed.', 'LOGIN_FAILED'), response);

    expect(response.headers.has('WWW-Authenticate')).toBe(false);
  });

  it('AC-46.1: tells the client to try again when there was no connection in time', () => {
    const response = new FakeResponse();

    handle(NO_CONNECTION, response);

    expect(response.statusCode).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('2');
    expect(response.body).toEqual({
      status: 503,
      title: expect.any(String) as string,
      code: 'SERVICE_UNAVAILABLE',
      correlationId: CORRELATION_ID,
    });
  });

  it('AC-46.4: logs a missing connection once, as a warning', () => {
    const { logError, logWarning } = handleWithLogs(NO_CONNECTION, new FakeResponse());

    expect(logWarning.mock.calls).toEqual([[{ err: NO_CONNECTION }, expect.any(String)]]);
    expect(logError).not.toHaveBeenCalled();
  });

  it('AC-06.5: does not log an error that the client caused', () => {
    expect(handle(new NotFoundException())).not.toHaveBeenCalled();
  });
});
