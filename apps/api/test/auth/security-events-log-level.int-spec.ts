import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';

import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';

const CREDENTIALS = { email: 'ana@example.com', password: 'correct-horse-1' };

// In its own file: only the first app of a process logs to its own capture (support/app.ts).
describe('security events at LOG_LEVEL=fatal (US-08)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({ databaseUrl: database.url, logLevel: 'fatal' }));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function post(path: string, body: object): Promise<Response> {
    return request(app.getHttpServer()).post(path).send(body);
  }

  it('AC-08.6: a refused and a successful login are still written, with their correlation IDs', async () => {
    const refused = await post('/auth/login', CREDENTIALS);
    await post('/auth/register', CREDENTIALS);
    const succeeded = await post('/auth/login', CREDENTIALS);

    for (const [response, event] of [
      [refused, 'auth.login.failed'],
      [succeeded, 'auth.login.succeeded'],
    ] as const) {
      expect(logs.linesFor(String(response.headers['x-correlation-id']))).toMatchObject([
        { event },
      ]);
    }
    expect(logs.lines()).toHaveLength(2);
  });
});
