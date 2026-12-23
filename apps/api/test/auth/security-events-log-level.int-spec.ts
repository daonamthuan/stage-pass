import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';

// In its own file: only the first app of a process logs to its own capture (support/app.ts).

describe('security log events above the info log level (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({ databaseUrl: database.url, logLevel: 'warn' }));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  it('AC-02.27: at LOG_LEVEL=warn an event is still written, with its correlation ID', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'correct-horse-1' });

    const lines = logs.linesFor(String(response.headers['x-correlation-id']));
    expect(lines).toHaveLength(1);
    expect(lines).toMatchObject([{ event: 'auth.login.failed', outcome: 'failure' }]);
  });
});
