import { createHash } from 'node:crypto';
import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { generateRefreshToken } from '../../src/auth/sessions/refresh-token.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient, type Session } from '../../src/generated/prisma/client.js';
import { type LoggedInUser, logIn, refresh, registerAndLogIn } from '../support/accounts.js';
import { startApp, TEST_JWT_ACCESS_SECRET } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { expectWaitingForLock } from '../support/locks.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';
import { whileCommitsAreRefused } from '../support/refused-commits.js';

type TokenPair = components['schemas']['TokenPair'];

const EMAIL = 'ana@example.com';
const PASSWORD = 'correct-horse-1';
const EVENT = {
  name: 'Spring concert',
  venue: 'Opera House',
  startsAt: '2099-05-01T19:30:00+07:00',
  sellingMode: 'by_seat',
  maxSeatsPerOrder: 4,
};
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TOLERANCE_MS = 5000;
const REFRESH_TOKEN = /^[\w-]{43}$/;
const REQUESTS_AT_ONCE = 10;
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const INVALID_REFRESH_TOKEN = { status: 401, code: 'INVALID_REFRESH_TOKEN' };

describe('POST /auth/refresh (US-12)', () => {
  const tokens = new Set<string>();
  const refusedAnswers: string[] = [];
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
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app, logs } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    ana = await registerAndLogIn(app, { email: EMAIL, password: PASSWORD });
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

  async function send(refreshToken: string): Promise<Response> {
    tokens.add(refreshToken);
    const response = await refresh(app, refreshToken);
    if (response.status === 200) {
      remember(response.body as TokenPair);
    } else {
      refusedAnswers.push(response.text);
    }
    return response;
  }

  async function refreshed(refreshToken: string): Promise<TokenPair> {
    const response = await send(refreshToken);
    expect(response.status).toBe(200);
    return response.body as TokenPair;
  }

  async function sendAtTheSameMoment(refreshToken: string): Promise<Response[]> {
    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM refresh_tokens FOR UPDATE`;
      const pending = Promise.all(
        Array.from({ length: REQUESTS_AT_ONCE }, async () => send(refreshToken)),
      );
      await expectWaitingForLock(outsider, REQUESTS_AT_ONCE);
      return { answers: pending };
    });
    return answers;
  }

  async function storedSession(): Promise<Session> {
    return prisma.session.findUniqueOrThrow({ where: { id: session.id } });
  }

  async function endSessionsAfter(milliseconds: number): Promise<void> {
    const expiresAt = new Date(Date.now() + milliseconds);
    await prisma.session.updateMany({ data: { expiresAt, updatedBy: TEST_USER_ID } });
  }

  async function createEvent(accessToken: string): Promise<number> {
    const { status } = await request(app.getHttpServer())
      .post('/events')
      .auth(accessToken, { type: 'bearer' })
      .send(EVENT);
    return status;
  }

  function expectTimeFromNow(time: string, milliseconds: number): void {
    expect(Math.abs(Date.parse(time) - Date.now() - milliseconds)).toBeLessThan(TOLERANCE_MS);
  }

  function reuseEvent(): object {
    return {
      event: 'auth.refresh.reuse_detected',
      outcome: 'failure',
      userId: ana.account.id,
      sessionId: session.id,
    };
  }

  it('AC-12.3, AC-12.7: of 10 requests with one token at the same moment, one succeeds, and the session ends once', async () => {
    const responses = await sendAtTheSameMoment(ana.refreshToken);

    const succeeded = responses.filter(({ status }) => status === 200);
    const refused = responses.filter(({ status }) => status !== 200);
    expect(succeeded).toHaveLength(1);
    for (const response of refused) {
      expectProblem(response, INVALID_REFRESH_TOKEN);
    }
    expect((await storedSession()).revokedAt).toBeInstanceOf(Date);
    expect(responses.flatMap((response) => logs.securityEventsOf(response))).toEqual([
      reuseEvent(),
    ]);
    const { refreshToken } = succeeded[0]?.body as TokenPair;
    expectProblem(await send(refreshToken), INVALID_REFRESH_TOKEN);
  });

  it('AC-12.3, AC-12.7: a second use ends the session, also for its newest token, with one event', async () => {
    const { refreshToken: newest } = await refreshed(ana.refreshToken);

    const second = await send(ana.refreshToken);

    expectProblem(second, INVALID_REFRESH_TOKEN);
    const ended = await storedSession();
    expect(ended.revokedAt).toBeInstanceOf(Date);
    expect(logs.securityEventsOf(second)).toEqual([reuseEvent()]);

    const third = await send(ana.refreshToken);
    const withNewest = await send(newest);

    for (const response of [third, withNewest]) {
      expectProblem(response, INVALID_REFRESH_TOKEN);
      expect(logs.securityEventsOf(response)).toEqual([]);
    }
    await expect(storedSession()).resolves.toEqual(ended);
  });

  it('AC-12.3: a second use leaves the other sessions of the account alone', async () => {
    const otherDevice = await logIn(app, { email: EMAIL, password: PASSWORD });
    await refreshed(ana.refreshToken);

    await send(ana.refreshToken);

    expect((await send(otherDevice.refreshToken)).status).toBe(200);
  });

  it('AC-12.1: each refresh returns new tokens of the same session, and the newest one works', async () => {
    const first = await refreshed(ana.refreshToken);
    const second = await refreshed(first.refreshToken);

    expect(new Set([ana, first, second].map(({ refreshToken }) => refreshToken)).size).toBe(3);
    for (const pair of [first, second]) {
      expect(pair).toEqual({
        tokenType: 'Bearer',
        accessToken: expect.any(String) as string,
        accessTokenExpiresAt: expect.any(String) as string,
        refreshToken: expect.stringMatching(REFRESH_TOKEN) as string,
        sessionExpiresAt: expect.any(String) as string,
      });
      expectTimeFromNow(pair.accessTokenExpiresAt, FIFTEEN_MINUTES_MS);
      await expect(
        new JwtService().verifyAsync(pair.accessToken, {
          secret: TEST_JWT_ACCESS_SECRET,
          algorithms: ['HS256'],
        }),
      ).resolves.toMatchObject({ sub: ana.account.id, role: 'customer', sid: session.id });
      const me = await request(app.getHttpServer())
        .get('/users/me')
        .auth(pair.accessToken, { type: 'bearer' });
      expect(me.body).toEqual(ana.account);
    }
  });

  it('AC-12.1: the new access token has the role of that moment, and the old one keeps its own', async () => {
    await prisma.user.update({
      where: { id: ana.account.id },
      data: { role: 'organizer', updatedBy: TEST_USER_ID },
    });

    const { accessToken } = await refreshed(ana.refreshToken);

    await expect(createEvent(ana.accessToken)).resolves.toBe(403);
    await expect(createEvent(accessToken)).resolves.toBe(201);
  });

  it('AC-12.1: a wrong access token sent along does not matter', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/refresh')
      .auth('wrong', { type: 'bearer' })
      .send({ refreshToken: ana.refreshToken });

    expect(response.status).toBe(200);
    remember(response.body as TokenPair);
  });

  it('AC-12.2: no refresh moves the end of the session, 7 days after the login', async () => {
    const first = await refreshed(ana.refreshToken);
    const second = await refreshed(first.refreshToken);

    const { createdAt, expiresAt } = await storedSession();
    expect(expiresAt.getTime() - createdAt.getTime()).toBe(SEVEN_DAYS_MS);
    expect([ana, first, second].map(({ sessionExpiresAt }) => sessionExpiresAt)).toEqual(
      Array(3).fill(expiresAt.toISOString()),
    );
  });

  it('AC-12.2: refreshes until the 7 days are over, and then writes nothing', async () => {
    await endSessionsAfter(60_000);
    const { refreshToken } = await refreshed(ana.refreshToken);
    await endSessionsAfter(-1);
    const before = await prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });

    expectProblem(await send(refreshToken), INVALID_REFRESH_TOKEN);

    await expect(prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } })).resolves.toEqual(
      before,
    );
    await expect(storedSession()).resolves.toMatchObject({ revokedAt: null });
  });

  it('AC-12.4: answers every refused token alike', async () => {
    const { refreshToken: ofEndedSession } = await refreshed(ana.refreshToken);
    const responses = [
      await send('abc'),
      await send('a\0b'),
      await send(generateRefreshToken()),
      await send(ana.refreshToken),
      await send(ofEndedSession),
    ];
    const expired = await logIn(app, { email: EMAIL, password: PASSWORD });
    await endSessionsAfter(-1);
    responses.push(await send(expired.refreshToken));
    const deleted = await logIn(app, { email: EMAIL, password: PASSWORD });
    await prisma.user.deleteMany();
    responses.push(await send(deleted.refreshToken));

    const answers = responses.map((response) =>
      JSON.stringify({
        ...expectProblem(response, INVALID_REFRESH_TOKEN),
        correlationId: undefined,
      }),
    );

    expect(answers).toHaveLength(7);
    expect(new Set(answers).size).toBe(1);
  });

  it.each([
    ['no refresh token', {}, ['refreshToken']],
    ['an empty one', { refreshToken: '' }, ['refreshToken']],
    ['one of 129 characters', { refreshToken: 'x'.repeat(129) }, ['refreshToken']],
    ['one that is no text', { refreshToken: 1234567 }, ['refreshToken']],
    [
      'two invalid fields',
      { refreshToken: 'x'.repeat(129), remember: 'forever-please' },
      ['refreshToken', 'remember'],
    ],
  ])('AC-12.4: refuses %s and names each invalid field', async (_case, body, fields) => {
    const response = await request(app.getHttpServer()).post('/auth/refresh').send(body);

    const { errors = [] } = expectProblem(response, INVALID);
    expect(errors.map(({ field }) => field).sort()).toEqual(fields);
    for (const value of Object.values(body).filter((sent) => sent !== '')) {
      expect(response.text).not.toContain(String(value));
    }
    expect(logs.securityEventsOf(response)).toEqual([]);
  });

  it('AC-12.5, AC-12.7: a refresh that the database refuses at the end keeps its token', async () => {
    await whileCommitsAreRefused(outsider, 'INSERT ON refresh_tokens', async () => {
      const response = await send(ana.refreshToken);

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(logs.securityEventsOf(response)).toEqual([]);
    });

    await expect(prisma.refreshToken.findMany()).resolves.toMatchObject([{ usedAt: null }]);
    await refreshed(ana.refreshToken);
  });

  it('AC-12.5, AC-12.7: a second use that the database refuses at the end changes nothing, and the next one ends the session', async () => {
    await refreshed(ana.refreshToken);

    await whileCommitsAreRefused(outsider, 'UPDATE ON sessions', async () => {
      const response = await send(ana.refreshToken);

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(logs.securityEventsOf(response)).toEqual([]);
    });

    await expect(storedSession()).resolves.toMatchObject({ revokedAt: null });
    const next = await send(ana.refreshToken);
    expectProblem(next, INVALID_REFRESH_TOKEN);
    expect(logs.securityEventsOf(next)).toEqual([reuseEvent()]);
  });

  it('AC-12.6, AC-12.7: stores only digests, forbids caches to store the answer, and writes no event', async () => {
    const response = await send(ana.refreshToken);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(logs.securityEventsOf(response)).toEqual([]);
    const pair = response.body as TokenPair;
    const stored = await prisma.refreshToken.findMany();
    expect(stored.map(({ tokenDigest }) => tokenDigest).sort()).toEqual(
      [ana.refreshToken, pair.refreshToken]
        .map((token) => createHash('sha256').update(token).digest('hex'))
        .sort(),
    );
    const rows = JSON.stringify([stored, await prisma.session.findMany()]);
    for (const { accessToken, refreshToken } of [ana, pair]) {
      expect(rows).not.toContain(accessToken);
      expect(rows).not.toContain(refreshToken);
    }
  });

  // Keep this test last: it searches the log of all tests above it for secrets.
  it('AC-12.6: no log line and no refused answer holds a token, a password or an email address', () => {
    const issued = [...tokens].filter((token) => token.length >= 43);

    expect(logs.rawText()).toContain('auth.refresh.reuse_detected');
    expect(issued.length).toBeGreaterThan(20);
    expect(refusedAnswers.length).toBeGreaterThan(10);
    for (const secret of [...issued, EMAIL, PASSWORD]) {
      expect(logs.rawText()).not.toContain(secret);
      expect(refusedAnswers.join('\n')).not.toContain(secret);
    }
  });
});
