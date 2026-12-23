import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

import type { InitialAdminConfig } from '../../src/config/env.schema.js';
import { startApp, UNREACHABLE_DATABASE_URL } from '../support/app.js';
import type { LogCapture } from '../support/log-capture.js';

// In its own file: only the first app of a process logs to its own capture (support/app.ts).

const ADMIN: InitialAdminConfig = { email: 'admin@example.com', password: 'first-password' };

describe('initial admin without a database (US-02)', () => {
  let app: INestApplication<Server>;
  let logs: LogCapture;

  beforeAll(async () => {
    ({ app, logs } = await startApp({
      databaseUrl: UNREACHABLE_DATABASE_URL,
      initialAdmin: ADMIN,
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('FR-016: the API still starts and logs the failure', async () => {
    const response = await request(app.getHttpServer()).get('/health/live');

    expect(response.status).toBe(200);
    expect(logs.lines()).toContainEqual(
      expect.objectContaining({
        level: 50,
        msg: expect.stringContaining('initial admin') as string,
        err: expect.objectContaining({ message: expect.any(String) as string }) as object,
      }),
    );
    expect(logs.rawText()).not.toContain(ADMIN.email);
    expect(logs.rawText()).not.toContain(ADMIN.password);
  });
});
