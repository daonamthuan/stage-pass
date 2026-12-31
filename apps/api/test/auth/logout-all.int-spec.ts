import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient, type Session } from '../../src/generated/prisma/client.js';
import {
  type LoggedInUser,
  logIn,
  logOutEverywhere,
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
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const INVALID_REFRESH_TOKEN = { status: 401, code: 'INVALID_REFRESH_TOKEN' };

describe('POST /auth/logout-all (US-20)', () => {
  const tokens = new Set<string>();
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let ana: LoggedInUser;
  let anaSessionId: string;
  let phone: TokenPair;
  let tablet: TokenPair;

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
    remember(ana);
    ({ id: anaSessionId } = await prisma.session.findFirstOrThrow());
    phone = await logInAgain();
    tablet = await logInAgain();
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  function remember({ accessToken, refreshToken }: TokenPair): void {
    tokens.add(accessToken).add(refreshToken);
  }

  async function logInAgain(): Promise<TokenPair> {
    const pair = await logIn(app, ANA);
    remember(pair);
    return pair;
  }

  async function logInAsBen(): Promise<LoggedInUser> {
    const ben = await registerAndLogIn(app, BEN);
    remember(ben);
    return ben;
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
      event: 'auth.logout_all.succeeded',
      outcome: 'success',
      userId: ana.account.id,
      sessionId: anaSessionId,
      sessionCount: 3,
    };
  }

  async function storedSessions(): Promise<Session[]> {
    return prisma.session.findMany({ orderBy: { id: 'asc' } });
  }

  it('AC-20.5, AC-20.6: 10 requests at the same moment all succeed, and each session ends once', async () => {
    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM sessions FOR UPDATE`;
      const pending = Promise.all(
        Array.from({ length: REQUESTS_AT_ONCE }, async () =>
          logOutEverywhere(app, ana.accessToken),
        ),
      );
      await expectWaitingForLock(outsider, REQUESTS_AT_ONCE);
      return { answers: pending };
    });
    const responses = await answers;

    responses.forEach(expectLoggedOut);
    expect(responses.flatMap((response) => logs.securityEventsOf(response))).toEqual([
      logoutEvent(),
    ]);
    for (const { refreshToken } of [ana, phone, tablet]) {
      await expectRefused(refreshToken);
    }
  });

  it('AC-20.5: the token of a refresh at the same moment is refused at its first use', async () => {
    const { answer } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM refresh_tokens FOR UPDATE`;
      const pending = refreshed(phone.refreshToken);
      await expectWaitingForLock(outsider, 1);
      expectLoggedOut(await logOutEverywhere(app, ana.accessToken));
      return { answer: pending };
    });

    const { refreshToken: newest } = await answer;
    expectProblem(await refresh(app, newest), INVALID_REFRESH_TOKEN);
  });

  it('AC-20.1, AC-20.6: ends the sessions of all devices with one event, and a new login works', async () => {
    const { refreshToken: newestOfPhone } = await refreshed(phone.refreshToken);
    await prisma.session.updateMany({ data: { updatedBy: TEST_USER_ID } });
    const before = await storedSessions();

    const response = await logOutEverywhere(app, ana.accessToken);

    expectLoggedOut(response);
    expect(logs.securityEventsOf(response)).toEqual([logoutEvent()]);
    expect(before).toHaveLength(3);
    await expect(storedSessions()).resolves.toEqual(
      before.map((session) => ({
        ...session,
        revokedAt: expect.any(Date) as Date,
        updatedAt: expect.any(Date) as Date,
        updatedBy: ana.account.id,
      })),
    );
    for (const refreshToken of [ana.refreshToken, newestOfPhone, tablet.refreshToken]) {
      await expectRefused(refreshToken);
    }
    const { refreshToken: ofNewLogin } = await logInAgain();
    await refreshed(ofNewLogin);
  });

  it('AC-20.2: leaves other accounts logged in, also one that the request names', async () => {
    const ben = await logInAsBen();

    const response = await request(app.getHttpServer())
      .post('/auth/logout-all')
      .query({ userId: ben.account.id })
      .auth(ana.accessToken, { type: 'bearer' })
      .send({ userId: ben.account.id, refreshToken: ben.refreshToken });

    expectLoggedOut(response);
    expectProblem(await refresh(app, ana.refreshToken), INVALID_REFRESH_TOKEN);
    await refreshed(ben.refreshToken);
  });

  it('AC-20.3, AC-20.6: answers alike, changes nothing and writes no event without a session to end', async () => {
    expectLoggedOut(await logOutEverywhere(app, ana.accessToken));
    const ben = await logInAsBen();
    await prisma.session.updateMany({
      where: { userId: ben.account.id },
      data: { expiresAt: new Date(Date.now() - 1), updatedBy: TEST_USER_ID },
    });
    const before = await storedSessions();

    for (const { accessToken } of [ana, ben]) {
      const response = await logOutEverywhere(app, accessToken);

      expectLoggedOut(response);
      expect(logs.securityEventsOf(response)).toEqual([]);
    }
    expect(before).toHaveLength(4);
    await expect(storedSessions()).resolves.toEqual(before);
  });

  it.each([
    ['no access token', {}],
    ['a broken one', { authorization: 'Bearer not-a-token' }],
  ])(
    'AC-20.4, AC-20.6: refuses %s, also with a refresh token in the body, and ends no session',
    async (_case, headers) => {
      const response = await request(app.getHttpServer())
        .post('/auth/logout-all')
        .set(headers)
        .send({ refreshToken: ana.refreshToken });

      expectProblem(response, UNAUTHORIZED);
      expect(logs.securityEventsOf(response)).toEqual([]);
      await refreshed(ana.refreshToken);
    },
  );

  it('AC-20.6: writes no event when the database refuses the end, and all sessions go on', async () => {
    await whileCommitsAreRefused(outsider, 'UPDATE ON sessions', async () => {
      const response = await logOutEverywhere(app, ana.accessToken);

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(logs.securityEventsOf(response)).toEqual([]);
    });

    for (const { refreshToken } of [ana, phone, tablet]) {
      await refreshed(refreshToken);
    }
  });

  // Keep this test last: it searches the log of all tests above it for tokens.
  it('AC-20.6: no log line holds a token', () => {
    expect(logs.rawText()).toContain('auth.logout_all.succeeded');
    expect(tokens.size).toBeGreaterThan(40);
    for (const token of tokens) {
      expect(logs.rawText()).not.toContain(token);
    }
  });
});
