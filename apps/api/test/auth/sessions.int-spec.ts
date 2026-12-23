import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request, { type Response } from 'supertest';

import { generateRefreshToken } from '../../src/auth/sessions/refresh-token.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { Session } from '../../src/generated/prisma/client.js';
import {
  type Credentials,
  logIn,
  logOut,
  refresh,
  registerAndLogIn,
  type TokenPair,
  type UserAccount,
} from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';

const ANA: Credentials = { email: 'ana@example.com', password: 'correct-horse-1' };
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TOLERANCE_MS = 5000;
const PARALLEL_REFRESHES = 10;
const RACE_ROUNDS = 5;
const LOCK_WAIT_MS = 3000;
const LOCK_POLL_MS = 20;

describe('sessions: POST /auth/refresh and POST /auth/logout (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let account: UserAccount;
  let tokens: TokenPair;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    ({ account, tokens } = await registerAndLogIn(app, ANA));
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function refreshed(refreshToken: string): Promise<TokenPair> {
    const response = await refresh(app, refreshToken);
    expect(response.status).toBe(200);
    return response.body as TokenPair;
  }

  async function refreshStatus(refreshToken: string): Promise<number> {
    return (await refresh(app, refreshToken)).status;
  }

  async function currentUser(accessToken: string): Promise<Response> {
    return request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
  }

  async function onlySession(): Promise<Session> {
    await expect(prisma.session.count()).resolves.toBe(1);
    return prisma.session.findFirstOrThrow();
  }

  function withoutCorrelationId(response: Response): object {
    const { correlationId, ...rest } = response.body as { correlationId: string };
    expect(correlationId).not.toBe('');
    return rest;
  }

  describe('refresh', () => {
    it('AC-02.20: returns new tokens for the same session, with the current role', async () => {
      await prisma.user.update({ where: { id: account.id }, data: { role: 'organizer' } });

      const response = await refresh(app, tokens.refreshToken);
      const now = Date.now();

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      const pair = response.body as TokenPair;
      expect(pair.tokenType).toBe('Bearer');
      expect(pair.refreshToken).toMatch(/^[\w-]{43}$/);
      expect(pair.refreshToken).not.toBe(tokens.refreshToken);
      const lifetime = Date.parse(pair.accessTokenExpiresAt) - now;
      expect(Math.abs(lifetime - FIFTEEN_MINUTES_MS)).toBeLessThan(TOLERANCE_MS);
      expect(new JwtService().decode<unknown>(pair.accessToken)).toMatchObject({
        sub: account.id,
        role: 'organizer',
        sid: (await onlySession()).id,
      });
      expect((await currentUser(pair.accessToken)).status).toBe(200);
      await expect(refreshStatus(tokens.refreshToken)).resolves.toBe(401);
    });

    it('AC-02.20: refreshing never extends the session past 7 days (SC-007)', async () => {
      const first = await refreshed(tokens.refreshToken);
      const second = await refreshed(first.refreshToken);

      const { createdAt, expiresAt } = await onlySession();
      expect(expiresAt.getTime() - createdAt.getTime()).toBe(SEVEN_DAYS_MS);
      expect([tokens, first, second].map((pair) => pair.sessionExpiresAt)).toEqual(
        Array(3).fill(expiresAt.toISOString()),
      );
    });

    it('AC-02.20: a refresh that fails on the server does not use up the token', async () => {
      await prisma.$executeRaw`ALTER TABLE users RENAME COLUMN role TO unreadable_role`;
      let failed: Response;
      try {
        failed = await refresh(app, tokens.refreshToken);
      } finally {
        await prisma.$executeRaw`ALTER TABLE users RENAME COLUMN unreadable_role TO role`;
      }

      expect(failed.status).toBe(500);
      await expect(refreshStatus(tokens.refreshToken)).resolves.toBe(200);
    });

    it('AC-02.21: using a token twice ends the session, also for its newest token', async () => {
      const { refreshToken: newest } = await refreshed(tokens.refreshToken);

      const reuse = await refresh(app, tokens.refreshToken);

      expect(reuse.status).toBe(401);
      expect(reuse.body).toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });
      await expect(refreshStatus(newest)).resolves.toBe(401);
      await expect(onlySession()).resolves.toMatchObject({
        revokedAt: expect.any(Date) as Date,
        revokedReason: 'token_reuse',
      });
    });

    it('AC-02.22: malformed, unknown, used, revoked and expired tokens get one answer', async () => {
      const used = tokens.refreshToken;
      const { refreshToken: revoked } = await refreshed(used);
      const responses = [
        await refresh(app, 'abc'),
        await refresh(app, generateRefreshToken()),
        await refresh(app, used),
        await refresh(app, revoked),
      ];
      const { refreshToken: expired } = await logIn(app, ANA);
      await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
      responses.push(await refresh(app, expired));

      const [first] = responses.map(withoutCorrelationId);
      expect(first).toMatchObject({ status: 401, code: 'INVALID_REFRESH_TOKEN' });
      expect(responses.map((response) => response.status)).toEqual(Array(5).fill(401));
      expect(responses.map(withoutCorrelationId)).toEqual(Array(5).fill(first));
    });

    it('AC-02.22: refusing an expired session writes nothing', async () => {
      await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });

      await expect(refreshStatus(tokens.refreshToken)).resolves.toBe(401);

      await expect(onlySession()).resolves.toMatchObject({ revokedAt: null });
      await expect(prisma.refreshToken.findMany()).resolves.toMatchObject([{ usedAt: null }]);
    });

    it('AC-02.25: of 10 parallel refreshes with one token exactly one succeeds (SC-008)', async () => {
      const responses = await Promise.all(
        Array.from({ length: PARALLEL_REFRESHES }, async () => refresh(app, tokens.refreshToken)),
      );

      const succeeded = responses.filter((response) => response.status === 200);
      const refused = responses.filter((response) => response.status === 401);
      expect(succeeded).toHaveLength(1);
      expect(refused).toHaveLength(PARALLEL_REFRESHES - 1);
      await expect(onlySession()).resolves.toMatchObject({ revokedReason: 'token_reuse' });
      const { refreshToken } = succeeded[0]?.body as TokenPair;
      await expect(refreshStatus(refreshToken)).resolves.toBe(401);
    });

    it('AC-02.26: the database holds only digests of refresh tokens', async () => {
      const { refreshToken: second } = await refreshed(tokens.refreshToken);

      const stored = await prisma.refreshToken.findMany();
      const everything = JSON.stringify([stored, await prisma.session.findMany()]);

      expect(stored).toHaveLength(2);
      expect(stored.every(({ tokenDigest }) => /^[0-9a-f]{64}$/.test(tokenDigest))).toBe(true);
      expect(everything).not.toContain(tokens.refreshToken);
      expect(everything).not.toContain(second);
    });
  });

  describe('logout', () => {
    it('AC-02.23: ends the session; the access token works until it expires', async () => {
      const response = await logOut(app, tokens.refreshToken);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      await expect(onlySession()).resolves.toMatchObject({
        revokedAt: expect.any(Date) as Date,
        revokedReason: 'logout',
      });
      await expect(refreshStatus(tokens.refreshToken)).resolves.toBe(401);
      expect((await currentUser(tokens.accessToken)).status).toBe(200);
    });

    it('AC-02.23: also ends the session with a token that was already used', async () => {
      const { refreshToken: newest } = await refreshed(tokens.refreshToken);

      expect((await logOut(app, tokens.refreshToken)).status).toBe(204);

      await expect(onlySession()).resolves.toMatchObject({ revokedReason: 'logout' });
      await expect(refreshStatus(newest)).resolves.toBe(401);
    });

    it('AC-02.23: logging out again changes nothing and gets the same answer', async () => {
      await logOut(app, tokens.refreshToken);
      const before = await onlySession();

      const response = await logOut(app, tokens.refreshToken);

      expect(response.status).toBe(204);
      await expect(onlySession()).resolves.toEqual(before);
    });

    it.each([
      ['a malformed token', 'abc'],
      ['an unknown token', generateRefreshToken()],
    ])('AC-02.23: %s gets the same answer and ends nothing', async (_case, refreshToken) => {
      expect((await logOut(app, refreshToken)).status).toBe(204);

      await expect(onlySession()).resolves.toMatchObject({ revokedAt: null });
    });

    it('AC-02.24: the session on another device keeps working', async () => {
      const otherDevice = await logIn(app, ANA);

      await logOut(app, tokens.refreshToken);

      await expect(refreshStatus(otherDevice.refreshToken)).resolves.toBe(200);
      await expect(refreshStatus(tokens.refreshToken)).resolves.toBe(401);
    });
  });

  describe('refresh against logout', () => {
    async function waitForBlockedQuery(): Promise<void> {
      const deadline = performance.now() + LOCK_WAIT_MS;
      while (performance.now() < deadline) {
        const [row] = await prisma.$queryRaw<
          { waiting: number }[]
        >`SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted`;
        if (row !== undefined && row.waiting > 0) {
          return;
        }
        await sleep(LOCK_POLL_MS);
      }
      throw new Error('No query waited for the session lock.');
    }

    it('AC-02.23: after both at the same moment, no refresh token works', async () => {
      for (let round = 1; round <= RACE_ROUNDS; round += 1) {
        const { refreshToken } = await logIn(app, ANA);

        const [refreshResponse, logoutResponse] = await Promise.all([
          refresh(app, refreshToken),
          logOut(app, refreshToken),
        ]);

        expect([200, 401]).toContain(refreshResponse.status);
        expect(logoutResponse.status).toBe(204);
        const { refreshToken: newest = refreshToken } = refreshResponse.body as Partial<TokenPair>;
        await expect(refreshStatus(newest)).resolves.toBe(401);
      }
    });

    it('AC-02.23: a refresh that arrives while a logout is running is refused', async () => {
      const { id } = await onlySession();
      let refreshing: Promise<Response> | undefined;

      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM sessions WHERE id = ${id}::uuid FOR UPDATE`;
        refreshing = refresh(app, tokens.refreshToken);
        await waitForBlockedQuery();
        await tx.session.update({
          where: { id },
          data: { revokedAt: new Date(), revokedReason: 'logout' },
        });
      });

      expect((await refreshing)?.status).toBe(401);
      await expect(prisma.refreshToken.count()).resolves.toBe(1);
    });
  });

  it.each(['/auth/refresh', '/auth/logout'])(
    'AC-02.22: %s refuses a body that breaks the request format, naming the field',
    async (path) => {
      const bodies = [{}, { refreshToken: '' }, { refreshToken: 'a'.repeat(129) }];

      for (const body of bodies) {
        const response = await request(app.getHttpServer()).post(path).send(body);

        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({
          code: 'VALIDATION_FAILED',
          errors: [{ field: 'refreshToken' }],
        });
      }
    },
  );
});
