import type { Server } from 'node:http';

import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { components } from '@stagepass/contracts';
import request, { type Response } from 'supertest';

import { PrismaService } from '../../src/database/prisma.service.js';
import { type Event, PrismaClient, type Role } from '../../src/generated/prisma/client.js';
import { type LoggedInUser, logInWithRole } from '../support/accounts.js';
import { startApp } from '../support/app.js';
import { startDatabase, TEST_USER_ID, type TestDatabase } from '../support/database.js';
import { createEvent } from '../support/events.js';
import { expectWaitingForLock } from '../support/locks.js';
import { expectProblem } from '../support/problem.js';

type OrganizerEvent = components['schemas']['OrganizerEvent'];
type EventPage = components['schemas']['EventPage'];

const PASSWORD = 'correct-horse-1';
const UNKNOWN_ID = '6f1f0c5e-0b1c-4c55-9b6e-2f3d1f0a7c11';
const FORBIDDEN = { status: 403, code: 'FORBIDDEN' };
const INVALID = { status: 400, code: 'VALIDATION_FAILED' };
const NOT_FOUND = { status: 404, code: 'NOT_FOUND' };
const UNAUTHORIZED = { status: 401, code: 'UNAUTHORIZED' };

describe('POST /events/{eventId}/publish (US-27)', () => {
  let database: TestDatabase;
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let outsider: PrismaClient;
  let organizer: LoggedInUser;
  let otherOrganizer: LoggedInUser;

  beforeAll(async () => {
    database = await startDatabase();
    ({ app } = await startApp({ databaseUrl: database.url }));
    prisma = app.get(PrismaService, { strict: false });
    outsider = new PrismaClient({ adapter: new PrismaPg({ connectionString: database.url }) });
    organizer = await loggedIn('ana', 'organizer');
    otherOrganizer = await loggedIn('ben', 'organizer');
  });

  beforeEach(async () => {
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await outsider.$disconnect();
    await app.close();
    await database.stop();
  });

  async function loggedIn(name: string, role: Role): Promise<LoggedInUser> {
    return logInWithRole(app, { email: `${name}@example.com`, password: PASSWORD, role });
  }

  async function publish(eventId: string, accessToken?: string): Promise<Response> {
    const call = request(app.getHttpServer()).post(`/events/${eventId}/publish`);
    return accessToken === undefined ? call : call.auth(accessToken, { type: 'bearer' });
  }

  async function createDraft(name: string): Promise<OrganizerEvent> {
    const response = await request(app.getHttpServer())
      .post('/events')
      .auth(organizer.accessToken, { type: 'bearer' })
      .send({
        name,
        venue: 'Opera House',
        startsAt: '2099-05-01T19:30:00+07:00',
        sellingMode: 'by_section',
        maxSeatsPerOrder: 4,
      })
      .expect(201);
    return response.body as OrganizerEvent;
  }

  async function getWithoutToken(path: string): Promise<Response> {
    return request(app.getHttpServer()).get(path);
  }

  async function listedIds(): Promise<string[]> {
    const response = await getWithoutToken('/events');
    return (response.body as EventPage).items.map(({ id }) => id);
  }

  async function storedEvents(): Promise<Event[]> {
    return prisma.event.findMany({ orderBy: { id: 'asc' } });
  }

  it('AC-27.1: shows a draft to everyone and changes none of its details', async () => {
    const draft = await createDraft('Spring concert');
    await createDraft('Autumn concert');
    const before = await storedEvents();
    const updatedAt = expect.any(Date) as Date;
    expectProblem(await getWithoutToken(`/events/${draft.id}`), NOT_FOUND);

    const response = await publish(draft.id, organizer.accessToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...draft, status: 'published' });
    await expect(storedEvents()).resolves.toEqual(
      before.map((event) =>
        event.id === draft.id ? { ...event, status: 'published', updatedAt } : event,
      ),
    );
    await expect(listedIds()).resolves.toEqual([draft.id]);
    const { status, ...publicDetails } = draft;
    const found = await getWithoutToken(`/events/${draft.id}`);
    expect(status).toBe('draft');
    expect(found.status).toBe(200);
    expect(found.body).toEqual(publicDetails);
  });

  it('AC-27.1: ignores a body and a parameter', async () => {
    const draft = await createDraft('Spring concert');

    const response = await request(app.getHttpServer())
      .post(`/events/${draft.id}/publish?status=draft`)
      .auth(organizer.accessToken, { type: 'bearer' })
      .send({ name: 'Another name', status: 'draft' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...draft, status: 'published' });
  });

  it('AC-42.3: the row names who published the event and when, and still who created it', async () => {
    const draft = await createEvent(prisma, { organizerId: organizer.account.id, status: 'draft' });

    await publish(draft.id, organizer.accessToken);

    const published = await prisma.event.findUniqueOrThrow({ where: { id: draft.id } });
    expect(draft.updatedBy).toBe(TEST_USER_ID);
    expect(published).toEqual({
      ...draft,
      status: 'published',
      updatedBy: organizer.account.id,
      updatedAt: expect.any(Date) as Date,
    });
    expect(published.updatedAt.getTime()).toBeGreaterThan(draft.updatedAt.getTime());
  });

  it('AC-27.2: publishing again gets the same answer and changes nothing', async () => {
    const { id } = await createDraft('Spring concert');
    const first = await publish(id, organizer.accessToken);
    const before = await storedEvents();

    const second = await publish(id, organizer.accessToken);

    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    await expect(storedEvents()).resolves.toEqual(before);
  });

  it('AC-27.2: 10 requests at the same moment all get the same answer', async () => {
    const draft = await createDraft('Spring concert');

    const { answers } = await outsider.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${draft.id}::uuid FOR UPDATE`;
      const pending = Promise.all(
        Array.from({ length: 10 }, async () => publish(draft.id, organizer.accessToken)),
      );
      await expectWaitingForLock(outsider, 10);
      return { answers: pending };
    });
    const responses = await answers;

    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ...draft, status: 'published' });
    }
    await expect(listedIds()).resolves.toEqual([draft.id]);
  });

  it('AC-27.2: a request that comes second leaves the row as the first one wrote it', async () => {
    const draft = await createDraft('Spring concert');

    const { first, answer } = await outsider.$transaction(async (tx) => {
      const published = await tx.event.update({
        where: { id: draft.id },
        data: { status: 'published', updatedBy: TEST_USER_ID },
      });
      const pending = publish(draft.id, organizer.accessToken);
      await expectWaitingForLock(outsider, 1);
      return { first: published, answer: pending };
    });
    const response = await answer;

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...draft, status: 'published' });
    await expect(storedEvents()).resolves.toEqual([first]);
  });

  it('AC-27.3: answers for an event of another organizer as for an unknown ID', async () => {
    const organizerId = otherOrganizer.account.id;
    const draft = await createEvent(prisma, { organizerId, status: 'draft' });
    const published = await createEvent(prisma, { organizerId, status: 'published' });
    const before = await storedEvents();

    const forUnknown = expectProblem(await publish(UNKNOWN_ID, organizer.accessToken), NOT_FOUND);
    for (const { id } of [draft, published]) {
      const forOther = expectProblem(await publish(id, organizer.accessToken), NOT_FOUND);
      expect({ ...forOther, correlationId: '' }).toEqual({ ...forUnknown, correlationId: '' });
    }

    await expect(storedEvents()).resolves.toEqual(before);
    expect((await publish(draft.id, otherOrganizer.accessToken)).status).toBe(200);
  });

  it('AC-27.3: refuses a text that is no ID', async () => {
    const { errors } = expectProblem(await publish('abc', organizer.accessToken), INVALID);

    expect(errors).toEqual([{ field: 'eventId', message: 'must be a valid ID' }]);
  });

  it.each(['customer', 'admin'] as const)(
    'AC-27.4: refuses the role %s, also for an event that belongs to the caller',
    async (role) => {
      const { account, accessToken } = await loggedIn(role, role);
      const own = await createEvent(prisma, { organizerId: account.id, status: 'draft' });

      for (const id of [own.id, UNKNOWN_ID]) {
        expectProblem(await publish(id, accessToken), FORBIDDEN);
      }
      await expect(storedEvents()).resolves.toEqual([own]);
    },
  );

  it('AC-27.4: refuses a caller without a valid access token', async () => {
    const draft = await createEvent(prisma, { organizerId: organizer.account.id, status: 'draft' });

    for (const accessToken of [undefined, `${organizer.accessToken}x`]) {
      expectProblem(await publish(draft.id, accessToken), UNAUTHORIZED);
    }
    await expect(storedEvents()).resolves.toEqual([draft]);
  });

  it('AC-27.5: publishes a draft without sections, whose seat map is then empty', async () => {
    const { id } = await createDraft('Spring concert');

    expect((await publish(id, organizer.accessToken)).status).toBe(200);

    const seatMap = await getWithoutToken(`/events/${id}/seats`);
    expect(seatMap.status).toBe(200);
    expect(seatMap.body).toEqual({ sections: [] });
    await expect(listedIds()).resolves.toEqual([id]);
  });

  it('AC-27.5: publishes a draft that has started, which is found but not listed', async () => {
    const { id } = await createEvent(prisma, {
      organizerId: organizer.account.id,
      status: 'draft',
      startsAt: new Date(Date.now() - 1000),
    });

    const response = await publish(id, organizer.accessToken);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, status: 'published' });
    expect((await getWithoutToken(`/events/${id}`)).status).toBe(200);
    await expect(listedIds()).resolves.toEqual([]);
  });
});
