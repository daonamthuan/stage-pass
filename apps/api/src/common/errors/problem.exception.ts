import { HttpException, HttpStatus } from '@nestjs/common';

import type { FieldError, Problem } from './problem.js';

export type ProblemDetails = Omit<Problem, 'correlationId'>;

export abstract class ProblemException extends HttpException {
  protected constructor(
    readonly problem: ProblemDetails,
    readonly headers: Readonly<Record<string, string>> = {},
  ) {
    super(problem, problem.status);
  }
}

export class ValidationFailedException extends ProblemException {
  constructor(errors: [FieldError, ...FieldError[]]) {
    super({
      status: HttpStatus.BAD_REQUEST,
      title: 'The request is not valid.',
      code: 'VALIDATION_FAILED',
      errors,
    });
  }
}

export class NotFoundException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.NOT_FOUND,
      title: 'The resource does not exist.',
      code: 'NOT_FOUND',
    });
  }
}

export class UnauthorizedException extends ProblemException {
  constructor() {
    super(
      {
        status: HttpStatus.UNAUTHORIZED,
        title: 'A valid access token is required.',
        code: 'UNAUTHORIZED',
      },
      { 'WWW-Authenticate': 'Bearer' },
    );
  }
}

export class ForbiddenException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.FORBIDDEN,
      title: 'Your role does not allow this.',
      code: 'FORBIDDEN',
    });
  }
}

export class InvalidCredentialsException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.UNAUTHORIZED,
      title: 'The email or the password is wrong.',
      code: 'INVALID_CREDENTIALS',
    });
  }
}

export class EmailAlreadyRegisteredException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.CONFLICT,
      title: 'An account with this email already exists.',
      code: 'EMAIL_ALREADY_REGISTERED',
    });
  }
}

export class LastAdminException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.CONFLICT,
      title: 'The only admin must stay an admin.',
      code: 'LAST_ADMIN',
    });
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
