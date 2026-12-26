import { HttpException, HttpStatus } from '@nestjs/common';

import type { FieldError, Problem } from './problem.js';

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
      title: 'The request is not valid.',
      code: 'VALIDATION_FAILED',
      errors: typeof errors === 'string' ? [{ field: '', message: errors }] : errors,
    });
  }
}

export class UnauthorizedException extends ProblemException {
  override readonly headers: Readonly<Record<string, string>>;

  constructor();
  constructor(title: string, code: string);
  constructor(title = 'A valid access token is required.', code = 'UNAUTHORIZED') {
    super({ status: HttpStatus.UNAUTHORIZED, title, code });
    this.headers = code === 'UNAUTHORIZED' ? { 'WWW-Authenticate': 'Bearer' } : {};
  }
}

export class ForbiddenException extends ProblemException {
  constructor(detail?: string) {
    super(
      {
        status: HttpStatus.FORBIDDEN,
        title: 'Your role does not allow this.',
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
        title: 'The resource does not exist.',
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
      title: 'The request body is too large.',
      code: 'PAYLOAD_TOO_LARGE',
    });
  }
}

export class RequestRejectedException extends ProblemException {
  constructor(status: number) {
    super({ status, title: 'The request was rejected.', code: 'REQUEST_REJECTED' });
  }
}

export class InternalErrorException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      title: 'Something went wrong on our side.',
      code: 'INTERNAL_ERROR',
    });
  }
}
