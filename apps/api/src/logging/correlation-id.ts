import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Request and response header carrying the correlation ID (Node lower-cases header names). */
export const CORRELATION_HEADER = 'x-correlation-id';

/**
 * pino-http `genReqId`: the caller's first `X-Correlation-Id` value, unchanged and without a
 * format check (Clarification Q2), or a new UUID v4. The value is echoed in the response
 * header (data-model.md "Correlation ID", AC-01.8).
 */
export function genReqId(request: IncomingMessage, response: ServerResponse): string {
  // `headers` joins repeated header lines into one "a, b" string; `headersDistinct` keeps them
  // apart, so the first line wins and a single line is kept as sent.
  const sent = request.headersDistinct[CORRELATION_HEADER]?.[0];
  const correlationId = sent === undefined || sent === '' ? randomUUID() : sent;
  response.setHeader(CORRELATION_HEADER, correlationId);
  return correlationId;
}
