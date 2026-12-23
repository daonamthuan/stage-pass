import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import type { Role } from '../../src/users/role.js';
import { logIn, putRole, refresh, registerAccount, type TokenPair } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, type TestDatabase } from '../support/database.js';
import type { LogCapture } from '../support/log-capture.js';

const PASSWORD = 'correct-horse-1';
const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const RACE_ROUNDS = 5;

interface Caller {
  id: string;
  email: string;
  accessToken: string;
}

describe('PUT /users/:userId/role (US-02)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let logs: LogCapture;
  let prisma: PrismaService;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app, logs } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function loggedIn(name: string, role: Role): Promise<Caller> {
    const email = `${name}@example.com`;
    const { id } = await registerAccount(app, { email, password: PASSWORD });
    await prisma.user.update({ where: { id }, data: { role } });
    const { accessToken } = await logIn(app, { email, password: PASSWORD });
    return { id, email, accessToken };
  }

  async function changeRole(caller: Caller, userId: string, body: object): Promise<Response> {
    return putRole(app, { accessToken: caller.accessToken, userId, body });
  }

  async function roleOf({ id }: Caller): Promise<Role> {
    return (await prisma.user.findUniqueOrThrow({ where: { id } })).role;
  }

  function roleEventsOf({ id }: Caller): object[] {
    return logs.eventLines('auth.role.changed').filter((line) => line.userId === id);
  }

  it.each<Role>(['customer', 'organizer'])(
    'AC-02.11: a caller with the role %s cannot make themselves admin (SC-003)',
    async (role) => {
      const caller = await loggedIn('ana', role);

      const response = await changeRole(caller, caller.id, { role: 'admin' });

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      await expect(roleOf(caller)).resolves.toBe(role);
    },
  );

  it('AC-02.12, AC-02.14: an admin makes a customer an organizer', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const response = await changeRole(admin, ana.id, { role: 'organizer' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: ana.id, email: ana.email, role: 'organizer' });
    await expect(roleOf(ana)).resolves.toBe('organizer');
  });

  it('AC-02.15: the new role comes with the next login; the old token keeps the old one', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');
    expect((await changeRole(admin, ana.id, { role: 'admin' })).status).toBe(200);

    const withOldToken = await changeRole(ana, ana.id, { role: 'admin' });
    const { accessToken } = await logIn(app, { email: ana.email, password: PASSWORD });
    const withNewToken = await changeRole({ ...ana, accessToken }, ana.id, { role: 'admin' });

    expect(withOldToken.status).toBe(403);
    expect(new JwtService().decode<unknown>(accessToken)).toMatchObject({ role: 'admin' });
    expect(withNewToken.status).toBe(200);
  });

  it('AC-02.15: the new role also comes with the next refresh', async () => {
    const admin = await loggedIn('admin', 'admin');
    const credentials = { email: 'ana@example.com', password: PASSWORD };
    const { id } = await registerAccount(app, credentials);
    const { refreshToken } = await logIn(app, credentials);
    expect((await changeRole(admin, id, { role: 'organizer' })).status).toBe(200);

    const { accessToken } = (await refresh(app, refreshToken)).body as TokenPair;

    expect(new JwtService().decode<unknown>(accessToken)).toMatchObject({ role: 'organizer' });
  });

  it('AC-02.16: the only admin cannot step down', async () => {
    const admin = await loggedIn('admin', 'admin');
    await loggedIn('ana', 'customer');

    const response = await changeRole(admin, admin.id, { role: 'customer' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'LAST_ADMIN' });
    await expect(roleOf(admin)).resolves.toBe('admin');
    expect(roleEventsOf(admin)).toEqual([]);
  });

  it('AC-02.16: an admin can step down while another one remains', async () => {
    const admin = await loggedIn('admin', 'admin');
    const other = await loggedIn('other', 'admin');

    const response = await changeRole(admin, admin.id, { role: 'customer' });

    expect(response.status).toBe(200);
    await expect(roleOf(admin)).resolves.toBe('customer');
    await expect(roleOf(other)).resolves.toBe('admin');
  });

  it('AC-02.16: when both admins step down at once, exactly one succeeds', async () => {
    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      await prisma.user.deleteMany();
      const first = await loggedIn('first', 'admin');
      const second = await loggedIn('second', 'admin');

      const responses = await Promise.all(
        [first, second].map(async (admin) => changeRole(admin, admin.id, { role: 'customer' })),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      await expect(prisma.user.count({ where: { role: 'admin' } })).resolves.toBe(1);
    }
  });

  it('AC-02.28: when two admins demote each other at once, exactly one succeeds', async () => {
    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      await prisma.user.deleteMany();
      const first = await loggedIn('first', 'admin');
      const second = await loggedIn('second', 'admin');

      const responses = await Promise.all([
        changeRole(first, second.id, { role: 'customer' }),
        changeRole(second, first.id, { role: 'customer' }),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 403]);
      await expect(prisma.user.count({ where: { role: 'admin' } })).resolves.toBe(1);
    }
  });

  it('AC-02.28: a demoted admin cannot change roles with the old token, not even their own', async () => {
    const admin = await loggedIn('admin', 'admin');
    const demoted = await loggedIn('demoted', 'admin');
    const ana = await loggedIn('ana', 'customer');
    expect((await changeRole(admin, demoted.id, { role: 'customer' })).status).toBe(200);

    const responses = [
      await changeRole(demoted, demoted.id, { role: 'admin' }),
      await changeRole(demoted, ana.id, { role: 'admin' }),
      await changeRole(demoted, admin.id, { role: 'customer' }),
      await changeRole(demoted, UNKNOWN_ID, { role: 'customer' }),
    ];

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
    expect(responses[0]?.body).toMatchObject({ code: 'FORBIDDEN' });
    await expect(Promise.all([admin, demoted, ana].map(roleOf))).resolves.toEqual([
      'admin',
      'customer',
      'customer',
    ]);
  });

  it('AC-02.17: an unknown account gets 404', async () => {
    const admin = await loggedIn('admin', 'admin');

    const response = await changeRole(admin, UNKNOWN_ID, { role: 'organizer' });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it.each([
    ['a role that does not exist', { role: 'superuser' }, 'role'],
    ['no role', {}, 'role'],
    ['an unknown field', { role: 'organizer', email: 'x@example.com' }, 'email'],
  ])('AC-02.17: refuses %s, naming the field', async (_case, body, field) => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const response = await changeRole(admin, ana.id, body);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field }] });
    await expect(roleOf(ana)).resolves.toBe('customer');
  });

  it('AC-02.17: refuses a user ID that is not a UUID, naming the field', async () => {
    const admin = await loggedIn('admin', 'admin');

    const response = await changeRole(admin, 'not-a-uuid', { role: 'organizer' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'userId' }],
    });
  });

  it('AC-02.27: the event names the account as stored, also when the URL is in upper case', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const response = await changeRole(admin, ana.id.toUpperCase(), { role: 'organizer' });

    expect(response.status).toBe(200);
    expect(roleEventsOf(ana)).toHaveLength(1);
  });

  it('AC-02.27: a role change writes one event; setting the same role again writes none', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana', 'customer');

    const changed = await changeRole(admin, ana.id, { role: 'organizer' });
    const repeated = await changeRole(admin, ana.id, { role: 'organizer' });

    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual(changed.body);
    expect(roleEventsOf(ana)).toEqual([
      expect.objectContaining({
        outcome: 'success',
        actorId: admin.id,
        oldRole: 'customer',
        newRole: 'organizer',
        correlationId: changed.headers['x-correlation-id'],
      }),
    ]);
  });
});
