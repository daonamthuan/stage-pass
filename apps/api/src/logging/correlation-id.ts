import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const CORRELATION_HEADER = 'x-correlation-id';

/** The caller's value is kept unchanged, with no format check (AC-01.8). */
export function genReqId(request: IncomingMessage, response: ServerResponse): string {
  // `headers` joins repeated lines into one string; `headersDistinct` keeps the first apart.
  const sent = request.headersDistinct[CORRELATION_HEADER]?.[0];
  const correlationId = sent === undefined || sent === '' ? randomUUID() : sent;
  response.setHeader(CORRELATION_HEADER, correlationId);
  return correlationId;
}
