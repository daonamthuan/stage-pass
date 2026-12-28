import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { type LoggedInUser, logInWithRole } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { expectProblem } from '../support/problem.js';

type OrganizerEvent = components['schemas']['OrganizerEvent'];
type EventPage = components['schemas']['EventPage'];

const PASSWORD = 'correct-horse-1';
const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };
const VALID = {
  name: 'Spring concert',
  venue: 'Opera House',
  startsAt: '2099-05-01T19:30:00+07:00',
  sellingMode: 'by_seat',
  maxSeatsPerOrder: 4,
};

describe('POST /events (US-25)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let organizer: LoggedInUser;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    organizer = await loggedIn('organizer');
  });

  beforeEach(async () => {
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await app.close();
    await database.stop();
  });

  async function loggedIn(role: 'customer' | 'organizer' | 'admin'): Promise<LoggedInUser> {
    return logInWithRole(app, { email: `${role}@example.com`, password: PASSWORD, role });
  }

  async function create(body: object, accessToken?: string): Promise<Response> {
    const call = request(app.getHttpServer()).post('/events').send(body);
    return accessToken === undefined ? call : call.auth(accessToken, { type: 'bearer' });
  }

  async function get(path: string, accessToken?: string): Promise<Response> {
    const call = request(app.getHttpServer()).get(path);
    return accessToken === undefined ? call : call.auth(accessToken, { type: 'bearer' });
  }

  async function createAsOrganizer(body: object): Promise<Response> {
    return create(body, organizer.accessToken);
  }

  async function createDraft(): Promise<OrganizerEvent> {
    const response = await createAsOrganizer(VALID);
    expect(response.status).toBe(201);
    return response.body as OrganizerEvent;
  }

  async function expectNothingStored(): Promise<void> {
    await expect(prisma.event.count()).resolves.toBe(0);
  }

  it.each([
    ['by_seat', 1],
    ['by_section', 10],
  ])(
    'AC-25.1: stores a draft sold %s that belongs to the caller, and answers with its details',
    async (sellingMode, maxSeatsPerOrder) => {
      const response = await createAsOrganizer({
        name: '  Hòa nhạc <b>mùa hè</b> 🎵\n',
        venue: '\tCafe\u0301 Opera ',
        startsAt: '2099-05-01T19:30:00+07:00',
        sellingMode,
        maxSeatsPerOrder,
      });

      const { id } = response.body as OrganizerEvent;
      const details = {
        id,
        name: 'Hòa nhạc <b>mùa hè</b> 🎵',
        venue: 'Cafe\u0301 Opera',
        status: 'draft',
        sellingMode,
        maxSeatsPerOrder,
      };
      expect(response.status).toBe(201);
      expect(response.body).toEqual({ ...details, startsAt: '2099-05-01T12:30:00.000Z' });
      await expect(prisma.event.findMany()).resolves.toEqual([
        {
          ...details,
          startsAt: new Date('2099-05-01T12:30:00.000Z'),
          organizerId: organizer.account.id,
          createdAt: expect.any(Date) as Date,
          createdBy: organizer.account.id,
          updatedAt: expect.any(Date) as Date,
          updatedBy: organizer.account.id,
        },
      ]);
    },
  );

  it('AC-25.1: creates two drafts from the same request sent twice', async () => {
    const first = await createDraft();
    const second = await createDraft();

    expect(second).toEqual({ ...first, id: expect.any(String) as string });
    expect(second.id).not.toBe(first.id);
    await expect(prisma.event.count()).resolves.toBe(2);
  });

  it('AC-25.2: hides a draft from everyone, also from its organizer', async () => {
    const { id } = await createDraft();

    for (const accessToken of [undefined, organizer.accessToken]) {
      const list = await get('/events', accessToken);
      const forDraft = expectProblem(await get(`/events/${id}`, accessToken), NOT_FOUND);
      const forUnknown = expectProblem(await get(`/events/${UNKNOWN_ID}`, accessToken), NOT_FOUND);

      expect(list.body).toEqual({ items: [], nextCursor: null });
      expect({ ...forDraft, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
    }

    await prisma.event.update({
      where: { id },
      data: { status: 'published', updatedBy: TEST_USER_ID },
    });
    const list = await get('/events');
    expect((list.body as EventPage).items.map((event) => event.id)).toEqual([id]);
  });

  it.each(['customer', 'admin'] as const)(
    'AC-25.3: refuses a caller with the role %s, whatever they send',
    async (role) => {
      const { accessToken } = await loggedIn(role);

      for (const body of [VALID, {}]) {
        expectProblem(await create(body, accessToken), FORBIDDEN);
      }
      await expectNothingStored();
    },
  );

  it('AC-25.3: refuses a caller without a valid access token', async () => {
    for (const accessToken of [undefined, `${organizer.accessToken}x`]) {
      expectProblem(await create(VALID, accessToken), UNAUTHORIZED);
    }
    await expectNothingStored();
  });

  it('AC-25.4: names every missing detail', async () => {
    const { errors } = expectProblem(await createAsOrganizer({}), INVALID);

    expect(errors?.map(({ field }) => field)).toEqual(Object.keys(VALID));
    await expectNothingStored();
  });

  it('AC-25.4, AC-25.5: names every invalid detail and repeats none', async () => {
    const response = await createAsOrganizer({
      name: 'Long '.repeat(41),
      venue: 'Opera\nHouse',
      startsAt: 'tomorrow',
      sellingMode: 'by_row',
      maxSeatsPerOrder: 77,
    });

    const { errors } = expectProblem(response, INVALID);
    expect(errors?.map(({ field }) => field)).toEqual(Object.keys(VALID));
    expect(JSON.stringify(errors)).not.toMatch(/Long|Opera|tomorrow|by_row|77/);
    await expectNothingStored();
  });

  it('AC-25.4: refuses a character that Postgres cannot store', async () => {
    const response = await createAsOrganizer({ ...VALID, name: 'Spring\0concert' });

    expect(expectProblem(response, INVALID).errors).toEqual([
      { field: 'name', message: 'must be one line of plain text' },
    ]);
    await expectNothingStored();
  });

  it('AC-25.5: refuses an event that has started already', async () => {
    const startsAt = new Date(Date.now() - 1000).toISOString();

    const response = await createAsOrganizer({ ...VALID, startsAt });

    expect(expectProblem(response, INVALID).errors).toEqual([
      { field: 'startsAt', message: 'must be in the future' },
    ]);
    await expectNothingStored();
  });

  it.each([
    ['status', 'published'],
    ['organizerId', UNKNOWN_ID],
  ])('AC-25.6: refuses a request that also names %s', async (field, value) => {
    const response = await createAsOrganizer({ ...VALID, [field]: value });

    expect(expectProblem(response, INVALID).errors).toEqual([{ field, message: 'is not allowed' }]);
    expect(response.text).not.toContain(value);
    await expectNothingStored();
  });
});
