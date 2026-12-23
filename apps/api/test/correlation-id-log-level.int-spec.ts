import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import request from 'supertest';

import { CORRELATION_HEADER } from '../src/logging/correlation-id.js';
import { startApp } from './support/app.js';
import type { LogCapture } from './support/log-capture.js';

const LOG_WAIT_MS = 1000;

describe('correlation ID above the info log level (US-01)', () => {
  let app: INestApplication<Server>;
  let logs: LogCapture;

  beforeAll(async () => {
    ({ app, logs } = await startApp({ logLevel: 'warn' }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC-01.8: at LOG_LEVEL=warn, still returns the correlation ID but writes no request line', async () => {
    const correlationId = `quiet-${String(Date.now())}`;

    const response = await request(app.getHttpServer())
      .get('/health/live')
      .set(CORRELATION_HEADER, correlationId);

    expect(response.headers[CORRELATION_HEADER]).toBe(correlationId);
    // The request line would trail the response; give it the same time the other tests do.
    await sleep(LOG_WAIT_MS);
    expect(logs.rawText()).not.toContain(correlationId);
    // Control: the capture does receive lines at `warn`.
    app.get(Logger).warn('control line');
    expect(logs.rawText()).toContain('control line');
  });
});
