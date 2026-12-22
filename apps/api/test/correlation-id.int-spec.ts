import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import net from 'node:net';
import { Writable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';
import { LOG_DESTINATION } from '../src/logging/log-destination.js';

// User Story 2: every request gets a correlation ID, echoed in the response and logged
// (spec AC-01.8 and its edge case). The database is never needed here, so the API is
// pointed at a closed port; start-up must not depend on it (T026).

type LogLine = Record<string, unknown>;

const CORRELATION_HEADER = 'x-correlation-id';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOG_WAIT_MS = 1000;
const LOG_POLL_MS = 20;

/** Collects everything Pino writes, so the test can parse it as JSON lines. */
class LogCapture {
  private text = '';

  /** The stream handed to the logger in place of stdout. */
  readonly stream = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.text += chunk.toString('utf8');
      callback();
    },
  });

  /** Every line parsed as JSON; a line that isn't JSON fails the test (structured logs). */
  lines(): LogLine[] {
    return this.text
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as LogLine);
  }

  rawText(): string {
    return this.text;
  }
}

/** pino-http writes one completion line per request, with `responseTime` set. */
function isCompletionLine(line: LogLine): boolean {
  return 'responseTime' in line;
}

/** Starts the API on a free port with the given log level, logging into `stream`. */
async function startApp(logLevel: string, stream: Writable): Promise<INestApplication<Server>> {
  process.env.DATABASE_URL = 'postgresql://stagepass:unused@127.0.0.1:1/stagepass';
  process.env.LOG_LEVEL = logLevel;
  process.env.NODE_ENV = 'test';

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LOG_DESTINATION)
    .useValue(stream)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<Server>>();
  await app.listen(0, '127.0.0.1');
  return app;
}

describe('correlation ID (US-01)', () => {
  const logs = new LogCapture();
  let app: INestApplication<Server>;
  let port: number;

  /** The completion line is written when the response finishes, which can trail the client. */
  async function completionLinesFor(correlationId: string): Promise<LogLine[]> {
    const deadline = performance.now() + LOG_WAIT_MS;
    let matches: LogLine[] = [];
    while (performance.now() < deadline) {
      matches = logs
        .lines()
        .filter((line) => isCompletionLine(line) && line.correlationId === correlationId);
      if (matches.length > 0) {
        break;
      }
      await sleep(LOG_POLL_MS);
    }
    return matches;
  }

  /** Sends a request byte for byte, which Node's HTTP client would refuse to send. */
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
    app = await startApp('info', logs.stream);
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
    expect(await completionLinesFor('demo-123')).toHaveLength(1);
  });

  it('AC-01.8: generates a UUID v4 when the caller sends none, and logs it', async () => {
    const response = await request(app.getHttpServer()).get('/health/live');

    const correlationId = response.headers[CORRELATION_HEADER];
    expect(correlationId).toMatch(UUID_V4);
    expect(await completionLinesFor(String(correlationId))).toHaveLength(1);
  });

  it('AC-01.8: echoes a long value with spaces and quotes unchanged, inside one JSON log line', async () => {
    const unusual = `${'x'.repeat(500)} with "double" and 'single' quotes`;

    const response = await request(app.getHttpServer())
      .get('/health/live')
      .set(CORRELATION_HEADER, unusual);

    expect(response.headers[CORRELATION_HEADER]).toBe(unusual);
    expect(await completionLinesFor(unusual)).toHaveLength(1);
  });

  it('AC-01.8: uses the first value when the header is sent more than once', async () => {
    const first = `first-${String(Date.now())}`;

    const response = await sendRaw(
      `GET /health/live HTTP/1.1\r\nHost: localhost\r\nX-Correlation-Id: ${first}\r\nX-Correlation-Id: second\r\nConnection: close\r\n\r\n`,
    );

    expect(response.split('\r\n')[0]).toBe('HTTP/1.1 200 OK');
    expect(response).toMatch(new RegExp(`^${CORRELATION_HEADER}: ${first}\\r$`, 'im'));
    expect(await completionLinesFor(first)).toHaveLength(1);
  });

  it('AC-01.8: a correlation ID with a line break is rejected by the HTTP server and never logged', async () => {
    const marker = `forged-${String(Date.now())}`;

    const response = await sendRaw(
      `GET /health/live HTTP/1.1\r\nHost: localhost\r\nX-Correlation-Id: a\n{"${marker}":1}\r\nConnection: close\r\n\r\n`,
    );

    expect(response.split('\r\n')[0]).toBe('HTTP/1.1 400 Bad Request');
    await sleep(LOG_POLL_MS * 5);
    expect(logs.rawText()).not.toContain(marker);
  });
});

describe('correlation ID above the info log level (US-01)', () => {
  const logs = new LogCapture();
  let app: INestApplication<Server>;

  beforeAll(async () => {
    app = await startApp('warn', logs.stream);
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
    // The completion line would trail the response; give it the same time the other tests do.
    await sleep(LOG_WAIT_MS);
    expect(logs.rawText()).not.toContain(correlationId);
  });
});
