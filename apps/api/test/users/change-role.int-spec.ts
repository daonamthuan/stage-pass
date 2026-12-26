import type { Server } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import { Controller, Get, type INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import request, { type Response } from 'supertest';

import { Roles } from '../../src/common/access/roles.decorator.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PrismaClient, type Role, type User } from '../../src/generated/prisma/client.js';
import { type LoggedInUser, logIn, logInWithRole } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';
import { expectProblem } from '../support/problem.js';

const PASSWORD = 'correct-horse-1';
const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const LAST_ADMIN = { status: 409, code: 'LAST_ADMIN' };
const LOCK_WAIT_MS = 3000;
const LOCK_POLL_MS = 20;

@Controller('test')
class OrganizerController {
  @Roles('organizer')
  @Get('organizer-only')
  run(): object {
    return {};
  }
}

describe('PUT /users/:userId/role (US-10)', () => {
  const secrets = new Set([PASSWORD]);
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;
  let outsider: PrismaClient;

  beforeAll(async () => {
    database = await startDatabase();
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    await outsider.$executeRaw`
      ALTER ROLE CURRENT_USER SET default_transaction_isolation = 'repeatable read'`;
    ({ app, logs } = await startApp({
      databaseUrl: database.url,
      controllers: [OrganizerController],
    }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function loggedIn(name: string, role: Role): Promise<LoggedInUser> {
    const user = await logInWithRole(app, {
      email: `${name}@example.com`,
      password: PASSWORD,
      role,
    });
    for (const secret of [user.account.email, user.accessToken, user.refreshToken]) {
      secrets.add(secret);
    }
    return user;
  }

  async function newTokenOf({ account }: LoggedInUser): Promise<string> {
    const { accessToken, refreshToken } = await logIn(app, {
      email: account.email,
      password: PASSWORD,
    });
    secrets.add(accessToken).add(refreshToken);
    return accessToken;
  }

  async function changeRole(
    { accessToken }: LoggedInUser,
    userId: string,
    body: object,
  ): Promise<Response> {
    return request(app.getHttpServer())
      .put(`/users/${userId}/role`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send(body);
  }

  async function callAsOrganizer(accessToken: string): Promise<number> {
    const { status } = await request(app.getHttpServer())
      .get('/test/organizer-only')
      .set('Authorization', `Bearer ${accessToken}`);
    return status;
  }

  async function stored({ account }: LoggedInUser): Promise<User> {
    return prisma.user.findUniqueOrThrow({ where: { id: account.id } });
  }

  async function storedRoles(...users: LoggedInUser[]): Promise<Role[]> {
    const accounts = await Promise.all(users.map(stored));
    return accounts.map(({ role }) => role);
  }

  async function countWaitingForLock(): Promise<number> {
    const waiting = await outsider.$queryRaw<unknown[]>`
      SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return waiting.length;
  }

  async function atTheSameMoment(
    first: () => Promise<Response>,
    second: () => Promise<Response>,
  ): Promise<Response[]> {
    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE role = 'admin' FOR UPDATE`;
      const pending = Promise.all([first(), second()]);
      const deadline = performance.now() + LOCK_WAIT_MS;
      while ((await countWaitingForLock()) < 2 && performance.now() < deadline) {
        await sleep(LOCK_POLL_MS);
      }
      await expect(countWaitingForLock()).resolves.toBe(2);
      return { answers: pending };
    });
    return answers;
  }

  it('AC-10.4: when two admins step down at the same moment, one of them stays', async () => {
    const ana = await loggedIn('ana', 'admin');
    const binh = await loggedIn('binh', 'admin');

    const responses = await atTheSameMoment(
      async () => changeRole(ana, ana.account.id, { role: 'customer' }),
      async () => changeRole(binh, binh.account.id, { role: 'customer' }),
    );

    expect(responses.map(({ status }) => status).sort()).toEqual([200, LAST_ADMIN.status]);
    for (const refused of responses.filter(({ status }) => status !== 200)) {
      expectProblem(refused, LAST_ADMIN);
    }
    expect((await storedRoles(ana, binh)).sort()).toEqual(['admin', 'customer']);
  });

  it('AC-10.4: when two admins demote each other at the same moment, one of them stays', async () => {
    const ana = await loggedIn('ana', 'admin');
    const binh = await loggedIn('binh', 'admin');

    const responses = await atTheSameMoment(
      async () => changeRole(ana, binh.account.id, { role: 'customer' }),
      async () => changeRole(binh, ana.account.id, { role: 'customer' }),
    );

    expect(responses.map(({ status }) => status).sort()).toEqual([200, FORBIDDEN.status]);
    for (const refused of responses.filter(({ status }) => status !== 200)) {
      expectProblem(refused, FORBIDDEN);
    }
    expect((await storedRoles(ana, binh)).sort()).toEqual(['admin', 'customer']);
  });

  it('AC-10.4: the only admin cannot step down', async () => {
    const admin = await loggedIn('admin', 'admin');

    const response = await changeRole(admin, admin.account.id, { role: 'customer' });

    expectProblem(response, LAST_ADMIN);
    await expect(storedRoles(admin)).resolves.toEqual(['admin']);
  });

  it('AC-10.4: an admin can step down while another one remains', async () => {
    const admin = await loggedIn('admin', 'admin');
    const other = await loggedIn('other', 'admin');

    const response = await changeRole(admin, admin.account.id, { role: 'customer' });

    expect(response.status).toBe(200);
    await expect(storedRoles(admin, other)).resolves.toEqual(['customer', 'admin']);
  });

  it.each<[Role, Role]>([
    ['customer', 'organizer'],
    ['organizer', 'admin'],
    ['admin', 'customer'],
  ])('AC-10.1: an admin changes the role %s to %s', async (oldRole, role) => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', oldRole);

    const response = await changeRole(admin, ana.account.id, { role });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: ana.account.id, email: 'ana@example.com', role });
    await expect(storedRoles(admin, ana)).resolves.toEqual(['admin', role]);
  });

  it.each<Role>(['organizer', 'admin'])(
    'AC-10.1: setting the role %s again changes nothing',
    async (role) => {
      const admin = await loggedIn('admin', 'admin');
      const user = role === 'admin' ? admin : await loggedIn('ana', role);
      const before = await stored(user);

      const response = await changeRole(admin, user.account.id, { role });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(user.account);
      await expect(stored(user)).resolves.toEqual(before);
    },
  );

  it('AC-10.1: finds the account when its ID is in upper case', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const response = await changeRole(admin, ana.account.id.toUpperCase(), { role: 'organizer' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ana.account, role: 'organizer' });
  });

  it.each<Role>(['customer', 'organizer'])(
    'AC-10.2: refuses the role %s, whatever the request says',
    async (role) => {
      const admin = await loggedIn('admin', 'admin');
      const caller = await loggedIn('ana', role);

      const responses = [
        await changeRole(caller, caller.account.id, { role: 'admin' }),
        await changeRole(caller, admin.account.id, { role: 'customer' }),
        await changeRole(caller, UNKNOWN_ID, { role: 'customer' }),
        await changeRole(caller, 'no-id', { role: 'superuser' }),
      ];

      for (const response of responses) {
        expectProblem(response, FORBIDDEN);
      }
      await expect(storedRoles(admin, caller)).resolves.toEqual(['admin', role]);
    },
  );

  it('AC-10.3: a new role counts from the next login on, and an old token keeps the old one', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    await changeRole(admin, ana.account.id, { role: 'organizer' });
    const asOrganizer = await newTokenOf(ana);

    await expect(callAsOrganizer(ana.accessToken)).resolves.toBe(403);
    await expect(callAsOrganizer(asOrganizer)).resolves.toBe(200);

    await changeRole(admin, ana.account.id, { role: 'customer' });
    const asCustomer = await newTokenOf(ana);

    await expect(callAsOrganizer(asOrganizer)).resolves.toBe(200);
    await expect(callAsOrganizer(asCustomer)).resolves.toBe(403);
  });

  it('AC-10.5: a former admin cannot change any role with the old token', async () => {
    const admin = await loggedIn('admin', 'admin');
    const former = await loggedIn('former', 'admin');
    const ana = await loggedIn('ana', 'customer');
    await changeRole(admin, former.account.id, { role: 'customer' });

    const responses = [
      await changeRole(former, former.account.id, { role: 'admin' }),
      await changeRole(former, ana.account.id, { role: 'admin' }),
      await changeRole(former, admin.account.id, { role: 'customer' }),
      await changeRole(former, UNKNOWN_ID, { role: 'customer' }),
    ];

    for (const response of responses) {
      expectProblem(response, FORBIDDEN);
    }
    await expect(storedRoles(admin, former, ana)).resolves.toEqual([
      'admin',
      'customer',
      'customer',
    ]);
  });

  it('AC-10.5: refuses the token of an admin whose account does not exist any more', async () => {
    const deleted = await loggedIn('deleted', 'admin');
    const ana = await loggedIn('ana', 'customer');
    await prisma.user.delete({ where: { id: deleted.account.id } });

    expectProblem(await changeRole(deleted, ana.account.id, { role: 'admin' }), FORBIDDEN);
    await expect(storedRoles(ana)).resolves.toEqual(['customer']);
  });

  it('AC-10.6: answers 404 for an account that does not exist', async () => {
    const admin = await loggedIn('admin', 'admin');

    expectProblem(await changeRole(admin, UNKNOWN_ID, { role: 'organizer' }), NOT_FOUND);
  });

  it.each([
    ['a role that does not exist', { role: 'superuser' }, ['role']],
    ['a role in another case', { role: 'Organizer' }, ['role']],
    ['no role', {}, ['role']],
    ['a field it does not know', { role: 'organizer', email: 'x@example.com' }, ['email']],
    ['two invalid fields', { role: 'superuser', email: 'x@example.com' }, ['email', 'role']],
  ])('AC-10.6: refuses %s and names each invalid field', async (_case, body, fields) => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const { errors = [] } = expectProblem(await changeRole(admin, ana.account.id, body), INVALID);

    expect(errors.map(({ field }) => field).sort()).toEqual(fields);
    await expect(storedRoles(ana)).resolves.toEqual(['customer']);
  });

  it('AC-10.6: refuses an ID that is not valid, also together with an invalid body', async () => {
    const admin = await loggedIn('admin', 'admin');

    const invalidId = expectProblem(await changeRole(admin, 'no-id', { role: 'admin' }), INVALID);
    const both = expectProblem(await changeRole(admin, 'no-id', {}), INVALID);

    expect(invalidId.errors).toEqual([{ field: 'userId', message: 'must be a valid ID' }]);
    expect(['userId', 'role']).toContain(both.errors?.[0]?.field);
    expect(both.errors).toHaveLength(1);
  });

  it('AC-10.7: writes exactly one event for a change', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const response = await changeRole(admin, ana.account.id, { role: 'organizer' });

    expect(logs.securityEventsOf(response)).toEqual([
      {
        event: 'auth.role.changed',
        outcome: 'success',
        adminId: admin.account.id,
        userId: ana.account.id,
        oldRole: 'customer',
        newRole: 'organizer',
      },
    ]);
  });

  it('AC-10.7: writes no event when nothing changes', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const responses = [
      await changeRole(admin, ana.account.id, { role: 'customer' }),
      await changeRole(admin, ana.account.id, { role: 'superuser' }),
      await changeRole(ana, ana.account.id, { role: 'admin' }),
      await changeRole(admin, UNKNOWN_ID, { role: 'organizer' }),
      await changeRole(admin, admin.account.id, { role: 'customer' }),
    ];

    expect(responses.map(({ status }) => status)).toEqual([200, 400, 403, 404, 409]);
    expect(responses.flatMap((response) => logs.securityEventsOf(response))).toEqual([]);
  });

  it('AC-10.7: writes no event for a change that the database refuses at the end', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');
    await outsider.$executeRaw`
      CREATE FUNCTION refuse_commit() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'refused at the commit'; END $$`;
    await outsider.$executeRaw`
      CREATE CONSTRAINT TRIGGER refuse_commit AFTER UPDATE ON users
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse_commit()`;

    try {
      const response = await changeRole(admin, ana.account.id, { role: 'organizer' });

      expectProblem(response, { status: 500, code: 'INTERNAL_ERROR' });
      expect(logs.securityEventsOf(response)).toEqual([]);
    } finally {
      await outsider.$executeRaw`DROP FUNCTION refuse_commit CASCADE`;
    }

    await expect(storedRoles(ana)).resolves.toEqual(['customer']);
    expect((await changeRole(admin, ana.account.id, { role: 'organizer' })).status).toBe(200);
  });

  // Keep this test last: it searches the log of all tests above it for secrets.
  it('AC-10.7: no log line holds a password, a token or an email address', () => {
    const output = logs.rawText();

    expect(output).toContain('auth.role.changed');
    expect(secrets.size).toBeGreaterThan(20);
    for (const secret of secrets) {
      expect(output).not.toContain(secret);
    }
  });
});
