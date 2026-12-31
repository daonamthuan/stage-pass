import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';

import {
  logInWithRole,
  logOut,
  logOutEverywhere,
  refresh,
  registerAndLogIn,
} from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';

const CREDENTIALS = { email: 'ana@example.com', password: 'correct-horse-1' };

describe('security events at LOG_LEVEL=fatal (US-08, US-10, US-12, US-20, US-41)', () => {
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

  it('AC-10.7: a role change is still written, with its correlation ID', async () => {
    const { account, accessToken } = await logInWithRole(app, {
      email: 'admin@example.com',
      password: CREDENTIALS.password,
      role: 'admin',
    });
    const registered = await post('/auth/register', { ...CREDENTIALS, email: 'binh@example.com' });
    const { id } = registered.body as { id: string };

    const response = await request(app.getHttpServer())
      .put(`/users/${id}/role`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ role: 'organizer' });

    expect(logs.securityEventsOf(response)).toMatchObject([
      { event: 'auth.role.changed', adminId: account.id, userId: id },
    ]);
  });

  it('AC-12.7: the end of a session by a second use is still written, with its correlation ID', async () => {
    const { account, refreshToken } = await registerAndLogIn(app, {
      ...CREDENTIALS,
      email: 'chi@example.com',
    });
    await refresh(app, refreshToken);

    const response = await refresh(app, refreshToken);

    expect(logs.securityEventsOf(response)).toMatchObject([
      { event: 'auth.refresh.reuse_detected', userId: account.id },
    ]);
  });

  it('AC-41.6: logging out is still written, with its correlation ID', async () => {
    const { account, refreshToken } = await registerAndLogIn(app, {
      ...CREDENTIALS,
      email: 'dung@example.com',
    });

    const response = await logOut(app, refreshToken);

    expect(logs.securityEventsOf(response)).toMatchObject([
      { event: 'auth.logout.succeeded', userId: account.id },
    ]);
  });

  it('AC-20.6: logging out everywhere is still written, with its correlation ID', async () => {
    const { account, accessToken } = await registerAndLogIn(app, {
      ...CREDENTIALS,
      email: 'em@example.com',
    });

    const response = await logOutEverywhere(app, accessToken);

    expect(logs.securityEventsOf(response)).toMatchObject([
      { event: 'auth.logout_all.succeeded', userId: account.id, sessionCount: 1 },
    ]);
  });
});
