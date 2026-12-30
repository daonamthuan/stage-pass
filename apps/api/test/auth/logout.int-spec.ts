import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { generateRefreshToken } from '../../src/auth/sessions/refresh-token.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient, type Session } from '../../src/generated/prisma/client.js';
import {
  type LoggedInUser,
  logIn,
  logOut,
  refresh,
  registerAndLogIn,
} from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { expectWaitingForLock } from '../support/locks.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';
import { whileCommitsAreRefused } from '../support/refused-commits.js';

type TokenPair = components['schemas']['TokenPair'];

const ANA = { email: 'ana@example.com', password: 'correct-horse-1' };
const BEN = { email: 'ben@example.com', password: 'correct-horse-2' };
const REQUESTS_AT_ONCE = 10;
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const INVALID_REFRESH_TOKEN = { status: 401, code: 'INVALID_REFRESH_TOKEN' };

describe('POST /auth/logout (US-41)', () => {
  const tokens = new Set<string>();
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let ana: LoggedInUser;
  let session: Session;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    // Without this default, no test would notice a logout that does not set its own isolation level.
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app, logs } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    ana = await registerAndLogIn(app, ANA);
    session = await prisma.session.findFirstOrThrow();
    remember(ana);
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  function remember({ accessToken, refreshToken }: TokenPair): void {
    tokens.add(accessToken).add(refreshToken);
  }

  async function logInAgain(credentials = ANA): Promise<TokenPair> {
    const pair = await logIn(app, credentials);
    remember(pair);
    return pair;
  }

  async function refreshed(refreshToken: string): Promise<TokenPair> {
    const response = await refresh(app, refreshToken);
    expect(response.status).toBe(200);
    remember(response.body as TokenPair);
    return response.body as TokenPair;
  }

  async function expectRefused(refreshToken: string): Promise<void> {
    expectProblem(await refresh(app, refreshToken), INVALID_REFRESH_TOKEN);
  }

  function expectLoggedOut(response: Response): void {
    expect(response.status).toBe(204);
    expect(response.text).toBe('');
  }

  function logoutEvent(): object {
    return {
      event: 'auth.logout.succeeded',
      outcome: 'success',
      userId: ana.account.id,
      sessionId: session.id,
    };
  }

  async function storedSessions(): Promise<Session[]> {
    return prisma.session.findMany({ orderBy: { id: 'asc' } });
  }

  it('AC-41.5, AC-41.6: 10 requests at the same moment all succeed, and the session ends once', async () => {
    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM sessions FOR UPDATE`;
      const pending = Promise.all(
        Array.from({ length: REQUESTS_AT_ONCE }, async () => logOut(app, ana.refreshToken)),
      );
      await expectWaitingForLock(outsider, REQUESTS_AT_ONCE);
      return { answers: pending };
    });
    const responses = await answers;

    responses.forEach(expectLoggedOut);
    expect(responses.flatMap((response) => logs.securityEventsOf(response))).toEqual([
      logoutEvent(),
    ]);
    await expectRefused(ana.refreshToken);
  });

  it('AC-41.5: the token of a refresh at the same moment is refused at its first use', async () => {
    const { answer } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM refresh_tokens FOR UPDATE`;
      const pending = refreshed(ana.refreshToken);
      await expectWaitingForLock(outsider, 1);
      expectLoggedOut(await logOut(app, ana.refreshToken));
      return { answer: pending };
    });

    const { refreshToken: newest } = await answer;
    expectProblem(await refresh(app, newest), INVALID_REFRESH_TOKEN);
  });

  it('AC-41.1, AC-41.6: ends the session of the refresh token, with one event', async () => {
    const response = await logOut(app, ana.refreshToken);

    expectLoggedOut(response);
    expect(logs.securityEventsOf(response)).toEqual([logoutEvent()]);
    await expect(storedSessions()).resolves.toEqual([
      {
        ...session,
        revokedAt: expect.any(Date) as Date,
        updatedAt: expect.any(Date) as Date,
        updatedBy: ana.account.id,
      },
    ]);
    await expectRefused(ana.refreshToken);
  });

  it('AC-41.1: a wrong access token sent along does not matter, and the real one still works', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/logout')
      .auth('not-a-token', { type: 'bearer' })
      .send({ refreshToken: ana.refreshToken });

    expectLoggedOut(response);
    await expectRefused(ana.refreshToken);
    const account = await request(app.getHttpServer())
      .get('/users/me')
      .auth(ana.accessToken, { type: 'bearer' });
    expect(account.status).toBe(200);
  });

  it('AC-41.2, AC-41.6: a token that was used before ends the session, also for the newest token', async () => {
    const { refreshToken: newest } = await refreshed(ana.refreshToken);

    const response = await logOut(app, ana.refreshToken);

    expectLoggedOut(response);
    expect(logs.securityEventsOf(response)).toEqual([logoutEvent()]);
    await expectRefused(newest);
  });

  it('AC-41.3: leaves other devices and other accounts logged in', async () => {
    const otherDevice = await logInAgain();
    const ben = await registerAndLogIn(app, BEN);
    remember(ben);

    expectLoggedOut(await logOut(app, ana.refreshToken));

    expectProblem(await refresh(app, ana.refreshToken), INVALID_REFRESH_TOKEN);
    await refreshed(otherDevice.refreshToken);
    await refreshed(ben.refreshToken);
  });

  it('AC-41.4, AC-41.6: answers alike, changes nothing and writes no event without a session to end', async () => {
    const reused = await logInAgain();
    await refreshed(reused.refreshToken);
    await expectRefused(reused.refreshToken);
    await logOut(app, ana.refreshToken);
    const expired = await logInAgain();
    await prisma.session.updateMany({
      where: { revokedAt: null },
      data: { expiresAt: new Date(Date.now() - 1), updatedBy: TEST_USER_ID },
    });
    const before = await storedSessions();

    for (const refreshToken of [
      ana.refreshToken,
      reused.refreshToken,
      expired.refreshToken,
      generateRefreshToken(),
      'abc',
      'a\0b',
    ]) {
      const response = await logOut(app, refreshToken);

      expectLoggedOut(response);
      expect(logs.securityEventsOf(response)).toEqual([]);
    }
    expect(before).toHaveLength(3);
    await expect(storedSessions()).resolves.toEqual(before);
  });

  it.each([
    ['no refresh token', {}, ['refreshToken']],
    ['an empty one', { refreshToken: '' }, ['refreshToken']],
    ['one of 129 characters', { refreshToken: 'x'.repeat(129) }, ['refreshToken']],
    ['one that is no text', { refreshToken: 1234567 }, ['refreshToken']],
    [
      'two invalid fields',
      { refreshToken: 'x'.repeat(129), everywhere: 'yes-please' },
      ['everywhere', 'refreshToken'],
    ],
  ])('AC-41.4: refuses %s and names each invalid field', async (_case, body, fields) => {
    const response = await request(app.getHttpServer()).post('/auth/logout').send(body);

    const { errors = [] } = expectProblem(response, INVALID);
    expect(errors.map(({ field }) => field).sort()).toEqual(fields);
    for (const value of Object.values(body).filter((sent) => sent !== '')) {
      expect(response.text).not.toContain(String(value));
    }
    expect(logs.securityEventsOf(response)).toEqual([]);
  });

  it('AC-41.6: writes no event when the database refuses the end, and the session goes on', async () => {
    await whileCommitsAreRefused(outsider, 'UPDATE ON sessions', async () => {
      const response = await logOut(app, ana.refreshToken);

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(logs.securityEventsOf(response)).toEqual([]);
    });

    await refreshed(ana.refreshToken);
  });

  // Keep this test last: it searches the log of all tests above it for tokens.
  it('AC-41.6: no log line holds a token', () => {
    expect(logs.rawText()).toContain('auth.logout.succeeded');
    expect(tokens.size).toBeGreaterThan(20);
    for (const token of tokens) {
      expect(logs.rawText()).not.toContain(token);
    }
  });
});
