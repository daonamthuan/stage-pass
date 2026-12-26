import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const CORRELATION_HEADER = 'x-correlation-id';

export function genReqId(request: IncomingMessage, response: ServerResponse): string {
  const sent = request.headersDistinct[CORRELATION_HEADER]?.[0];
  const correlationId = sent === undefined || sent === '' ? randomUUID() : sent;
  response.setHeader(CORRELATION_HEADER, correlationId);
  return correlationId;
}
