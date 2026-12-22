import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

import { startApp, UNREACHABLE_DATABASE_URL } from './support/app.js';
import type { LogCapture } from './support/log-capture.js';

// The database is a closed port: start-up must not depend on it.

const CORRELATION_HEADER = 'x-correlation-id';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOG_SETTLE_MS = 100;
const OVERSIZE = 200_000; // over express.json()'s default limit of 100 kB

describe('correlation ID (US-01)', () => {
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let port: number;

  /** Node's HTTP client would refuse to send these requests. */
  async function sendRaw(rawRequest: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.write(rawRequest);
      });
      let response = '';
      socket.on('data', (data: Buffer) => {
        response += data.toString('utf8');
      });
      socket.on('error', reject);
      socket.on('close', () => {
        resolve(response);
      });
    });
  }

  beforeAll(async () => {
    ({ app, logs } = await startApp({ databaseUrl: UNREACHABLE_DATABASE_URL }));
    port = (app.getHttpServer().address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.close();
  });

  it('AC-01.8: reuses the caller correlation ID unchanged and logs it on exactly one completion line', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/live')
      .set(CORRELATION_HEADER, 'demo-123');

    expect(response.headers[CORRELATION_HEADER]).toBe('demo-123');
    expect(await logs.completionLinesFor('demo-123')).toHaveLength(1);
  });

  it('AC-01.8: generates a UUID v4 when the caller sends none, and logs it', async () => {
    const response = await request(app.getHttpServer()).get('/health/live');

    const correlationId = response.headers[CORRELATION_HEADER];
    expect(correlationId).toMatch(UUID_V4);
    expect(await logs.completionLinesFor(String(correlationId))).toHaveLength(1);
  });

  it('AC-01.8: echoes a long value with spaces and quotes unchanged, inside one JSON log line', async () => {
    const unusual = `${'x'.repeat(500)} with "double" and 'single' quotes`;

    const response = await request(app.getHttpServer())
      .get('/health/live')
      .set(CORRELATION_HEADER, unusual);

    expect(response.headers[CORRELATION_HEADER]).toBe(unusual);
    expect(await logs.completionLinesFor(unusual)).toHaveLength(1);
  });

  it('AC-01.8: uses the first value when the header is sent more than once', async () => {
    const first = `first-${String(Date.now())}`;

    const response = await sendRaw(
      `GET /health/live HTTP/1.1\r\nHost: localhost\r\nX-Correlation-Id: ${first}\r\nX-Correlation-Id: second\r\nConnection: close\r\n\r\n`,
    );

    expect(response.split('\r\n')[0]).toBe('HTTP/1.1 200 OK');
    expect(response).toMatch(new RegExp(`^${CORRELATION_HEADER}: ${first}\\r$`, 'im'));
    expect(await logs.completionLinesFor(first)).toHaveLength(1);
  });

  it.each([
    { problem: 'is not valid JSON', status: 400, code: 'VALIDATION_FAILED', body: '{"email":' },
    {
      problem: 'is over the size limit',
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      body: JSON.stringify('x'.repeat(OVERSIZE)),
    },
  ])(
    'AC-01.8: a request whose body $problem still gets its correlation ID and one log line',
    async ({ status, code, body }) => {
      const correlationId = `refused-${String(status)}`;

      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .set(CORRELATION_HEADER, correlationId)
        .set('Content-Type', 'application/json')
        .send(body);

      expect(response.status).toBe(status);
      expect(response.headers[CORRELATION_HEADER]).toBe(correlationId);
      expect(response.headers['content-type']).toContain('application/problem+json');
      expect(response.body).toMatchObject({ status, code, correlationId });
      expect(await logs.completionLinesFor(correlationId)).toHaveLength(1);
    },
  );

  it('AC-01.8: a correlation ID with a line break is rejected by the HTTP server and never logged', async () => {
    const marker = `forged-${String(Date.now())}`;

    const response = await sendRaw(
      `GET /health/live HTTP/1.1\r\nHost: localhost\r\nX-Correlation-Id: a\n{"${marker}":1}\r\nConnection: close\r\n\r\n`,
    );

    expect(response.split('\r\n')[0]).toBe('HTTP/1.1 400 Bad Request');
    await sleep(LOG_SETTLE_MS);
    expect(logs.rawText()).not.toContain(marker);
  });
});
