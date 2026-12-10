import type { IncomingMessage, ServerResponse } from 'node:http';

import { CORRELATION_HEADER, genReqId } from './correlation-id.js';

// AC-01.8 at unit level: where the correlation ID comes from (data-model.md "Correlation ID").

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** One `X-Correlation-Id` header line, shaped the way Node exposes it in `headersDistinct`. */
function fakeRequest(header?: string): IncomingMessage {
  const headersDistinct = header === undefined ? {} : { [CORRELATION_HEADER]: [header] };
  return { headersDistinct } as unknown as IncomingMessage;
}

function fakeResponse(): { response: ServerResponse; sent: Map<string, unknown> } {
  const sent = new Map<string, unknown>();
  const response = {
    setHeader: (name: string, value: unknown) => {
      sent.set(name.toLowerCase(), value);
    },
  } as unknown as ServerResponse;
  return { response, sent };
}

describe('genReqId', () => {
  it('AC-01.8: reuses the caller X-Correlation-Id unchanged and echoes it', () => {
    const { response, sent } = fakeResponse();

    expect(genReqId(fakeRequest('demo-123'), response)).toBe('demo-123');
    expect(sent.get(CORRELATION_HEADER)).toBe('demo-123');
  });

  it('AC-01.8: does not check the format of a caller value', () => {
    const unusual = ` spaces "quotes" 'and' ünïcode `;

    expect(genReqId(fakeRequest(unusual), fakeResponse().response)).toBe(unusual);
  });

  it('AC-01.8: keeps a single header value containing a comma unchanged', () => {
    expect(genReqId(fakeRequest('first, second'), fakeResponse().response)).toBe('first, second');
  });

  it('AC-01.8: generates a UUID v4 when the header is absent, and echoes it', () => {
    const { response, sent } = fakeResponse();

    const id = genReqId(fakeRequest(), response);

    expect(id).toMatch(UUID_V4);
    expect(sent.get(CORRELATION_HEADER)).toBe(id);
  });

  it('AC-01.8: treats an empty header as absent, because the contract requires a non-empty ID', () => {
    expect(genReqId(fakeRequest(''), fakeResponse().response)).toMatch(UUID_V4);
  });
});
