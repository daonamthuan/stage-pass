import { HttpException, HttpStatus } from '@nestjs/common';

import type { FieldError, Problem } from './problem.js';

export type ProblemDetails = Omit<Problem, 'correlationId'>;

/** `detail` never contains secrets or the caller's input. */
export abstract class ProblemException extends HttpException {
  protected constructor(
    readonly problem: ProblemDetails,
    readonly headers: Readonly<Record<string, string>> = {},
  ) {
    super(problem, problem.status);
    this.message = problem.title;
  }
}

export class ValidationFailedException extends ProblemException {
  constructor(errors?: FieldError[]) {
    super({
      status: HttpStatus.BAD_REQUEST,
      title: 'The request is not valid.',
      code: 'VALIDATION_FAILED',
      ...(errors !== undefined && { errors }),
    });
  }
}

export class UnauthorizedException extends ProblemException {
  constructor() {
    super(
      {
        status: HttpStatus.UNAUTHORIZED,
        title: 'Authentication is required.',
        code: 'UNAUTHORIZED',
        detail: 'Send a valid access token as a bearer token.',
      },
      { 'WWW-Authenticate': 'Bearer' },
    );
  }
}

/** One answer for an unknown email and a wrong password, so neither is revealed (AC-02.7). */
export class InvalidCredentialsException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.UNAUTHORIZED,
      title: 'The email or password is wrong.',
      code: 'INVALID_CREDENTIALS',
    });
  }
}

/** One answer for every reason, so nothing about the session leaks. */
export class InvalidRefreshTokenException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.UNAUTHORIZED,
      title: 'The refresh token cannot be used.',
      code: 'INVALID_REFRESH_TOKEN',
      detail: 'Log in again to get new tokens.',
    });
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

export class NotFoundException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.NOT_FOUND,
      title: 'The resource does not exist.',
      code: 'NOT_FOUND',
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
      title: 'The last admin cannot lose the admin role.',
      code: 'LAST_ADMIN',
      detail: 'Give another account the admin role first.',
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

/** No `detail`: the cause is only logged. */
export class InternalErrorException extends ProblemException {
  constructor() {
    super({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      title: 'Something went wrong on our side.',
      code: 'INTERNAL_ERROR',
    });
  }
}
