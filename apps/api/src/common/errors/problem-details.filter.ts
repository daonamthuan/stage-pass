import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

import { CORRELATION_HEADER, genReqId } from '../../logging/correlation-id.js';
import { InternalErrorException, ServiceUnavailableException } from './problem.exception.js';
import { type Problem, PROBLEM_CONTENT_TYPE } from './problem.js';
import { toProblemException } from './to-problem-exception.js';

function correlationIdOf(request: Request, response: Response): string {
  const assigned = response.getHeader(CORRELATION_HEADER);
  return typeof assigned === 'string' ? assigned : genReqId(request, response);
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const answer = toProblemException(exception);

    if (response.headersSent || answer instanceof InternalErrorException) {
      // Without its own text, Pino would copy the error's message past the serializer.
      this.logger.error({ err: exception }, 'Unexpected error while handling a request');
    } else if (answer instanceof ServiceUnavailableException) {
      this.logger.warn({ err: exception }, 'No database connection in time');
    }
    if (response.headersSent) {
      if (!response.writableEnded) {
        // `end()` would make the part that was sent look like the whole answer.
        response.destroy();
      }
      return;
    }

    const correlationId = correlationIdOf(http.getRequest<Request>(), response);
    for (const [name, value] of Object.entries(answer.headers)) {
      response.setHeader(name, value);
    }
    response.setHeader('Content-Type', PROBLEM_CONTENT_TYPE);
    response
      .status(answer.problem.status)
      .json({ ...answer.problem, correlationId } satisfies Problem);
  }
}
