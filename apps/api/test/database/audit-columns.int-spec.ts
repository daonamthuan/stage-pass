import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import request, { type Response, type Test } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { type LoggedInUser, logInWithRole } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent, daysFromNow } from '../support/events.js';
import { createSeatedSection } from '../support/seats.js';

type Role = 'customer' | 'organizer' | 'admin';

const PASSWORD = 'correct-horse-1';
const TOLERANCE_MS = 5000;
const EVENT = {
  name: 'Spring concert',
  venue: 'Opera House',
  startsAt: '2099-05-01T19:30:00+07:00',
  sellingMode: 'by_seat',
  maxSeatsPerOrder: 4,
};
const NEW_USER = { email: 'new@example.com', password: 'not-a-real-hash' };
const ANA = { email: 'ana@example.com' };
const TABLES = ['events', 'refresh_tokens', 'seats', 'sections', 'sessions', 'users'];
const EXPECTED_SHAPE = {
  primaryKey: ['id'],
  lastColumns: [
    'created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP',
    'created_by uuid NOT NULL',
    'updated_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP',
    'updated_by uuid NOT NULL',
  ],
  foreignKeysOfAuditColumns: [],
};
const AUDIT_FIELD = /"(created|updated)_?(at|by)"/i;

interface TableShape {
  name: string;
  primaryKey: string[];
  lastColumns: string[];
  foreignKeysOfAuditColumns: string[];
}

type Write = (prisma: PrismaService) => Promise<unknown>;

describe('who created and changed a row, and when (US-42)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function loggedIn(name: string, role: Role = 'customer'): Promise<LoggedInUser> {
    return logInWithRole(app, { email: `${name}@example.com`, password: PASSWORD, role });
  }

  async function post(path: string, body: object, caller: LoggedInUser): Promise<Response> {
    return request(app.getHttpServer())
      .post(path)
      .auth(caller.accessToken, { type: 'bearer' })
      .send(body);
  }

  async function createDraft(organizer: LoggedInUser): Promise<string> {
    const response = await post('/events', EVENT, organizer);
    expect(response.status).toBe(201);
    return (response.body as { id: string }).id;
  }

  async function changeRole(admin: LoggedInUser, userId: string, role: Role): Promise<Response> {
    return request(app.getHttpServer())
      .put(`/users/${userId}/role`)
      .auth(admin.accessToken, { type: 'bearer' })
      .send({ role });
  }

  async function storedRows(): Promise<{ id: string }[]> {
    const rows = await Promise.all([
      prisma.user.findMany({ orderBy: { id: 'asc' } }),
      prisma.session.findMany({ orderBy: { id: 'asc' } }),
      prisma.refreshToken.findMany({ orderBy: { id: 'asc' } }),
      prisma.event.findMany({ orderBy: { id: 'asc' } }),
      prisma.section.findMany({ orderBy: { id: 'asc' } }),
      prisma.seat.findMany({ orderBy: { id: 'asc' } }),
    ]);
    return rows.flat();
  }

  function expectNow(time: Date): void {
    expect(Math.abs(time.getTime() - Date.now())).toBeLessThan(TOLERANCE_MS);
  }

  async function shapesOfTables(): Promise<TableShape[]> {
    return prisma.$queryRaw<TableShape[]>`
      SELECT
        relname::text AS name,
        ARRAY(
          SELECT attname::text
          FROM pg_index JOIN pg_attribute ON attrelid = indrelid AND attnum = ANY (indkey)
          WHERE indrelid = pg_class.oid AND indisprimary
          ORDER BY attname
        ) AS "primaryKey",
        ARRAY(
          SELECT description
          FROM (
            SELECT
              attnum,
              concat(
                attname,
                ' ' || format_type(atttypid, atttypmod),
                CASE WHEN attnotnull THEN ' NOT NULL' END,
                ' DEFAULT ' || pg_get_expr(adbin, adrelid)
              ) AS description
            FROM pg_attribute LEFT JOIN pg_attrdef ON adrelid = attrelid AND adnum = attnum
            WHERE attrelid = pg_class.oid AND attnum > 0 AND NOT attisdropped
            ORDER BY attnum DESC
            LIMIT 4
          ) AS last_four
          ORDER BY attnum
        ) AS "lastColumns",
        ARRAY(
          SELECT DISTINCT conname::text
          FROM pg_constraint JOIN pg_attribute ON attrelid = conrelid AND attnum = ANY (conkey)
          WHERE conrelid = pg_class.oid
            AND contype = 'f'
            AND attname IN ('created_at', 'created_by', 'updated_at', 'updated_by')
        ) AS "foreignKeysOfAuditColumns"
      FROM pg_class
      WHERE relkind = 'r'
        AND relnamespace = 'public'::regnamespace
        AND relname <> '_prisma_migrations'
      ORDER BY name`;
  }

  it('AC-42.1: every table has only its ID as the key, and ends with four audit columns that are never empty', async () => {
    const tables = await shapesOfTables();

    expect(tables.map(({ name }) => name)).toEqual(expect.arrayContaining(TABLES));
    expect(tables).toEqual(tables.map(({ name }) => ({ name, ...EXPECTED_SHAPE })));
  });

  it('AC-42.1: the check above also sees a new table that only joins two others', async () => {
    await prisma.$executeRaw`
      CREATE TABLE table_without_audit_columns (
        left_id uuid, right_id uuid, PRIMARY KEY (left_id, right_id)
      )`;
    try {
      await expect(shapesOfTables()).resolves.toContainEqual({
        name: 'table_without_audit_columns',
        primaryKey: ['left_id', 'right_id'],
        lastColumns: ['left_id uuid NOT NULL', 'right_id uuid NOT NULL'],
        foreignKeysOfAuditColumns: [],
      });
    } finally {
      await prisma.$executeRaw`DROP TABLE table_without_audit_columns`;
    }
  });

  it('AC-42.2: a new row names the caller and the time', async () => {
    const organizer = await loggedIn('organizer', 'organizer');

    const id = await createDraft(organizer);

    const event = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(event.createdBy).toBe(organizer.account.id);
    expect(event.updatedBy).toBe(organizer.account.id);
    expectNow(event.createdAt);
    expectNow(event.updatedAt);
  });

  it('AC-42.2: rows that several people create at the same moment each name the right one', async () => {
    const organizers = await Promise.all(
      ['ana', 'binh', 'chi', 'dung'].map(async (name) => loggedIn(name, 'organizer')),
    );
    const callers = Array.from({ length: 5 }, () => organizers).flat();

    await Promise.all(callers.map(createDraft));

    const events = await prisma.event.findMany();
    expect(events).toHaveLength(callers.length);
    expect(new Set(events.map(({ createdBy }) => createdBy)).size).toBe(organizers.length);
    for (const { organizerId, createdBy, updatedBy } of events) {
      expect([createdBy, updatedBy]).toEqual([organizerId, organizerId]);
    }
  });

  it('AC-42.3: a changed row names who changed it, and still who created it', async () => {
    const admin = await loggedIn('admin', 'admin');
    const ana = await loggedIn('ana');
    await loggedIn('binh');
    const findAna = { where: { id: ana.account.id } };
    const before = await prisma.user.findUniqueOrThrow(findAna);
    const otherRows = async (): Promise<object[]> =>
      (await storedRows()).filter(({ id }) => id !== ana.account.id);
    const othersBefore = await otherRows();

    const response = await changeRole(admin, ana.account.id, 'organizer');

    expect(response.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow(findAna);
    expect(before.createdBy).toBe(ana.account.id);
    expect(after).toEqual({
      ...before,
      role: 'organizer',
      updatedBy: admin.account.id,
      updatedAt: expect.any(Date) as Date,
    });
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expectNow(after.updatedAt);
    await expect(otherRows()).resolves.toEqual(othersBefore);
  });

  it('AC-42.4: a registration and a login name the account, also with the token of someone else', async () => {
    const binh = await loggedIn('binh');
    const credentials = { ...ANA, password: PASSWORD };

    const registration = await post('/auth/register', credentials, binh);
    const login = await post('/auth/login', credentials, binh);

    expect([registration.status, login.status]).toEqual([201, 200]);
    const { sessions, ...user } = await prisma.user.findUniqueOrThrow({
      where: ANA,
      include: { sessions: { include: { refreshTokens: true } } },
    });
    const rows = [user, ...sessions, ...sessions.flatMap(({ refreshTokens }) => refreshTokens)];
    expect(rows).toHaveLength(3);
    for (const { createdBy, updatedBy } of rows) {
      expect([createdBy, updatedBy]).toEqual([user.id, user.id]);
    }
  });

  it('AC-42.4: a refresh and a second use of its token name the owner of the session', async () => {
    const binh = await loggedIn('binh');
    const ana = await loggedIn('ana');
    const anaId = ana.account.id;
    const ofAna = { where: { userId: anaId } };
    const tokensOfAna = {
      where: { session: { userId: anaId } },
      orderBy: { createdAt: 'asc' },
    } as const;
    const byTestUser = { data: { updatedBy: TEST_USER_ID } };
    await prisma.session.updateMany({ ...ofAna, ...byTestUser });
    await prisma.refreshToken.updateMany({ where: tokensOfAna.where, ...byTestUser });

    const first = await post('/auth/refresh', { refreshToken: ana.refreshToken }, binh);

    expect(first.status).toBe(200);
    await expect(prisma.refreshToken.findMany(tokensOfAna)).resolves.toMatchObject([
      { usedAt: expect.any(Date) as Date, createdBy: anaId, updatedBy: anaId },
      { usedAt: null, createdBy: anaId, updatedBy: anaId },
    ]);
    await expect(prisma.session.findFirstOrThrow(ofAna)).resolves.toMatchObject({
      revokedAt: null,
      updatedBy: TEST_USER_ID,
    });

    const second = await post('/auth/refresh', { refreshToken: ana.refreshToken }, binh);

    expect(second.status).toBe(401);
    await expect(prisma.session.findFirstOrThrow(ofAna)).resolves.toMatchObject({
      revokedAt: expect.any(Date) as Date,
      createdBy: anaId,
      updatedBy: anaId,
    });
  });

  it.each<[string, Write]>([
    [
      'create',
      // @ts-expect-error both users are missing
      async ({ user }) => user.create({ data: NEW_USER }),
    ],
    [
      'create with only one of the two users',
      // @ts-expect-error updatedBy is missing
      async ({ user }) => user.create({ data: { ...NEW_USER, createdBy: TEST_USER_ID } }),
    ],
    [
      'createMany',
      // @ts-expect-error both users are missing
      async ({ user }) => user.createMany({ data: [NEW_USER] }),
    ],
    [
      'createManyAndReturn',
      // @ts-expect-error both users are missing
      async ({ user }) => user.createManyAndReturn({ data: [NEW_USER] }),
    ],
    [
      'upsert',
      // @ts-expect-error both users are missing
      async ({ user }) => user.upsert({ where: ANA, create: NEW_USER, update: {} }),
    ],
    [
      'a row inside another write',
      async ({ user }) =>
        user.create({
          data: {
            ...NEW_USER,
            createdBy: TEST_USER_ID,
            updatedBy: TEST_USER_ID,
            // @ts-expect-error both users of the session are missing
            sessions: { create: { expiresAt: daysFromNow(1) } },
          },
        }),
    ],
  ])('AC-42.5: %s without its user fails and stores nothing', async (_operation, write) => {
    await loggedIn('ana');
    const before = await storedRows();

    await expect(write(prisma)).rejects.toThrow(/Argument `(created|updated)By` is missing/);

    await expect(storedRows()).resolves.toEqual(before);
  });

  it('AC-42.5: the database refuses a row without its user too', async () => {
    await loggedIn('ana');
    const before = await storedRows();

    await expect(
      prisma.$executeRaw`INSERT INTO users (email, password)
        VALUES (${NEW_USER.email}, ${NEW_USER.password})`,
    ).rejects.toThrow('null value in column "created_by"');

    await expect(storedRows()).resolves.toEqual(before);
  });

  it('AC-42.7: no answer says who created or changed a row, or when', async () => {
    const admin = await loggedIn('admin', 'admin');
    const organizer = await loggedIn('organizer', 'organizer');
    const bySeat = await createDraft(organizer);
    await prisma.event.update({
      where: { id: bySeat },
      data: { status: 'published', updatedBy: TEST_USER_ID },
    });
    const { id: bySection } = await createEvent(prisma, {
      sellingMode: 'by_section',
      startsAt: daysFromNow(2),
    });
    await createSeatedSection(prisma, { eventId: bySeat, rows: [2] });
    await createSeatedSection(prisma, { eventId: bySection, rows: [2] });
    const credentials = { ...ANA, password: PASSWORD };
    const get = (path: string): Test => request(app.getHttpServer()).get(path);

    const forAccounts = [
      await post('/auth/register', credentials, admin),
      await post('/auth/login', credentials, admin),
      await post('/auth/refresh', { refreshToken: organizer.refreshToken }, admin),
      await get('/users/me').auth(admin.accessToken, { type: 'bearer' }),
      await changeRole(admin, organizer.account.id, 'customer'),
      await post('/events', EVENT, organizer),
    ];
    const forEveryone = [
      await get('/events'),
      await get(`/events/${bySeat}`),
      await get(`/events/${bySeat}/seats`),
      await get(`/events/${bySection}/seats`),
    ];

    const answers = [...forAccounts, ...forEveryone];
    expect(answers.map(({ status }) => status)).toEqual([
      201, 200, 200, 200, 200, 201, 200, 200, 200, 200,
    ]);
    for (const { text } of answers) {
      expect(text).not.toMatch(AUDIT_FIELD);
    }
    for (const { text } of forEveryone) {
      for (const accountId of [admin.account.id, organizer.account.id, TEST_USER_ID]) {
        expect(text).not.toContain(accountId);
      }
    }
  });
});
