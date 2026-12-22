import { jest } from '@jest/globals';
import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  NotFoundException as NestNotFoundException,
} from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';

import {
  InvalidCredentialsException,
  LastAdminException,
  UnauthorizedException,
  ValidationFailedException,
} from './problem.exception.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';

const CORRELATION_HEADER = 'x-correlation-id';
const CORRELATION_ID = 'request-1';

class FakeResponse {
  statusCode = 200;
  headersSent = false;
  body: unknown;
  isEnded = false;
  readonly headers = new Map<string, unknown>([[CORRELATION_HEADER, CORRELATION_ID]]);

  getHeader(name: string): unknown {
    return this.headers.get(name.toLowerCase());
  }

  setHeader(name: string, value: unknown): this {
    this.headers.set(name.toLowerCase(), value);
    return this;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(body: unknown): this {
    this.body = JSON.parse(JSON.stringify(body));
    return this;
  }

  end(): this {
    this.isEnded = true;
    return this;
  }
}

function handle(
  exception: unknown,
  response = new FakeResponse(),
): { response: FakeResponse; logError: jest.Mock } {
  const logError = jest.fn();
  const filter = new ProblemDetailsFilter({ error: logError } as unknown as PinoLogger);
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ headersDistinct: {} }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  filter.catch(exception, host);
  return { response, logError };
}

function parserError(type: string, message: string): Error {
  return Object.assign(new Error(message), { type });
}

describe('ProblemDetailsFilter (ADR 0005)', () => {
  it('ADR-0005: writes a ProblemException as problem details with its correlation ID', () => {
    const { response, logError } = handle(new LastAdminException());

    expect(response.statusCode).toBe(409);
    expect(response.getHeader('content-type')).toBe('application/problem+json');
    expect(response.body).toEqual({
      status: 409,
      title: expect.any(String) as string,
      code: 'LAST_ADMIN',
      detail: expect.any(String) as string,
      correlationId: CORRELATION_ID,
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('ADR-0005: lists each invalid field of a ValidationFailedException', () => {
    const errors = [{ field: 'email', message: 'is required' }];

    const { response } = handle(new ValidationFailedException(errors));

    expect(response.statusCode).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors });
  });

  it('ADR-0005: sets WWW-Authenticate on UNAUTHORIZED only, not on refused credentials', () => {
    const unauthorized = handle(new UnauthorizedException()).response;
    const badCredentials = handle(new InvalidCredentialsException()).response;

    expect(unauthorized.statusCode).toBe(401);
    expect(unauthorized.getHeader('www-authenticate')).toBe('Bearer');
    expect(badCredentials.statusCode).toBe(401);
    expect(badCredentials.getHeader('www-authenticate')).toBeUndefined();
  });

  it('ADR-0005: maps an unknown route to 404 NOT_FOUND', () => {
    const { response } = handle(new NestNotFoundException('Cannot GET /nowhere'));

    expect(response.statusCode).toBe(404);
    expect(response.body).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('ADR-0005: maps invalid JSON to one VALIDATION_FAILED error for the whole body', () => {
    // V8 quotes the input, which could be a password.
    const cause = parserError('entity.parse.failed', `Unexpected token 'h', "hunter2" is not JSON`);

    const { response } = handle(new BadRequestException(cause.message, { cause }));

    expect(response.statusCode).toBe(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: '', message: expect.any(String) as string }],
    });
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it('ADR-0005: maps a body over the size limit to 413 PAYLOAD_TOO_LARGE', () => {
    const cause = parserError('entity.too.large', 'request entity too large');

    const { response } = handle(new HttpException(cause.message, 413, { cause }));

    expect(response.statusCode).toBe(413);
    expect(response.body).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it.each([
    [400, 'VALIDATION_FAILED'],
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [415, 'REQUEST_REJECTED'],
    [418, 'REQUEST_REJECTED'],
  ])('ADR-0005: maps any other HttpException with status %i to %s', (status, code) => {
    const { response, logError } = handle(new HttpException('framework message', status));

    expect(response.statusCode).toBe(status);
    expect(response.body).toMatchObject({ status, code });
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([
    ['an unexpected error', new Error('password is hunter2')],
    ['a 5xx HttpException', new HttpException('password is hunter2', 503)],
    ['a thrown value that is not an Error', 'password is hunter2'],
  ])('ADR-0005: answers %s with a bare INTERNAL_ERROR and logs it', (_case, thrown) => {
    const { response, logError } = handle(thrown);

    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({
      status: 500,
      title: expect.any(String) as string,
      code: 'INTERNAL_ERROR',
      correlationId: CORRELATION_ID,
    });
    expect(logError).toHaveBeenCalledWith({ err: thrown }, expect.any(String));
  });

  it('ADR-0005: gives a request refused before the logger ran a new correlation ID', () => {
    const response = new FakeResponse();
    response.headers.delete(CORRELATION_HEADER);

    handle(new BadRequestException(), response);

    expect(response.getHeader(CORRELATION_HEADER)).toEqual(
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(response.body).toMatchObject({ correlationId: response.getHeader(CORRELATION_HEADER) });
  });

  it('ADR-0005: only ends a response whose headers are already sent', () => {
    const response = new FakeResponse();
    response.headersSent = true;

    handle(new Error('failed mid-stream'), response);

    expect(response.isEnded).toBe(true);
    expect(response.body).toBeUndefined();
  });
});
