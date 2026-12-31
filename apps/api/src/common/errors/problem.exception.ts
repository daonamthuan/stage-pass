import { HttpException, HttpStatus } from '@nestjs/common';

import { ERROR_MESSAGES } from './error-messages.js';
import type { FieldError, Problem } from './problem.js';

const RETRY_AFTER_SECONDS = 2;

export type ProblemDetails = Omit<Problem, 'correlationId'>;

export abstract class ProblemException extends HttpException {
  readonly problem: ProblemDetails;
  readonly headers: Readonly<Record<string, string>> = {};

  protected constructor(problem: ProblemDetails, detail?: string) {
    super(detail ?? problem.title, problem.status);
    this.problem = detail === undefined ? problem : { ...problem, detail };
  }
}

export class BadRequestException extends ProblemException {
  constructor(errors: string | [FieldError, ...FieldError[]]) {
    super({
      status: HttpStatus.BAD_REQUEST,
      title: ERROR_MESSAGES.validationFailed,
      code: 'VALIDATION_FAILED',
      errors: typeof errors === 'string' ? [{ field: '', message: errors }] : errors,
    });
  }
}

export class UnauthorizedException extends ProblemException {
  override readonly headers: Readonly<Record<string, string>>;

  constructor();
  constructor(title: string, code: string);
  constructor(title = ERROR_MESSAGES.unauthorized, code = 'UNAUTHORIZED') {
    super({ status: HttpStatus.UNAUTHORIZED, title, code });
    this.headers = code === 'UNAUTHORIZED' ? { 'WWW-Authenticate': 'Bearer' } : {};
  }
}

export class ForbiddenException extends ProblemException {
  constructor(detail?: string) {
    super(
      {
        status: HttpStatus.FORBIDDEN,
        title: ERROR_MESSAGES.forbidden,
        code: 'FORBIDDEN',
      },
      detail,
    );
  }
}

export class NotFoundException extends ProblemException {
  constructor(detail?: string) {
    super(
      {
        status: HttpStatus.NOT_FOUND,
        title: ERROR_MESSAGES.notFound,
        code: 'NOT_FOUND',
      },
      detail,
    );
  }
}

export class ConflictException extends ProblemException {
  constructor(title: string, code: string, detail?: string) {
    super({ status: HttpStatus.CONFLICT, title, code }, detail);
  }
}

export class PayloadTooLargeException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      title: ERROR_MESSAGES.payloadTooLarge,
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
}

export class RequestRejectedException extends ProblemException {
  constructor(status: number) {
    super({ status, title: ERROR_MESSAGES.requestRejected, code: 'REQUEST_REJECTED' });
  }
}

export class InternalErrorException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      title: ERROR_MESSAGES.internalError,
      code: 'INTERNAL_ERROR',
    });
  }
}

/** Only for a request that changed nothing: its answer tells the client to send it again. */
export class ServiceUnavailableException extends ProblemException {
  override readonly headers = { 'Retry-After': String(RETRY_AFTER_SECONDS) };

  constructor() {
    super({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      title: ERROR_MESSAGES.serviceUnavailable,
      code: 'SERVICE_UNAVAILABLE',
    });
  }
}
