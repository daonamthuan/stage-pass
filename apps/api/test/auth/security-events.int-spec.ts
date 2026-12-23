import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import {
  type Credentials,
  logIn,
  logOut,
  putRole,
  refresh,
  registerAndLogIn,
  type TokenPair,
  type UserAccount,
} from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture, LogLine } from '../support/log-capture.js';

const ADMIN: Credentials = { email: 'admin@example.com', password: 'admin-horse-1' };
const ANA: Credentials = { email: 'ana@example.com', password: 'correct-horse-1' };
const WRONG_PASSWORD = 'mistyped-horse-1';
const UNKNOWN_EMAIL = 'nobody@example.com';

/** What Pino and the request logger add to every line. */
const COMMON_FIELDS = new Set(['level', 'time', 'pid', 'hostname', 'msg', 'correlationId']);

describe('security log events (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let account: UserAccount;
  let tokens: TokenPair;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({ databaseUrl: database.url, initialAdmin: ADMIN }));
  });

  beforeEach(async () => {
    const { user } = app.get(PrismaService, { strict: false });
    await user.deleteMany({ where: { email: { not: ADMIN.email } } });
    ({ account, tokens } = await registerAndLogIn(app, ANA));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function attemptLogin(credentials: Credentials): Promise<Response> {
    return request(app.getHttpServer()).post('/auth/login').send(credentials);
  }

  /** Every event the request wrote, with all the fields that are its own. */
  function eventsOf(response: Response): LogLine[] {
    return logs
      .linesFor(String(response.headers['x-correlation-id']))
      .filter((line) => 'event' in line)
      .map((line) =>
        Object.fromEntries(Object.entries(line).filter(([field]) => !COMMON_FIELDS.has(field))),
      );
  }

  function sessionIdOf({ accessToken }: TokenPair): string {
    return new JwtService().decode<{ sid: string }>(accessToken).sid;
  }

  async function changeRole(accessToken: string): Promise<Response> {
    return putRole(app, { accessToken, userId: account.id, body: { role: 'organizer' } });
  }

  it('AC-02.27: a login writes one event', async () => {
    const response = await attemptLogin(ANA);

    expect(response.status).toBe(200);
    expect(eventsOf(response)).toEqual([
      {
        event: 'auth.login.succeeded',
        outcome: 'success',
        userId: account.id,
        sessionId: sessionIdOf(response.body as TokenPair),
      },
    ]);
  });

  it('AC-02.27: a wrong password writes one event that names the account by ID', async () => {
    const response = await attemptLogin({ ...ANA, password: WRONG_PASSWORD });

    expect(response.status).toBe(401);
    expect(eventsOf(response)).toEqual([
      {
        event: 'auth.login.failed',
        outcome: 'failure',
        reason: 'wrong_password',
        userId: account.id,
      },
    ]);
  });

  it('AC-02.27: an unknown email writes one event without an account', async () => {
    const response = await attemptLogin({ ...ANA, email: UNKNOWN_EMAIL });

    expect(response.status).toBe(401);
    expect(eventsOf(response)).toEqual([
      { event: 'auth.login.failed', outcome: 'failure', reason: 'unknown_email' },
    ]);
  });

  it('AC-02.27: using a refresh token twice writes one event, a normal refresh none', async () => {
    const normal = await refresh(app, tokens.refreshToken);
    const reuse = await refresh(app, tokens.refreshToken);

    expect([normal.status, reuse.status]).toEqual([200, 401]);
    expect(eventsOf(normal)).toEqual([]);
    expect(eventsOf(reuse)).toEqual([
      {
        event: 'auth.refresh.reuse_detected',
        outcome: 'session_revoked',
        userId: account.id,
        sessionId: sessionIdOf(tokens),
      },
    ]);
  });

  it('AC-02.27: a role change writes one event with both accounts and both roles', async () => {
    const admin = await logIn(app, ADMIN);
    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${admin.accessToken}`);

    const response = await changeRole(admin.accessToken);

    expect(response.status).toBe(200);
    expect(eventsOf(response)).toEqual([
      {
        event: 'auth.role.changed',
        outcome: 'success',
        actorId: (me.body as UserAccount).id,
        userId: account.id,
        oldRole: 'customer',
        newRole: 'organizer',
      },
    ]);
  });

  it('AC-02.27: a logout writes one event; without a session to end it has no IDs', async () => {
    const first = await logOut(app, tokens.refreshToken);
    const second = await logOut(app, tokens.refreshToken);

    expect(eventsOf(first)).toEqual([
      {
        event: 'auth.logout',
        outcome: 'success',
        userId: account.id,
        sessionId: sessionIdOf(tokens),
      },
    ]);
    expect(eventsOf(second)).toEqual([{ event: 'auth.logout', outcome: 'no_session' }]);
  });

  it('SC-004: no log line contains a password, a token or an email address', async () => {
    const admin = await logIn(app, ADMIN);
    await attemptLogin({ ...ANA, password: WRONG_PASSWORD });
    await attemptLogin({ ...ANA, email: UNKNOWN_EMAIL });
    const refreshed = (await refresh(app, tokens.refreshToken)).body as TokenPair;
    await refresh(app, tokens.refreshToken);
    await changeRole(admin.accessToken);
    await changeRole(`${admin.accessToken}x`);
    await logOut(app, refreshed.refreshToken);
    const last = await logOut(app, admin.refreshToken);
    await logs.completionLinesFor(String(last.headers['x-correlation-id']));

    const pairs = [tokens, admin, refreshed];
    const secrets = [
      ...[ADMIN, ANA].flatMap(({ email, password }) => [email, password]),
      UNKNOWN_EMAIL,
      WRONG_PASSWORD,
      ...pairs.flatMap(({ accessToken, refreshToken }) => [accessToken, refreshToken]),
    ];
    const text = logs.rawText();
    // Control: the capture holds what the requests above wrote.
    expect(text).toContain('auth.refresh.reuse_detected');
    expect(secrets.filter((secret) => text.includes(secret))).toEqual([]);
  });
});
