import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

import { CORRELATION_HEADER, genReqId } from '../../logging/correlation-id.js';
import { type Problem, PROBLEM_CONTENT_TYPE } from './problem.js';
import { toProblemException } from './to-problem-exception.js';

/** A request refused before the logger ran has no ID yet. */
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
    const { problem, headers } = toProblemException(exception);

    if (problem.status >= (HttpStatus.INTERNAL_SERVER_ERROR as number)) {
      this.logger.error({ err: exception }, 'Unexpected error while handling a request');
    }
    if (response.headersSent) {
      response.end();
      return;
    }

    const correlationId = correlationIdOf(http.getRequest<Request>(), response);
    for (const [name, value] of Object.entries(headers)) {
      response.setHeader(name, value);
    }
    response.setHeader('Content-Type', PROBLEM_CONTENT_TYPE);
    response.status(problem.status).json({ ...problem, correlationId } satisfies Problem);
  }
}
