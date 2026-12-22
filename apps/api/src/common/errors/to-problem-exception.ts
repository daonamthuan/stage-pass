import { HttpException, HttpStatus } from '@nestjs/common';

import {
  ForbiddenException,
  InternalErrorException,
  NotFoundException,
  PayloadTooLargeException,
  ProblemException,
  RequestRejectedException,
  UnauthorizedException,
  ValidationFailedException,
} from './problem.exception.js';

const INVALID_JSON = 'entity.parse.failed';

function isInvalidJson(exception: HttpException): boolean {
  const { cause } = exception;
  return cause instanceof Error && 'type' in cause && cause.type === INVALID_JSON;
}

function isClientError(status: number): boolean {
  return status >= 400 && status < 500;
}

/**
 * Framework messages are dropped: V8 quotes part of an invalid JSON body, which may hold a
 * password.
 */
export function toProblemException(exception: unknown): ProblemException {
  if (exception instanceof ProblemException) {
    return exception;
  }
  if (!(exception instanceof HttpException)) {
    return new InternalErrorException();
  }
  if (isInvalidJson(exception)) {
    return new ValidationFailedException([{ field: '', message: 'must be valid JSON' }]);
  }
  const status = exception.getStatus();
  switch (status) {
    case HttpStatus.BAD_REQUEST as number:
      return new ValidationFailedException();
    case HttpStatus.UNAUTHORIZED as number:
      return new UnauthorizedException();
    case HttpStatus.FORBIDDEN as number:
      return new ForbiddenException();
    case HttpStatus.NOT_FOUND as number:
      return new NotFoundException();
    case HttpStatus.PAYLOAD_TOO_LARGE as number:
      return new PayloadTooLargeException();
    default:
      return isClientError(status)
        ? new RequestRejectedException(status)
        : new InternalErrorException();
  }
}
