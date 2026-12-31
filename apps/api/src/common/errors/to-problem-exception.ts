import { HttpException, HttpStatus } from '@nestjs/common';

import { isConnectionTimeout } from '../../database/connection-timeout.js';
import { VALIDATION_MESSAGES } from '../validation/validation-messages.js';
import {
  BadRequestException,
  InternalErrorException,
  NotFoundException,
  PayloadTooLargeException,
  ProblemException,
  RequestRejectedException,
  ServiceUnavailableException,
} from './problem.exception.js';

const INVALID_JSON = 'entity.parse.failed';

function isInvalidJson({ cause }: HttpException): boolean {
  return (
    typeof cause === 'object' && cause !== null && 'type' in cause && cause.type === INVALID_JSON
  );
}

function isClientError(status: number): boolean {
  return status >= 400 && status < 500;
}

/** Never passes on a framework message: for broken JSON it quotes the body, maybe a password. */
export function toProblemException(exception: unknown): ProblemException {
  if (exception instanceof ProblemException) {
    return exception;
  }
  if (!(exception instanceof HttpException)) {
    return isConnectionTimeout(exception)
      ? new ServiceUnavailableException()
      : new InternalErrorException();
  }
  if (isInvalidJson(exception)) {
    return new BadRequestException(VALIDATION_MESSAGES.jsonObjectOrList);
  }
  const status = exception.getStatus();
  switch (status) {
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
